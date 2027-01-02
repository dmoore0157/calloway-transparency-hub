import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import * as maplibregl from 'maplibre-gl';
import type { Map as MLMap } from 'maplibre-gl';
import exifr from 'exifr';
import { Camera, Copy, Check, ExternalLink, MapPin, Crosshair } from 'lucide-react';
import { useMap, setRoadHighlight, addDistrictLayer, COUNTY_CENTER } from '../../components/MapView';
import { districtAt, DISTRICT_MAP_URL } from '../../lib/districts';
import { backendReady, callFn } from '../../lib/supabase';
import { deviceToken, recall, remember } from '../../lib/device';
import { followNewReport } from '../../lib/pwa';
import { resizePhoto, uploadPhoto } from '../../lib/photos';
import { api, type Ticket } from '../../lib/api';
import { nearestOnRoad, roadBounds, roadById, roadGeoJSON, roadMidpoint, type Road } from '../../lib/roads';
import { CATEGORY_LABEL, SEVERITY, MAINTAINER_LABEL, COUNTY } from './labels';
import { RoadSearch } from './RoadSearch';
import { people } from '../../lib/data';
import { magistrateFor } from '../../lib/roadDistrict';
import { Empty } from '../../components/ui';

type Photo = { id?: string; file: File; url: string; uploading: boolean; error?: string };
type Handoff = { agency: 'county' | 'city_murray' | null; agency_name: string; form_url: string; fields: { label: string; value: string }[]; clipboard_text: string; mailto: string; sent_to_agency?: boolean; sent_to_county?: boolean; delivery_warning?: string; delivery_uncertain?: boolean };
type Result = { id: string; reporter_secret: string; status: string; maintainer: string; district: { id: number | null; magistrate: string | null }; handoff: Handoff; possible_duplicates: Ticket[] };

/** A tap this close to the chosen road (in metres) lands the pin on the road itself. */
const SNAP_M = 60;

export default function Report() {
  const [params] = useSearchParams();
  const [step, setStep] = useState(0);
  const [pos, setPos] = useState<[number, number] | null>(null); const [locText, setLocText] = useState(''); const [roadName, setRoadName] = useState(''); const [maintainer, setMaintainer] = useState('unknown');
  // What the state's road data says for this pin, when it knows. The maintainer follows it unless the resident says it is wrong.
  const [mapMaintainer, setMapMaintainer] = useState<string | null>(null); const [changing, setChanging] = useState(false);
  const fromMap = (m: string) => { setMapMaintainer(m !== 'unknown' ? m : null); setChanging(false); if (m !== 'unknown') setMaintainer(m); };
  // Where the road name came from decides whether the map may overwrite it: a chosen road or typed name wins; a reverse-geocoded guess yields.
  const roadFrom = useRef<'' | 'search' | 'typed' | 'map'>('');
  const locAuto = useRef(false); // true while "Describe the spot" holds the geocoder's text rather than the resident's
  const [road, setRoad] = useState<Road | null>(null); const [pinOnRoad, setPinOnRoad] = useState(false); const [approx, setApprox] = useState(false);
  const [category, setCategory] = useState('pothole'); const [severity, setSeverity] = useState('routine'); const [description, setDescription] = useState(''); const [photos, setPhotos] = useState<Photo[]>([]);
  const [photoError, setPhotoError] = useState('');
  const [contact, setContact] = useState(() => ({ first_name: '', last_name: '', phone: '', email: '', home_address: '', email_opt_in: true, ...recall<Partial<{ first_name: string; last_name: string; phone: string; email: string; home_address: string; email_opt_in: boolean; share_with_county: boolean }>>('contact', {}), share_with_county: false }));
  const [district, setDistrict] = useState<string>('');
  const districtEdited = useRef(false);
  const mapDistrict = pos ? districtAt(pos) : null;
  useEffect(() => { if (!districtEdited.current) setDistrict(mapDistrict ? String(mapDistrict) : ''); }, [mapDistrict]);
  const [nearby, setNearby] = useState<Ticket[]>([]); const [confirmNotDup, setConfirmNotDup] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [result, setResult] = useState<Result | null>(null);
  const [briefOptIn, setBriefOptIn] = useState(false);
  const mapEl = useRef<HTMLDivElement>(null); const marker = useRef<maplibregl.Marker | null>(null); const roadRef = useRef<Road | null>(null); const pendingRoad = useRef<Road | null | undefined>(undefined);
  const map = useMap(mapEl, { zoom: 10.5, fallbackText: 'The map is unavailable in this browser. Find a road above, then use the button to place an approximate pin and describe the exact spot.', onReady: (m) => { addDistrictLayer(m); m.on('click', (e) => place([e.lngLat.lng, e.lngLat.lat])); if (pendingRoad.current !== undefined) { drawRoad(m, pendingRoad.current); pendingRoad.current = undefined; } }, onGeolocate: (c) => place([c.longitude, c.latitude]) });

  const place = (ll: [number, number], opts: { approximate?: boolean } = {}) => {
    const r = roadRef.current;
    let onRoad = false;
    if (r && !opts.approximate) { const n = nearestOnRoad(r, ll); if (n.distance <= SNAP_M) { ll = n.point; onRoad = true; } }
    if (opts.approximate) onRoad = true;
    districtEdited.current = false; setDistrict(String(districtAt(ll) ?? '')); setPinOnRoad(onRoad); setApprox(Boolean(opts.approximate)); setPos(ll);
    if (onRoad && r) { setRoadName(r.name); roadFrom.current = 'search'; fromMap(r.maintainer); }
    else { setMapMaintainer(null); setMaintainer('unknown'); setChanging(false); if (r && roadFrom.current === 'search') roadFrom.current = 'map'; } // off the chosen road: the geocoder may name the road under the pin
    const m = map.current; if (!m) return;
    if (!marker.current) { marker.current = new maplibregl.Marker({ color: '#FCBA45', draggable: true }).setLngLat(ll).addTo(m); marker.current.on('dragend', () => { const p = marker.current!.getLngLat(); placeRef.current([p.lng, p.lat]); }); } else marker.current.setLngLat(ll);
    if (m.getZoom() < 14) m.easeTo({ center: ll, zoom: 15 });
  };
  const placeRef = useRef(place); placeRef.current = place; // the marker's drag handler is registered once and always calls the latest place()

  /** Draws (or clears) the chosen road under the map's labels and fits the view to it. */
  const drawRoad = (m: MLMap, r: Road | null, fit = true) => setRoadHighlight(m, r ? roadGeoJSON(r) : null, r && fit ? { fit: true, bounds: roadBounds(r) } : {});
  const selectRoad = (r: Road | null, opts: { fit?: boolean } = {}) => {
    const prev = roadRef.current;
    roadRef.current = r; setRoad(r); setPinOnRoad(false); setApprox(false);
    if (!r && prev && maintainer === prev.maintainer) { setMaintainer('unknown'); setMapMaintainer(null); } // the chip came from the road just cleared
    if (r) { setRoadName(r.name); roadFrom.current = 'search'; fromMap(r.maintainer); }
    else if (roadFrom.current === 'search') { setRoadName(''); roadFrom.current = ''; }
    const m = map.current;
    if (m && m.isStyleLoaded()) drawRoad(m, r, opts.fit !== false); else pendingRoad.current = r;
    if (r && pos) { // an earlier pin: keep it only if it is on this road
      if (nearestOnRoad(r, pos).distance <= SNAP_M) place(pos); else { marker.current?.remove(); marker.current = null; districtEdited.current = false; setDistrict(''); setPos(null); setNearby([]); if (locAuto.current) { setLocText(''); locAuto.current = false; } }
    }
  };
  /** An address or a landmark from the finder: the pin goes there, and the "describe the spot" box gets its label. */
  const pickPlace = (p: { label: string; lng: number; lat: number; road?: Road }) => {
    if (p.road) selectRoad(p.road, { fit: false }); // a house number on a listed road: the road is chosen, the pin lands on it
    place([p.lng, p.lat]);
    setLocText(p.label); locAuto.current = true;
    const m = map.current; if (m) m.easeTo({ center: [p.lng, p.lat], zoom: Math.max(m.getZoom(), 16), duration: 600 });
  };
  // Deep link: /roads/report?road=doores-trail preselects the road (used by ticket pages and site search).
  useEffect(() => { const id = params.get('road'); if (id) roadById(id).then((r) => { if (r) selectRoad(r); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!pos) return; let active = true; api.nearby(pos[1], pos[0]).then((r) => { if (active) setNearby(r); }); reverseGeocode(pos).then((r) => { if (!active || !r) return; if (roadFrom.current !== 'typed' && roadFrom.current !== 'search' && r.road) { setRoadName(r.road); roadFrom.current = 'map'; } if (!pinOnRoad) { if (r.source === 'kytc') fromMap(r.maintainer); else { setMapMaintainer(null); if (r.maintainer !== 'unknown') setMaintainer(r.maintainer); } } if (!locText && !approx && r.display) { setLocText(r.display); locAuto.current = true; } }); return () => { active = false; }; }, [pos]); // eslint-disable-line react-hooks/exhaustive-deps

  const addPhotos = async (files: FileList | null) => {
    if (!files) return;
    setPhotoError('');
    for (const f of Array.from(files).slice(0, 4 - photos.length)) {
      try { const gps = await exifr.gps(f).catch(() => null); if (gps && !pos && gps.latitude) place([gps.longitude, gps.latitude]); } catch { /* ignore */ }
      let resized: File;
      try { resized = await resizePhoto(f); }
      catch (e) { setPhotoError((e as Error).message); continue; }
      const url = URL.createObjectURL(resized);
      const p: Photo = { file: resized, url, uploading: true };
      setPhotos((ps) => [...ps, p]);
      try { const id = await uploadPhoto(resized); setPhotos((ps) => ps.map((x) => (x.url === url ? { ...x, id, uploading: false } : x))); }
      catch (e) { const message = (e as Error).message; setPhotoError(message); setPhotos((ps) => ps.map((x) => (x.url === url ? { ...x, uploading: false, error: message } : x))); }
    }
  };
  // Only the County and the City take reports from the hub; 'unknown' may still resolve to one of them on the server.
  const sendable = maintainer !== 'state' && maintainer !== 'private';
  const submit = async () => {
    if (!pos) return; setBusy(true); setErr('');
    try {
      remember('contact', contact);
      const location_text = approx && road ? `${locText.trim()} (pin placed at the middle of ${road.name}; the exact spot is described, not marked)` : locText;
      const r = await callFn<Result>('submit-ticket', { device_token: deviceToken(), category, severity, description, location: { lat: pos[1], lng: pos[0] }, location_text, road_name: roadName || undefined, maintainer, district_hint: district ? Number(district) : undefined, contact: { ...contact, share_with_county: sendable && contact.share_with_county }, photo_ids: photos.filter((p) => p.id).map((p) => p.id), confirm_not_duplicate: confirmNotDup, website: '' });
      setResult(r); setStep(4); window.scrollTo({ top: 0 });
      // Opt-in only. The reader still has to confirm by email before any Brief is sent.
      if (briefOptIn && contact.email) callFn('brief-subscribe', { email: contact.email, frequency: 'weekly', topics: ['County', 'Schools', 'City', 'Roads', 'Weather'] }).then(() => remember('brief:signedUp', true), () => undefined);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  if (!backendReady) return <Empty>Reporting needs the hub's backend, which is not configured in this build. Use the <a href={COUNTY.form_url}>county's form</a> directly.</Empty>;
  const locOk = approx ? locText.trim().length >= 10 : locText.trim().length >= 3;
  const canNext = [Boolean(pos && locOk), description.trim().length >= 10 && !photos.some((p) => p.uploading || p.error), Object.values(contact).every((v) => typeof v !== 'string' || v.trim().length > 0), true][step];
  const mapHint = road
    ? pos ? (approx ? <>The pin sits at the middle of <strong>{road.name}</strong>. Describe the exact spot below so a crew can find it.</> : pinOnRoad ? <>Pin is on <strong>{road.name}</strong>. Drag it along the road to the exact spot.</> : <>The pin is not on {road.name}. Drag it onto the amber line, or leave it here if the problem is on another road and check the road name below.</>)
      : <>Now tap the spot on <strong>{road.name}</strong> where the problem is. Drag the pin to adjust.</>
    : <>Find the road, address or a nearby landmark above, or tap the map, use the location button, or add a photo taken at the spot and we'll read its location. Drag the pin to adjust.</>;
  return (<>
    {step < 4 && <>
      <div className="steps">{[0, 1, 2, 3].map((i) => <span key={i} className={i <= step ? 'done' : ''} />)}</div>
      {severity === 'emergency' && <div className="notice bad" style={{ marginBottom: 12 }}><strong>Emergency?</strong> Call <a href="tel:911">911</a> first. For a blocked or flooding county road during work hours call the Road Department at <a href={`tel:${COUNTY.road_dept_phone.replace(/\D/g, '')}`}>{COUNTY.road_dept_phone}</a>; after hours call the Sheriff at <a href={`tel:${COUNTY.sheriff_phone.replace(/\D/g, '')}`}>{COUNTY.sheriff_phone}</a>. Then post it here so neighbors can see it.</div>}
    </>}
    <div style={{ display: step === 0 ? 'block' : 'none' }}>
      <h2>1. Where is the problem?</h2>
      <RoadSearch selected={road} onSelect={(r) => selectRoad(r)} onClear={() => selectRoad(null)} onPlace={pickPlace} />
      <p className="small muted map-hint" aria-live="polite"><MapPin size={14} aria-hidden="true" /><span>{mapHint}</span></p>
      <div ref={mapEl} className="map" role="region" aria-label="Pick the location" />
      <p className="small muted" style={{ marginTop: 8 }}>Magistrate district boundaries from the <a href={DISTRICT_MAP_URL} target="_blank" rel="noopener noreferrer">county-published map</a>. {mapDistrict ? `The pin falls in District ${mapDistrict} on that map.` : pos ? 'The pin does not resolve to a single district.' : 'Select the problem spot to see its suggested district.'} A verified boundary takes precedence; if none resolves, you can select a fallback before posting.</p>
      {road && !pos && <p className="small" style={{ marginTop: 8 }}><button type="button" className="btn small" onClick={() => place(roadMidpoint(road), { approximate: true })}><Crosshair size={13} aria-hidden="true" /> I can't point to it on the map: put the pin at the middle of {road.name} and I'll describe the spot</button></p>}
      <div className="grid cols-2" style={{ marginTop: 10 }}>
        <label className="field"><span>Describe the spot <span className="hint">{approx ? 'required: nearest address, landmark, mile marker, or distance from a crossroad' : 'road name, nearest address, landmark, or mile marker'}</span></span><input className="input" value={locText} onChange={(e) => { setLocText(e.target.value); locAuto.current = false; }} placeholder={road ? `e.g. ${road.name}, 200 ft east of the culvert` : 'e.g. Doores Trail, 200 ft east of the culvert'} /></label>
        <label className="field"><span>Road name</span><input className="input" value={roadName} onChange={(e) => { setRoadName(e.target.value); roadFrom.current = 'typed'; }} placeholder="auto-filled from the map when possible" /></label>
      </div>
      {mapMaintainer && !changing
        ? <p className="small">Maintained by: <strong>{MAINTAINER_LABEL[mapMaintainer]}</strong> <span className="muted">(from the state's road data)</span> <button type="button" className="btn small" onClick={() => setChanging(true)}>Not right?</button></p>
        : <><div className="row"><span className="small muted">Who maintains it?</span>{Object.entries(MAINTAINER_LABEL).map(([k, l]) => <button key={k} type="button" className={`chip ${maintainer === k ? 'active' : ''}`} onClick={() => setMaintainer(k)}>{l}</button>)}</div>
          {mapMaintainer && maintainer !== mapMaintainer && <p className="notice warn small" style={{ marginTop: 8 }}>The state's road data says {MAINTAINER_LABEL[mapMaintainer]}. We can post your report with a different answer, but it won't be sent to an agency until someone checks it. <button type="button" className="btn small" onClick={() => fromMap(mapMaintainer)}>Use {MAINTAINER_LABEL[mapMaintainer]}</button></p>}</>}
      {maintainer === 'state' && <div className="notice warn" style={{ marginTop: 8 }}>State routes (US and KY highways) are maintained by the Kentucky Transportation Cabinet, {COUNTY.kytc_label}: <a href={`tel:${COUNTY.kytc_phone.replace(/\D/g, '')}`}>{COUNTY.kytc_phone}</a>. You can still post it here so it is on the public record.</div>}
      {maintainer === 'city_murray' && <div className="notice warn" style={{ marginTop: 8 }}>Streets inside Murray city limits are the {COUNTY.murray_label}: <a href={`tel:${COUNTY.murray_phone.replace(/\D/g, '')}`}>{COUNTY.murray_phone}</a>, extension {COUNTY.murray_ext}. Post it here and we can also send it to them for you.</div>}
      {nearby.length > 0 && <div className="notice" style={{ marginTop: 8 }}><strong>Already reported nearby?</strong> {nearby.map((t) => <span key={t.id}><Link to={`/roads/tickets/${t.id}`}>{t.id} ({CATEGORY_LABEL[t.category]})</Link> </span>)}<label className="small" style={{ display: 'block', marginTop: 4 }}><input type="checkbox" checked={confirmNotDup} onChange={(e) => setConfirmNotDup(e.target.checked)} /> This is a different problem</label></div>}
    </div>
    {step === 1 && <>
      <h2>2. What's wrong?</h2>
      <div className="row" style={{ marginBottom: 10 }}>{Object.entries(CATEGORY_LABEL).map(([k, l]) => <button key={k} type="button" className={`chip ${category === k ? 'active' : ''}`} onClick={() => setCategory(k)}>{l}</button>)}</div>
      <div className="grid cols-4" style={{ marginBottom: 10 }}>{SEVERITY.map((s) => <button key={s.key} type="button" className="stat" style={{ textAlign: 'left', cursor: 'pointer', ['--stat-bar' as string]: severity === s.key ? 'var(--amber)' : '#C9D5E3', outline: severity === s.key ? '3px solid var(--amber)' : undefined, outlineOffset: 1 }} onClick={() => setSeverity(s.key)} aria-pressed={severity === s.key}><div className="label">{s.label}</div><div className="small">{s.hint}</div></button>)}</div>
      <label className="field"><span>Describe it <span className="hint">size, how long it's been there, what happens when it rains, anything that helps a crew find and fix it. Please don't include personal information; this is public.</span></span><textarea className="input" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} style={{ minHeight: 120 }} /></label>
      <div className="row between"><span className="small"><Camera size={14} /> Photos ({photos.length}/4) <span className="muted">reviewed before they appear publicly; location data is removed automatically</span></span><label className="btn small">Take or choose photos<input type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} disabled={photos.length >= 4} /></label></div>
      {photoError && <p className="small" role="alert">Photo upload: {photoError} Remove any failed attachment before continuing.</p>}
      {photos.length > 0 && <div className="photo-grid" style={{ marginTop: 8 }}>{photos.map((p) => <div key={p.url} style={{ position: 'relative' }}><img src={p.url} alt="" style={{ opacity: p.uploading ? .5 : 1 }} />{p.error && <span className="badge bad" style={{ position: 'absolute', bottom: 4, left: 4 }}>failed</span>}{p.uploading && <span className="badge" style={{ position: 'absolute', bottom: 4, left: 4 }}>uploading</span>}<button type="button" className="btn small" style={{ position: 'absolute', top: 4, right: 4, padding: '2px 6px' }} onClick={() => setPhotos((ps) => ps.filter((x) => x !== p))} aria-label="Remove photo">×</button></div>)}</div>}
    </>}
    {step === 2 && <>
      <h2>3. Your contact details</h2>
      <div className="notice" style={{ marginBottom: 12 }}>The County and City forms ask for contact information separately from the location of the problem. <strong>The hub stores your contact information privately.</strong> We use it only for your report and updates you request.</div>
      <div className="grid cols-2">
        <label className="field"><span>First name</span><input className="input" value={contact.first_name} onChange={(e) => setContact({ ...contact, first_name: e.target.value })} autoComplete="given-name" /></label>
        <label className="field"><span>Last name</span><input className="input" value={contact.last_name} onChange={(e) => setContact({ ...contact, last_name: e.target.value })} autoComplete="family-name" /></label>
        <label className="field"><span>Phone</span><input className="input" type="tel" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} autoComplete="tel" /></label>
        <label className="field"><span>Email</span><input className="input" type="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} autoComplete="email" /></label>
      </div>
      <label className="field"><span>Your contact address, city, state, zip</span><input className="input" value={contact.home_address} onChange={(e) => setContact({ ...contact, home_address: e.target.value })} autoComplete="street-address" /><span className="hint">The road problem’s location is entered above. Agencies ask for a separate address to contact the person reporting it.</span></label>
      {maintainer === 'county' && <label className="field"><span>Magistrate district for the problem location <span className="hint">verified boundary takes precedence; select a fallback if unknown</span></span><select className="input" value={district} onChange={(e) => { districtEdited.current = true; setDistrict(e.target.value); }}><option value="">Not sure</option>{[1, 2, 3, 4].map((d) => <option key={d} value={d}>District {d}{magistrateFor(people, d) ? ` · ${magistrateFor(people, d)!.full_name}` : ''}</option>)}</select></label>}
      {mapDistrict && district && Number(district) !== mapDistrict && <p className="notice warn small">The county map places your pin in District {mapDistrict}, but you selected District {district}. Check that the pin marks the exact problem spot; the verified boundary takes precedence; move the pin if needed.</p>}
      <label className="small"><input type="checkbox" checked={contact.email_opt_in} onChange={(e) => setContact({ ...contact, email_opt_in: e.target.checked })} /> Email me my tracking link and status changes</label>
      <label className="small" style={{ display: 'block', marginTop: 6 }}><input type="checkbox" checked={briefOptIn} onChange={(e) => setBriefOptIn(e.target.checked)} disabled={!contact.email} /> Also send me the free weekly Calloway Brief: road reports, Fiscal Court actions and local news. You'll get a confirmation email first.</label>
      {sendable ? <label className="small" style={{ display: 'block', marginTop: 6 }}><input type="checkbox" checked={contact.share_with_county} onChange={(e) => setContact({ ...contact, share_with_county: e.target.checked })} /> <strong>Send my report to the {maintainer === 'city_murray' ? 'City of Murray Street Department' : maintainer === 'county' ? 'County Road Department' : 'City or County, whichever maintains this road,'}</strong> with my name, address, phone and email, and relay its replies to me. <span className="hint">If you leave this unchecked, your report is only posted here.</span></label>
        : <p className="small muted" style={{ marginTop: 6 }}>{maintainer === 'state' ? <>The hub can't send reports to the state for you. After posting, call the Kentucky Transportation Cabinet at {COUNTY.kytc_phone}.</> : 'This is listed as a private road, so there is no road agency to send it to. Your report is only posted here.'}</p>}
    </>}
    {step === 3 && <>
      <h2>4. Review and post</h2>
      <div className="card"><div className="row between"><strong>{CATEGORY_LABEL[category]}</strong><span className="badge warn">{SEVERITY.find((s) => s.key === severity)?.label}</span></div><p className="small" style={{ margin: '6px 0' }}><MapPin size={13} /> {locText}{roadName && ` · ${roadName}`} · {MAINTAINER_LABEL[maintainer]}{district && ` · District ${district}`}{approx && ' · pin placed at the middle of the road'}</p><p style={{ whiteSpace: 'pre-wrap' }}>{description}</p><p className="small muted" style={{ margin: 0 }}>{photos.filter((p) => p.id).length} photo(s) attached · reported by {contact.first_name} (name not shown publicly)</p></div>
      <p className="small muted" style={{ marginTop: 8 }}>Posting creates a public hub ticket. Agency submission depends on the road maintainer, your permission and the available agency channel. The next screen will say clearly whether it was sent.</p>
      {err && <p className="small" style={{ color: 'var(--bad)' }}>{err}</p>}
    </>}
    {step < 4 && <div className="row between" style={{ marginTop: 14 }}>{step > 0 ? <button className="btn" onClick={() => setStep(step - 1)}>Back</button> : <span />}{step < 3 ? <button className="btn primary" disabled={!canNext} onClick={() => setStep(step + 1)}>Continue</button> : <button className="btn primary" disabled={busy} onClick={submit}>{busy ? 'Posting…' : 'Post report'}</button>}</div>}
    {step === 4 && result && <Handoff result={result} teamSends={contact.share_with_county !== false} />}
  </>);
}

function Handoff({ result, teamSends }: { result: Result; teamSends: boolean }) {
  const [copied, setCopied] = useState(false);
  const secrets = recall<Record<string, string>>('secrets', {});
  if (!secrets[result.id]) { secrets[result.id] = result.reporter_secret; remember('secrets', secrets); }
  // When alerts are already on in this browser, follow the new report so its status changes arrive as alerts.
  useEffect(() => { followNewReport().catch(() => undefined); }, [result.id]);
  const handoff = result.handoff;
  const sent = Boolean(handoff.sent_to_agency);
  const agency = handoff.agency_name;
  return <>
    <div className="card ok" style={{ borderLeft: '4px solid var(--ok)' }}>
      <h2>Posted: <Link to={`/roads/tickets/${result.id}`}>{result.id}</Link></h2>
      <p>Your public report is on the map. Photos appear after review. <Link to={`/roads/tickets/${result.id}`}>Track this report</Link>, or <Link to="/app">get an alert</Link> when its status changes.</p>
      {result.district.id && <p className="small">District recorded: District {result.district.id}{magistrateFor(people, result.district.id) ? ` · ${magistrateFor(people, result.district.id)!.full_name}` : ''}</p>}
      {result.possible_duplicates?.length > 0 && <p className="small">Similar reports: {result.possible_duplicates.map((d) => <Link key={d.id} to={`/roads/tickets/${d.id}`}>{d.id} </Link>)}</p>}
    </div>
    <div className="card" style={{ marginTop: 12 }}>
      <h3>{sent ? `Emailed to the ${agency}` : handoff.delivery_uncertain ? 'Agency delivery unconfirmed' : 'Agency submission still needed'}</h3>
      {sent ? <p>We sent the report on your behalf. This confirms delivery to our email provider, not that the agency accepted or fixed it. Replies to the hub's ticket address will be reviewed and relayed to you if you chose email updates.</p>
        : <p>{handoff.delivery_uncertain ? "Agency delivery could not be confirmed. Do not resend until the hub checks the original attempt." : result.maintainer === 'state' ? <>This road is maintained by the state, and the hub can't send reports there for you. Call the Kentucky Transportation Cabinet at {COUNTY.kytc_phone}.</> : result.maintainer === 'private' ? 'This is listed as a private road, so it was not sent to a road agency.' : !teamSends ? 'You did not check the box to send this to the road agency, so it is only posted on the hub.' : handoff.agency ? `The email to the ${agency} did not go out. You can use the official form below or contact the agency.` : 'The road maintainer needs to be confirmed before agency submission. The hub has not sent this report.'}</p>}
      {handoff.delivery_warning && <p role="alert">{handoff.delivery_warning}</p>}
      {!sent && !handoff.delivery_uncertain && handoff.form_url && <div className="row">
        <a className="btn brand" href={handoff.form_url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Open {handoff.agency === 'city_murray' ? 'City PDF' : 'County form'}</a>
        <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(handoff.clipboard_text); setCopied(true); } catch { /* clipboard unavailable */ } }}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy report details'}</button>
      </div>}
      {handoff.agency === 'city_murray' && !sent && <p className="small muted">The City's PDF Submit button opens an email in a supported desktop PDF reader. It may not work in a phone browser.</p>}
      {handoff.agency === 'county' && <p className="small muted">County Road Department: <a href={`tel:${COUNTY.road_dept_phone.replace(/\D/g, '')}`}>{COUNTY.road_dept_phone}</a>. For emergencies call 911.</p>}
    </div>
  </>;
}

type Reverse = { road: string; display: string; maintainer: string; town?: string; source?: 'kytc' | 'geocoder'; road_slug?: string | null; ref?: string | null };
/** The road under a point: name and maintainer from the state's road data when the backend has it, else a geocoder's guess. */
async function reverseGeocode(ll: [number, number]): Promise<Reverse | null> {
  try {
    const r = await callFn<Reverse>('geocode', { lat: ll[1], lng: ll[0] });
    return r;
  } catch { return null; }
}
export { COUNTY_CENTER };
