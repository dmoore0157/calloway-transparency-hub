import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import * as maplibregl from 'maplibre-gl';
import { useMap } from '../../components/MapView';
import { api } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { callFn, publicPhotoUrl } from '../../lib/supabase';
import { deviceToken, recall } from '../../lib/device';
import { Section, Empty, Crumb, ShareButton, StatusBadge, SourceNote } from '../../components/ui';
import { FlagButton } from '../../components/FlagButton';
import { CATEGORY_LABEL, SEVERITY, MAINTAINER_LABEL } from './labels';
import { people } from '../../lib/data';
import { magistrateFor } from '../../lib/roadDistrict';
import { dateLong, relTime } from '../../lib/format';
import { normalizeRoadName, searchRoads, ticketOnRoad, type Road } from '../../lib/roads';
import { MAX_PHOTOS, resizePhoto, uploadPhoto } from '../../lib/photos';
import { Camera } from 'lucide-react';
import { BriefSignup } from '../../components/BriefSignup';

function TicketLocationMap({ lng, lat }: { lng: number; lat: number }) {
  const mapEl = useRef<HTMLDivElement>(null);
  useMap(mapEl, {
    center: [lng, lat], zoom: 14, interactive: false,
    onReady: (map) => { new maplibregl.Marker({ color: '#FCBA45' }).setLngLat([lng, lat]).addTo(map); },
  });
  return <div ref={mapEl} className="map" style={{ height: 220 }} aria-label="Ticket location" />;
}

export default function TicketPage() {
  const { id = '' } = useParams();
  const { data: t, loading, reload } = useAsync(() => api.ticket(id), [id], null);
  const { data: events, reload: reloadEvents } = useAsync(() => api.ticketEvents(id), [id], []);
  const { data: photos } = useAsync(() => api.ticketPhotos(id), [id], []);
  const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  // Photos anyone adds after the report: shrunk on the device (EXIF and GPS dropped), uploaded for review, shown here once approved.
  type Adding = { url: string; uploading: boolean; error?: string };
  const [adding, setAdding] = useState<Adding[]>([]);
  const [photoError, setPhotoError] = useState('');
  const addPhotos = async (files: FileList | null) => {
    if (!files) return;
    setPhotoError('');
    for (const f of Array.from(files).slice(0, MAX_PHOTOS - adding.filter((p) => !p.error).length)) {
      let resized: File;
      try { resized = await resizePhoto(f); }
      catch (e) { setPhotoError((e as Error).message); continue; }
      const url = URL.createObjectURL(resized);
      setAdding((ps) => [...ps, { url, uploading: true }]);
      try { await uploadPhoto(resized, id); setAdding((ps) => ps.map((x) => (x.url === url ? { ...x, uploading: false } : x))); reloadEvents(); }
      catch (e) { const message = (e as Error).message; setPhotoError(message); setAdding((ps) => ps.map((x) => (x.url === url ? { ...x, uploading: false, error: message } : x))); }
    }
  };
  const addedOk = adding.filter((p) => !p.uploading && !p.error).length;
  const confirm = async (kind: 'still_issue' | 'fixed') => { setBusy(true); try { await callFn('ticket-action', { action: 'confirm', ticket_id: id, kind, note: note || undefined, device_token: deviceToken() }); setMsg(kind === 'fixed' ? 'Thanks. Two independent "fixed" confirmations (or one from the reporter) mark it fixed.' : 'Thanks. Noted as still an issue.'); setNote(''); reload(); reloadEvents(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); } };
  const secret = recall<Record<string, string>>('secrets', {})[id];
  // The listed road this ticket is on (by pin, or by the name the reporter typed), for "report another" and "all tickets here" links.
  const { data: road } = useAsync<Road | null>(async () => { if (!t) return null; const hits = await searchRoads(t.road_name ?? '', 3); return hits.find((r) => ticketOnRoad(r, [t.lng, t.lat], t.road_name) || (t.road_name && normalizeRoadName(r.name) === normalizeRoadName(t.road_name))) ?? null; }, [t?.id], null);
  if (loading) return <p className="muted">Loading…</p>;
  if (!t) return <Empty>No ticket {id}. <Link to="/roads">Back to the map</Link></Empty>;
  const mag = magistrateFor(people, t.district_id);
  return (<>
    <Crumb items={[{ to: '/roads', label: 'Roads' }, { label: t.id }]} />
    <div className="card" style={{ borderLeft: '4px solid var(--accent)' }}>
      <div className="row between"><div><div className="eyebrow">{t.id} · {CATEGORY_LABEL[t.category]} · {SEVERITY.find((s) => s.key === t.severity)?.label}</div><h2>{t.road_name ?? t.location_text}</h2></div><div className="row"><StatusBadge status={t.status} /><ShareButton /></div></div>
      <p style={{ whiteSpace: 'pre-wrap' }}>{t.description}</p>
      <div className="grid cols-2">
        <TicketLocationMap lng={t.lng} lat={t.lat} />
        <div className="small">
          <div className="row between" style={{ borderBottom: '1px solid var(--line)', padding: '6px 0' }}><span className="muted">Where</span><strong>{t.location_text}</strong></div>
          <div className="row between" style={{ borderBottom: '1px solid var(--line)', padding: '6px 0' }}><span className="muted">Maintained by</span><strong>{MAINTAINER_LABEL[t.maintainer]}</strong></div>
          {t.maintainer === 'county' && <div className="row between" style={{ borderBottom: '1px solid var(--line)', padding: '6px 0' }}><span className="muted">District</span><strong>{t.district_id ? (mag ? <Link to={`/leaders/${mag.id}`}>District {t.district_id} · {mag.full_name}</Link> : `District ${t.district_id}`) : 'Not determined'}</strong></div>}
          <div className="row between" style={{ borderBottom: '1px solid var(--line)', padding: '6px 0' }}><span className="muted">Reported</span><strong>{dateLong(t.created_at.slice(0, 10))}</strong></div>
          <div className="row between" style={{ borderBottom: '1px solid var(--line)', padding: '6px 0' }}><span className="muted">Agency handoff</span><strong>{t.maintainer === 'county' && t.submitted_to_county_at ? dateLong(t.submitted_to_county_at.slice(0, 10)) + (t.county_reference ? ` · ref ${t.county_reference}` : '') : events.some((e) => e.kind === 'submitted') ? 'Sent; see timeline' : 'Not recorded as sent'}</strong></div>
          {t.fixed_at && <div className="row between" style={{ padding: '6px 0' }}><span className="muted">Fixed</span><strong>{dateLong(t.fixed_at.slice(0, 10))}</strong></div>}
          {t.duplicate_of && <div style={{ padding: '6px 0' }}>Duplicate of <Link to={`/roads/tickets/${t.duplicate_of}`}>{t.duplicate_of}</Link></div>}
        </div>
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <Link className="btn small" to={road ? `/roads/report?road=${encodeURIComponent(road.id)}` : '/roads/report'}>Report another problem{road ? ` on ${road.name}` : ''}</Link>
        {road && <Link className="btn small" to={`/roads?road=${encodeURIComponent(road.id)}`}>All requests on {road.name}</Link>}
        <FlagButton table="tickets" id={t.id} label="Report a problem with this ticket" />{secret && <span className="badge ok">You reported this</span>}
      </div>
    </div>
    <Section title={`Photos (${photos.length})`} />
    {photos.length === 0 ? <div className="card small muted">No approved photos yet. Photos appear after a quick review. Have one? Add it below.</div> : <div className="photo-grid">{photos.map((p) => <a key={p.id} href={publicPhotoUrl(p.public_path)} target="_blank" rel="noopener noreferrer"><img src={publicPhotoUrl(p.public_path)} alt={p.caption?.trim() || `Resident photo for the ${CATEGORY_LABEL[t.category].toLowerCase()} report on ${t.road_name ?? t.location_text}`} loading="lazy" /><div className="tiny muted">{p.taken_at ? dateLong(p.taken_at.slice(0, 10)) : relTime(p.created_at)} · resident-submitted</div></a>)}</div>}
    <div className="card" style={{ marginTop: 10 }}>
      <div className="row between"><span className="small"><Camera size={14} /> <strong>Add photos</strong> <span className="muted">anyone can; up to {MAX_PHOTOS} at a time, reviewed before they appear, location data removed on your device</span></span><label className="btn small primary">Take or choose photos<input type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} disabled={adding.some((p) => p.uploading)} /></label></div>
      {photoError && <p className="small" role="alert">Photo upload: {photoError}</p>}
      {adding.length > 0 && <div className="photo-grid" style={{ marginTop: 8 }}>{adding.map((p) => <div key={p.url} style={{ position: 'relative' }}><img src={p.url} alt="" style={{ opacity: p.uploading ? .5 : 1 }} />{p.error ? <span className="badge bad" style={{ position: 'absolute', bottom: 4, left: 4 }}>failed: {p.error}</span> : <span className="badge" style={{ position: 'absolute', bottom: 4, left: 4 }}>{p.uploading ? 'uploading' : 'awaiting review'}</span>}</div>)}</div>}
      {addedOk > 0 && <p className="small" style={{ margin: '8px 0 0' }} aria-live="polite">Thank you. {addedOk} photo{addedOk > 1 ? 's' : ''} added to {t.id}; {addedOk > 1 ? 'they appear' : 'it appears'} here once the hub team has reviewed {addedOk > 1 ? 'them' : 'it'}.</p>}
    </div>
    <Section title="Timeline" />
    <ul className="timeline">{events.map((e) => <li key={e.id}><div className="small muted">{relTime(e.created_at)} · {e.actor === 'county' ? 'County' : e.actor === 'admin' ? 'Hub team' : e.actor === 'reporter' ? 'Reporter' : e.actor === 'resident' ? 'A resident' : 'System'}</div><div>{label(e.kind, e.to_status)}{e.note && <span className="small"> · {e.note}</span>}</div></li>)}</ul>
    <Section title="Is this still a problem?" />
    <div className="card">
      <p className="small">Anyone can confirm. Two independent "looks fixed" confirmations, or one from the original reporter, mark the ticket fixed. A photo helps: add one above.</p>
      <label className="field"><span>Note <span className="hint">optional</span></span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></label>
      <div className="row"><button className="btn" disabled={busy} onClick={() => confirm('still_issue')}>Still an issue</button><button className="btn primary" disabled={busy} onClick={() => confirm('fixed')}>Looks fixed</button>{msg && <span className="small">{msg}</span>}</div>
    </div>
    <SourceNote>Resident-submitted. Reporter contact details are stored privately and never published. An email sent by the hub does not establish agency receipt or a completed repair.</SourceNote>
    <BriefSignup title="Get road report updates each week">Each Monday the Calloway Brief lists new road reports and any county responses, alongside Fiscal Court actions and local news.</BriefSignup>
  </>);
}
const label = (kind: string, to: string | null) => ({ created: 'Reported through the hub', status_change: `Status changed to ${to?.replace(/_/g, ' ')}`, confirmation_still_issue: 'Confirmed still an issue', confirmation_fixed: 'Reported as fixed', note: 'Note added', merged: 'Merged as a duplicate', county_update: 'Update from the county', agency_reply: 'Agency reply received', ai_agency_reply: 'AI summary of agency reply supplied to the hub', submitted: 'Sent to road agency', edited: 'Reporter edited the description' } as Record<string, string>)[kind] ?? kind;
