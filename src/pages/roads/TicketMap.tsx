import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import * as maplibregl from 'maplibre-gl';
import { useMap, addTicketLayer, addDistrictLayer, setRoadHighlight, MapLegend } from '../../components/MapView';
import { api } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { backendReady } from '../../lib/supabase';
import { Empty, StatusBadge } from '../../components/ui';
import { CATEGORY_LABEL, MAINTAINER_LABEL } from './labels';
import { relTime } from '../../lib/format';
import { roadById, roadBounds, roadGeoJSON, ticketOnRoad, type Road } from '../../lib/roads';
import { RoadSearch } from './RoadSearch';

const OPEN = ['reported', 'submitted_to_county', 'acknowledged', 'in_progress'];
export default function TicketMap() {
  const ref = useRef<HTMLDivElement>(null);
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<'open' | 'fixed' | 'all'>('open');
  // A chosen road (also from /roads?road=doores-trail) highlights it on the map and narrows the list to its tickets.
  const [road, setRoad] = useState<Road | null>(null); const roadRef = useRef<Road | null>(null);
  useEffect(() => { const id = params.get('road'); if (id) roadById(id).then((r) => { if (r) pickRoad(r, false); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const statuses = filter === 'open' ? OPEN : filter === 'fixed' ? ['fixed'] : undefined;
  const { data: fc } = useAsync(() => api.geojson(statuses), [filter], { type: 'FeatureCollection', features: [] } as GeoJSON.FeatureCollection);
  const { data: all } = useAsync(() => api.tickets({ status: statuses, limit: road ? 1000 : 12 }), [filter, road?.id], []);
  const tickets = road ? all.filter((t) => ticketOnRoad(road, [t.lng, t.lat], t.road_name)) : all;
  const map = useMap(ref, { onReady: (m) => { addDistrictLayer(m); addTicketLayer(m, fc, (p, ll) => { new maplibregl.Popup({ offset: 10 }).setLngLat(ll).setHTML(`<strong>${CATEGORY_LABEL[String(p.category)] ?? p.category}</strong><br/>${p.road_name ?? p.location_text}<br/><a href="${import.meta.env.BASE_URL}roads/tickets/${p.id}">${p.id} ›</a>`).addTo(m); }); draw(roadRef.current); } });
  if (map.current?.isStyleLoaded()) addTicketLayer(map.current, fc);
  const draw = (r: Road | null) => { const m = map.current; if (m && m.isStyleLoaded()) setRoadHighlight(m, r ? roadGeoJSON(r) : null, r ? { fit: true, bounds: roadBounds(r) } : {}); };
  const pickRoad = (r: Road | null, updateUrl = true) => {
    roadRef.current = r; setRoad(r); draw(r);
    if (updateUrl) setParams((p) => { const n = new URLSearchParams(p); if (r) n.set('road', r.id); else n.delete('road'); return n; }, { replace: true });
  };
  const counts = { open: fc.features.length };
  return (<>
    <p className="lede">Every road problem residents have reported through the hub, where it is, and what has happened since. The county's own form doesn't show the public what has been submitted; this does.</p>
    {!backendReady && <Empty>The road ticket system needs the hub's backend, which is not configured in this build.</Empty>}
    <div className="road-filter"><RoadSearch compact label="Find a road on the map" placeholder="Find a road: name or highway number" selected={road} onSelect={pickRoad} onClear={() => pickRoad(null)} /></div>
    <div className="row between" style={{ marginBottom: 8 }}>
      <div className="row">{(['open', 'fixed', 'all'] as const).map((f) => <button key={f} className={`chip ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>{f === 'open' ? 'Open' : f === 'fixed' ? 'Fixed' : 'All'}</button>)}<span className="small muted">{road ? `${tickets.length} on ${road.name}` : `${counts.open} shown`}</span></div>
      <Link to={road ? `/roads/report?road=${encodeURIComponent(road.id)}` : '/roads/report'} className="btn primary">{road ? `Report a problem on ${road.name}` : 'Report a problem'}</Link>
    </div>
    <div ref={ref} className="map tall" role="region" aria-label="Map of road requests" />
    <MapLegend />
    <p className="small muted">Magistrate boundaries from the <a href="https://callowaycountyky.gov/magistrate-districts-map/" target="_blank" rel="noopener noreferrer">county-published district map</a>. Tickets use the district selected by the reporter when it differs from the map.</p>
    {road && <p className="small muted" style={{ marginTop: 8 }}><strong>{road.name}</strong>{road.ref && road.ref !== road.name ? ` (${road.ref})` : ''} is highlighted in amber. Maintained by {MAINTAINER_LABEL[road.maintainer]}{road.town ? `, ${road.town}` : ''}. The cards below are the {filter === 'all' ? '' : filter + ' '}requests on this road.</p>}
    <h2 className="sr-only">Road requests on the map</h2>
    <div className="grid cols-3" style={{ marginTop: 16 }}>
      {tickets.length === 0 ? <div className="card small muted">{road ? <>No {filter === 'all' ? '' : filter + ' '}requests on {road.name} yet. <Link to={`/roads/report?road=${encodeURIComponent(road.id)}`}>Be the first to report one.</Link></> : <>No {filter === 'all' ? '' : filter} requests yet.</>}</div> : tickets.map((t) => <Link key={t.id} to={`/roads/tickets/${t.id}`} className="linkcard" style={{ borderTopColor: 'var(--accent)' }}><div className="row between"><span className="tiny muted">{t.id}</span><StatusBadge status={t.status} /></div><h3 style={{ fontSize: 15, marginTop: 6 }}>{CATEGORY_LABEL[t.category]} · {t.road_name ?? t.location_text}</h3><p>{t.description.slice(0, 100)}{t.description.length > 100 ? '…' : ''}</p><p className="tiny">{relTime(t.created_at)}{t.photo_count ? ` · ${t.photo_count} photo${t.photo_count > 1 ? 's' : ''}` : ''}{t.district_id ? ` · District ${t.district_id}` : ''}</p></Link>)}
    </div>
    <div className="grid cols-3" style={{ marginTop: 16 }}><div className="card"><div className="eyebrow">How it works</div><p className="small" style={{ margin: '6px 0 0' }}>You report it here with a pin and photos. The hub posts it publicly and hands you the county's form, pre-filled.</p></div><div className="card"><div className="eyebrow">Your privacy</div><p className="small" style={{ margin: '6px 0 0' }}>Your name, phone, email and address are stored privately and never shown. Only the problem is public.</p></div><div className="card"><div className="eyebrow">Tracking</div><p className="small" style={{ margin: '6px 0 0' }}>Anyone can confirm "still an issue" or "looks fixed", with a photo. Districts are compared on response time.</p></div></div>
  </>);
}
