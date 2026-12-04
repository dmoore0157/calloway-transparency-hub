// Road search for the "Report a road problem" page: a lazily loaded list of Calloway County roads (data/roads.json,
// built by scripts/build-roads.mjs from OpenStreetMap) indexed with MiniSearch, plus the geometry helpers the map needs.
import MiniSearch from 'minisearch';

export type Road = {
  id: string; name: string; maintainer: string; /** total length in metres */ len: number;
  /** MultiLineString as [lng, lat] arrays, simplified for display */ geom: [number, number][][];
  aliases?: string[]; /** state or US route, e.g. "KY 121" */ ref?: string; town?: string;
};
export type RoadsFile = { built: string; source: string; license: string; attribution: string; county: string; roads: Road[] };

// Keep in step with normalizeRoadName in scripts/build-roads.mjs (scripts/test-roads.mjs checks a few pairs).
const ABBR: Record<string, string> = { rd: 'road', st: 'street', ln: 'lane', dr: 'drive', ct: 'court', cir: 'circle', trl: 'trail', tr: 'trail', ave: 'avenue', av: 'avenue', blvd: 'boulevard', pl: 'place', pkwy: 'parkway', hwy: 'highway', ter: 'terrace', terr: 'terrace', n: 'north', s: 'south', e: 'east', w: 'west', ne: 'northeast', nw: 'northwest', se: 'southeast', sw: 'southwest', mt: 'mount', cem: 'cemetery', xing: 'crossing', lp: 'loop', hts: 'heights', est: 'estates', ests: 'estates', sq: 'square', jct: 'junction', cmpgrd: 'campground' };
/** "Doores Tr" and "Doores Trail", "Hwy 121", "KY-121" and "State Route 121" all normalize to the same words. */
export function normalizeRoadName(s: string): string {
  let t = s.toLowerCase().replace(/&/g, ' and ').replace(/\bu\.?s\.?\b/g, 'us').replace(/\./g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  t = t.replace(/\bus\s*(?:highway|hwy|route)?\s*(\d+[a-z]?)\b/g, 'us $1').replace(/\b(?:state (?:route|highway|road)|kentucky (?:route|highway)?|highway|hwy|route|rte|sr|ky)\s*(\d+[a-z]?)\b/g, 'ky $1');
  return t.split(' ').map((w) => ABBR[w] ?? w).join(' ').replace(/\s+/g, ' ').trim();
}

type Doc = { id: string; name: string; aliases: string; ref: string; number: string; town: string };
let loading: Promise<{ file: RoadsFile; byId: Map<string, Road>; index: MiniSearch<Doc> }> | null = null;

/** Fetches and indexes the road list once; the JSON is a separate chunk, so the report page only pays for it when the search box is used. */
export function loadRoads() {
  return (loading ??= import('../../data/roads.json').then((m) => {
    const file = (m.default ?? m) as unknown as RoadsFile;
    const byId = new Map(file.roads.map((r) => [r.id, r]));
    const index = new MiniSearch<Doc>({ fields: ['name', 'aliases', 'ref', 'number', 'town'], storeFields: [], searchOptions: { prefix: true, fuzzy: (term) => (term.length > 3 ? 0.2 : false), boost: { name: 3, ref: 3, number: 2, aliases: 1.5 }, combineWith: 'AND' } });
    index.addAll(file.roads.map((r) => ({ id: r.id, name: normalizeRoadName(r.name), aliases: (r.aliases ?? []).map(normalizeRoadName).join(' | '), ref: r.ref ? normalizeRoadName(r.ref) : '', number: r.ref ? r.ref.replace(/\D+/g, '') : '', town: r.town ?? '' })));
    return { file, byId, index };
  }));
}

/** Ranked road matches for what someone typed; exact and prefix matches on the name come first, then longer roads. */
export async function searchRoads(query: string, limit = 6): Promise<Road[]> {
  const q = normalizeRoadName(query);
  if (q.length < 2) return [];
  const { byId, index } = await loadRoads();
  const hits = index.search(q);
  const scored = hits.map((h) => {
    const r = byId.get(String(h.id))!; const name = normalizeRoadName(r.name);
    const aliases = (r.aliases ?? []).map(normalizeRoadName); const ref = r.ref ? normalizeRoadName(r.ref) : '';
    const names = [name, ...aliases, ref].filter(Boolean);
    const terms = q.split(' ');
    const tier = name === q ? 5 : ref === q || (/^\d+[a-z]?$/.test(q) && ref.replace(/^(ky|us) /, '') === q) ? 4 : aliases.includes(q) ? 3 : name.startsWith(q) ? 2 : names.some((n) => { const words = n.split(' '); return terms.every((t) => words.some((w) => w.startsWith(t))); }) ? 1 : 0;
    return { r, score: tier * 1000 + h.score + Math.log10((r.len || 0) + 1) };
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.r);
}

export async function roadById(id: string): Promise<Road | null> { const { byId } = await loadRoads(); return byId.get(id) ?? null; }

// ---- geometry (lng/lat) ---------------------------------------------------------------------------------------------
export function roadBounds(r: Road): [[number, number], [number, number]] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const line of r.geom) for (const [x, y] of line) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }
  return [[w, s], [e, n]];
}
const M_PER_DEG_LAT = 110540;
const mPerDegLng = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);
export function distanceM(a: [number, number], b: [number, number]): number { return Math.hypot((a[0] - b[0]) * mPerDegLng((a[1] + b[1]) / 2), (a[1] - b[1]) * M_PER_DEG_LAT); }

/** Closest point on the road's drawn line to `p`, with the distance in metres. */
export function nearestOnRoad(r: Road, p: [number, number]): { point: [number, number]; distance: number } {
  let best: [number, number] = p, bestD = Infinity;
  const kx = mPerDegLng(p[1]), ky = M_PER_DEG_LAT;
  for (const line of r.geom) for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky; const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, (((p[0] - a[0]) * kx) * dx + ((p[1] - a[1]) * ky) * dy) / len2)) : 0;
    const q: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const d = Math.hypot((p[0] - q[0]) * kx, (p[1] - q[1]) * ky);
    if (d < bestD) { bestD = d; best = q; }
  }
  return { point: best, distance: bestD };
}

/** The point halfway along the road's longest piece: where the pin goes when someone cannot place it themselves. */
export function roadMidpoint(r: Road): [number, number] {
  const line = r.geom.slice().sort((a, b) => lengthM(b) - lengthM(a))[0];
  const half = lengthM(line) / 2; let run = 0;
  for (let i = 1; i < line.length; i++) {
    const seg = distanceM(line[i - 1], line[i]);
    if (run + seg >= half) { const t = seg ? (half - run) / seg : 0; return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t]; }
    run += seg;
  }
  return line[line.length - 1];
}
const lengthM = (line: [number, number][]) => { let m = 0; for (let i = 1; i < line.length; i++) m += distanceM(line[i - 1], line[i]); return m; };

export const roadGeoJSON = (r: Road): GeoJSON.Feature<GeoJSON.MultiLineString> => ({ type: 'Feature', properties: { id: r.id, name: r.name }, geometry: { type: 'MultiLineString', coordinates: r.geom } });
