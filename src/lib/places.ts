import { backendReady, callFn } from './supabase';

/** A place or address from the geocoder: a point to put the pin on, with a label for the "describe the spot" box. */
export type Place = { label: string; detail: string; lat: number; lng: number; kind: 'road' | 'address' | 'place' };

// Calloway County with a small margin: west, south, east, north. Same box as the geocode function.
const BBOX = [-88.56, 36.44, -87.96, 36.81] as const;
const inCounty = (lng: number, lat: number) => lng >= BBOX[0] && lng <= BBOX[2] && lat >= BBOX[1] && lat <= BBOX[3];

/**
 * Places and addresses matching what someone typed ("Hazel post office", "1204 Doores Trl"), county only, at most six.
 * Photon (komoot's OpenStreetMap geocoder) is asked from the browser: it allows cross-origin calls and answers
 * residential addresses, while it refuses the addresses the hub's edge functions call out from. The geocode function
 * is the fallback (its reverse mode is what the report form uses for the road under a pin). Errors give an empty list;
 * the road finder treats places as a bonus, never a requirement.
 */
export async function searchPlaces(q: string): Promise<Place[]> {
  const query = q.trim();
  if (query.length < 3) return [];
  const direct = await photon(query).catch(() => null);
  if (direct) return direct;
  if (!backendReady) return [];
  try { const r = await callFn<{ places: Place[] }>('geocode', { q: query }); return (r.places ?? []).filter((p) => inCounty(p.lng, p.lat)).slice(0, 6); }
  catch { return []; }
}

async function photon(q: string): Promise<Place[]> {
  const u = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=8&lang=en&lat=36.61&lon=-88.31&bbox=${BBOX.join(',')}`;
  const r = await fetch(u, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`photon ${r.status}`);
  const j = await r.json();
  const out: Place[] = []; const seen = new Set<string>();
  for (const f of j.features ?? []) {
    const p = f.properties ?? {}; const [lng, lat] = f.geometry?.coordinates ?? [];
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !inCounty(lng, lat)) continue;
    const label: string = p.name ?? [p.housenumber, p.street].filter(Boolean).join(' ');
    const k = `${lat.toFixed(4)},${lng.toFixed(4)}`; if (!label || seen.has(k)) continue; seen.add(k);
    const detail = [p.name ? [p.housenumber, p.street].filter(Boolean).join(' ') : '', p.city ?? p.town ?? p.village ?? p.locality ?? p.district ?? '', p.osm_value && p.osm_value !== 'yes' ? String(p.osm_value).replace(/_/g, ' ') : ''].filter(Boolean).join(' · ');
    out.push({ label, detail, lat, lng, kind: p.osm_key === 'highway' ? 'road' : p.housenumber && !p.name ? 'address' : 'place' });
  }
  return out.slice(0, 6);
}
