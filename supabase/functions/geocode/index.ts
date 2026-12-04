import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { service, hub, json, fail, preflight, sha256, ipOf, underLimit, str } from './common.ts';

// Two jobs, both cached in hub.geocode_cache and rate limited per IP:
//   reverse  { lat, lng }  -> the road under a pin. The road and its maintainer come from hub.roads (the state's road
//                             data, loaded by hub.refresh_roads()); Photon/Nominatim only add a readable address.
//   forward  { q }         -> places and addresses matching what someone typed ("Hazel post office", "1204 Doores Trl"),
//                             limited to Calloway County. Used by the road finder when no road name matches.
const UA = Deno.env.get('NOMINATIM_USER_AGENT') ?? 'CallowayCountyTransparencyHub/1.0 (public road-ticket tool)';
const STATE_ROUTE = /\b(US|U\.S\.|KY|State Route|SR|Highway|Hwy)[\s-]?\d+/i;
// Calloway County with a small margin: west, south, east, north.
const BBOX = [-88.56, 36.44, -87.96, 36.81] as const;
const inCounty = (lng: number, lat: number) => lng >= BBOX[0] && lng <= BBOX[2] && lat >= BBOX[1] && lat <= BBOX[3];
type Place = { label: string; detail: string; lat: number; lng: number; kind: string };
/** A geocoder that could not be reached: logged (the function otherwise answers 502 with no clue why) and treated as absent. */
const upstreamFail = (e: unknown) => { console.error('geocoder fetch failed:', String(e)); return null; };
const checked = (r: Response | null, who: string) => { if (r && !r.ok) console.error(`${who} answered ${r.status}`); return r; };

Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  let lat = NaN, lng = NaN, q = '';
  if (req.method === 'POST') { const b = await req.json().catch(() => ({})); lat = Number(b.lat); lng = Number(b.lng); q = str(b.q, 120); }
  else { const u = new URL(req.url); lat = Number(u.searchParams.get('lat')); lng = Number(u.searchParams.get('lng')); q = str(u.searchParams.get('q') ?? '', 120); }
  const sb = service();
  if (!(await underLimit(sb, `geo:ip:${await sha256(ipOf(req))}`, 300))) return fail('rate_limited', 'Too many lookups', 429);
  if (q) return forward(sb, q);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return fail('validation', 'lat and lng, or q, required');
  return reverse(sb, lat, lng);
});

async function reverse(sb: ReturnType<typeof service>, lat: number, lng: number) {
  const key = `rev2:${lat.toFixed(4)},${lng.toFixed(4)}`;
  const { data: cached } = await hub(sb).from('geocode_cache').select('result').eq('key', key).maybeSingle();
  if (cached) return json(cached.result);
  // The fact first: the nearest road in hub.roads within 40 m, with the maintainer the state records.
  const { data: fact } = await hub(sb).rpc('nearest_road', { lat, lng, meters: 40 }).maybeSingle();
  // Then a readable address for the "describe the spot" box. Photon (komoot) first, Nominatim as a fallback.
  let road = '', town = '', county = '', display = '', osm: unknown = null, house = '';
  const ph = checked(await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&limit=1&lang=en`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(6000) }).catch(upstreamFail), 'photon');
  if (ph?.ok) {
    const j = await ph.json(); const p = j.features?.[0]?.properties ?? {};
    road = p.street ?? (p.osm_key === 'highway' ? p.name : '') ?? ''; house = p.housenumber ?? ''; town = p.city ?? p.town ?? p.village ?? p.locality ?? ''; county = p.county ?? ''; display = j.features?.[0] ? [[house, road || p.name].filter(Boolean).join(' '), town, p.postcode].filter(Boolean).join(', ') : ''; osm = p.osm_id ?? null;
  }
  if (!road && !fact) {
    const r = checked(await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=17&addressdetails=1`, { headers: { 'User-Agent': UA, 'Accept-Language': 'en' }, signal: AbortSignal.timeout(6000) }).catch(upstreamFail), 'nominatim');
    if (r?.ok) { const j = await r.json(); const a = j.address ?? {}; road = a.road ?? a.pedestrian ?? a.footway ?? road; house = a.house_number ?? house; town = a.town ?? a.city ?? a.village ?? a.hamlet ?? town; county = a.county ?? county; display = j.display_name ?? display; osm = j.osm_id ?? osm; }
    else if (!ph?.ok) return fail('upstream', 'Geocoder unavailable', 502);
  }
  let maintainer = 'unknown', source = 'geocoder';
  if (fact) { road = fact.name; maintainer = fact.maintainer; town = fact.town ?? town; source = 'kytc'; if (!display) display = [[house, road].filter(Boolean).join(' '), town].filter(Boolean).join(', '); }
  else if (STATE_ROUTE.test(road) || STATE_ROUTE.test(display)) maintainer = 'state';
  else if (/^Murray$/i.test(town) && /Calloway/i.test(county)) maintainer = 'city_murray';
  else if (/Calloway/i.test(county) && road) maintainer = 'county';
  const result = { road, display: display || [road, town].filter(Boolean).join(', '), maintainer, county, town, osm, source, road_slug: fact?.slug ?? null, ref: fact?.ref ?? null };
  await hub(sb).from('geocode_cache').insert({ key, result }).then(() => {}, () => {});
  return json(result);
}

async function forward(sb: ReturnType<typeof service>, q: string) {
  const norm = q.toLowerCase().replace(/\s+/g, ' ').trim();
  if (norm.length < 3) return json({ places: [] });
  const key = `fwd:${norm}`;
  const { data: cached } = await hub(sb).from('geocode_cache').select('result').eq('key', key).maybeSingle();
  if (cached) return json(cached.result);
  const places: Place[] = [];
  const seen = new Set<string>();
  const push = (p: Place) => { const k = `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`; if (!inCounty(p.lng, p.lat) || seen.has(k) || !p.label) return; seen.add(k); places.push(p); };
  // Photon: bbox-limited, bias to the county seat. Returns streets, places, shops, churches, schools, addresses.
  const ph = checked(await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=8&lang=en&lat=36.61&lon=-88.31&bbox=${BBOX.join(',')}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(6000) }).catch(upstreamFail), 'photon');
  if (ph?.ok) {
    const j = await ph.json();
    for (const f of j.features ?? []) {
      const p = f.properties ?? {}; const [lng, lat] = f.geometry?.coordinates ?? [];
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const label = p.name ?? [p.housenumber, p.street].filter(Boolean).join(' ');
      const detail = [p.name ? [p.housenumber, p.street].filter(Boolean).join(' ') : '', p.city ?? p.town ?? p.village ?? p.locality ?? p.district ?? '', p.osm_value && p.osm_value !== 'yes' ? String(p.osm_value).replace(/_/g, ' ') : ''].filter(Boolean).join(' · ');
      push({ label, detail, lat, lng, kind: p.osm_key === 'highway' ? 'road' : p.housenumber && !p.name ? 'address' : 'place' });
    }
  }
  if (places.length < 3) {
    const r = checked(await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(q)}&limit=8&countrycodes=us&bounded=1&viewbox=${BBOX[0]},${BBOX[3]},${BBOX[2]},${BBOX[1]}&addressdetails=1`, { headers: { 'User-Agent': UA, 'Accept-Language': 'en' }, signal: AbortSignal.timeout(6000) }).catch(upstreamFail), 'nominatim');
    if (r?.ok) {
      for (const it of (await r.json()) ?? []) {
        const lat = Number(it.lat), lng = Number(it.lon); const a = it.address ?? {};
        const label = it.name || [a.house_number, a.road].filter(Boolean).join(' ') || String(it.display_name ?? '').split(',')[0];
        push({ label, detail: [it.name ? [a.house_number, a.road].filter(Boolean).join(' ') : '', a.town ?? a.city ?? a.village ?? a.hamlet ?? '', it.type && it.type !== 'yes' ? String(it.type).replace(/_/g, ' ') : ''].filter(Boolean).join(' · '), lat, lng, kind: it.category === 'highway' ? 'road' : a.house_number && !it.name ? 'address' : 'place' });
      }
    } else if (!ph?.ok) return fail('upstream', 'Geocoder unavailable', 502);
  }
  const result = { places: places.slice(0, 6) };
  await hub(sb).from('geocode_cache').insert({ key, result }).then(() => {}, () => {});
  return json(result);
}
