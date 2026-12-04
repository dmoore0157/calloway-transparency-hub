// Builds data/roads.json, the list of named roads in Calloway County that the "Report a road problem" page searches.
// Source: OpenStreetMap through the Overpass API (© OpenStreetMap contributors, ODbL). Run by hand when roads change:
//   node scripts/build-roads.mjs [--out data/roads.json] [--from saved-overpass.json] [--save saved-overpass.json]
// Needs network unless --from points at a saved Overpass response. The committed file is what the site ships, so a
// site build never depends on Overpass being up. See docs/ROAD_SEARCH_PLAN.md.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const OUT = opt('--out', 'data/roads.json');
const FROM = opt('--from', null);
const SAVE = opt('--save', null);
// Public Overpass instances, tried in order (some refuse connections from cloud networks). OVERPASS_URL overrides.
const OVERPASS = process.env.OVERPASS_URL ? [process.env.OVERPASS_URL] : ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const UA = 'CallowayTransparencyHub/1.0 (+https://dmoore0157.github.io/calloway-transparency-hub)';

// Every named way people drive on, plus state and US routes even where a segment has no name, plus the city limits
// (admin level 8: Murray and Hazel) to tell city streets from county roads. Ways need only tags and geometry; the
// boundary relations need `body` so their member ways come with geometry.
const QUERY = `[out:json][timeout:170];
area["name"="Calloway County"]["admin_level"="6"]["boundary"="administrative"]->.a;
(
  way(area.a)["highway"~"^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|track|service|road)$"]["name"];
  way(area.a)["highway"~"^(motorway|trunk|primary|secondary|tertiary)$"]["ref"];
)->.w;
.w out tags geom;
relation(area.a)["boundary"="administrative"]["admin_level"="8"];
out body geom;`;

async function fetchOverpass() {
  const errors = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (const url of OVERPASS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(QUERY), signal: AbortSignal.timeout(180_000) });
        const text = await r.text();
        if (!r.ok) throw new Error(`HTTP ${r.status}: ${plain(text)}`);
        let j; try { j = JSON.parse(text); } catch { throw new Error(`not JSON: ${plain(text)}`); }
        if (!Array.isArray(j.elements)) throw new Error(`no elements: ${JSON.stringify(j.remark ?? j).slice(0, 300)}`);
        console.log(`fetched from ${new URL(url).host}`); return j;
      } catch (e) {
        errors.push(`${new URL(url).host} (try ${attempt}): ${e.cause?.code ?? e.message}`);
        if (e.cause?.code === 'ECONNRESET') break; // this network cannot reach that host; do not wait on it
        if (attempt === 1) await sleep(25_000); // Overpass answers "too many requests" with an HTML page; give it a moment
      }
    }
  }
  throw new Error('Every Overpass endpoint failed:\n  ' + errors.join('\n  '));
}
/** Overpass error pages are XHTML; keep only their sentences. */
const plain = (html) => html.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/.*OSM3S Response/, '').trim().slice(0, 500);

const raw = FROM ? JSON.parse(fs.readFileSync(FROM, 'utf8')) : await fetchOverpass();
if (SAVE) fs.writeFileSync(SAVE, JSON.stringify(raw));
const ways = raw.elements.filter((e) => e.type === 'way' && e.geometry?.length > 1);
const cities = raw.elements.filter((e) => e.type === 'relation' && e.tags?.name).map((rel) => ({ name: rel.tags.name, rings: ringsOf(rel) }));
console.log(`${ways.length} ways; city boundaries: ${cities.map((c) => `${c.name} (${c.rings.length} ring${c.rings.length === 1 ? '' : 's'})`).join(', ') || 'none'}`);

// ---- geometry helpers (lng/lat arrays) -------------------------------------------------------------------------
function ringsOf(rel) {
  // Outer ways of a boundary relation, chained end to end into closed rings. Good enough for city limits.
  const outers = (rel.members ?? []).filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry).map((m) => m.geometry.map((p) => [p.lon, p.lat]));
  const rings = []; const pool = outers.slice();
  while (pool.length) {
    let ring = pool.shift();
    let grew = true;
    while (grew && !same(ring[0], ring[ring.length - 1])) {
      grew = false;
      for (let i = 0; i < pool.length; i++) {
        const w = pool[i];
        if (same(ring[ring.length - 1], w[0])) { ring = ring.concat(w.slice(1)); pool.splice(i, 1); grew = true; break; }
        if (same(ring[ring.length - 1], w[w.length - 1])) { ring = ring.concat(w.slice(0, -1).reverse()); pool.splice(i, 1); grew = true; break; }
        if (same(ring[0], w[w.length - 1])) { ring = w.slice(0, -1).concat(ring); pool.splice(i, 1); grew = true; break; }
        if (same(ring[0], w[0])) { ring = w.slice(1).reverse().concat(ring); pool.splice(i, 1); grew = true; break; }
      }
    }
    if (ring.length > 3) rings.push(ring);
  }
  return rings;
}
const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7;
function inRings(pt, rings) {
  let inside = false;
  for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** Douglas-Peucker in degrees; 0.00015° is about 15 m here. The shape is for display and snapping to the drawn line. */
function simplify(line, tol = 0.00015) {
  if (line.length <= 2) return line;
  let maxD = 0, idx = 0; const [a, b] = [line[0], line[line.length - 1]];
  for (let i = 1; i < line.length - 1; i++) { const d = segDist(line[i], a, b); if (d > maxD) { maxD = d; idx = i; } }
  if (maxD <= tol) return [a, b];
  return simplify(line.slice(0, idx + 1), tol).slice(0, -1).concat(simplify(line.slice(idx), tol));
}
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1]; if (!dx && !dy) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
const round = (v) => Math.round(v * 1e5) / 1e5;
function metres(line) { let m = 0; for (let i = 1; i < line.length; i++) { const dx = (line[i][0] - line[i - 1][0]) * 111320 * Math.cos((line[i][1] * Math.PI) / 180), dy = (line[i][1] - line[i - 1][1]) * 110540; m += Math.hypot(dx, dy); } return m; }

// ---- naming ------------------------------------------------------------------------------------------------------
// Keep in step with normalizeRoadName in src/lib/roads.ts (scripts/test-roads.mjs checks a few pairs).
const ABBR = { rd: 'road', st: 'street', ln: 'lane', dr: 'drive', ct: 'court', cir: 'circle', trl: 'trail', tr: 'trail', ave: 'avenue', av: 'avenue', blvd: 'boulevard', pl: 'place', pkwy: 'parkway', hwy: 'highway', ter: 'terrace', terr: 'terrace', n: 'north', s: 'south', e: 'east', w: 'west', ne: 'northeast', nw: 'northwest', se: 'southeast', sw: 'southwest', mt: 'mount', cem: 'cemetery', xing: 'crossing', lp: 'loop', hts: 'heights', est: 'estates', ests: 'estates', sq: 'square', jct: 'junction', cmpgrd: 'campground' };
export function normalizeRoadName(s) {
  let t = s.toLowerCase().replace(/&/g, ' and ').replace(/\bu\.?s\.?\b/g, 'us').replace(/\./g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  t = t.replace(/\bus\s*(?:highway|hwy|route)?\s*(\d+[a-z]?)\b/g, 'us $1').replace(/\b(?:state (?:route|highway|road)|kentucky (?:route|highway)?|highway|hwy|route|rte|sr|ky)\s*(\d+[a-z]?)\b/g, 'ky $1');
  return t.split(' ').map((w) => ABBR[w] ?? w).join(' ').replace(/\s+/g, ' ').trim();
}
const STATE_ROUTE = /^(US|KY|SR|State Route|State Highway|Highway|Hwy)[\s-]*\d+/i;
/** "CR-1349", "CS 1265", "IC-8101H-30": county road, city street and other inventory codes from the 911 road system. */
const CODE = /^(CR|CS|IC|PR)[\s-]*(\d[\dA-Z-]*)\s*[A-Z]?$/i;
const asCode = (s) => { const m = CODE.exec(s.trim()); return m ? `${m[1].toUpperCase()}-${m[2].toUpperCase()}` : null; };
const normRef = (ref) => { const m = /^(US|KY)[\s-]*(\d+)([A-Z]?)$/i.exec(ref.trim()); return m ? `${m[1].toUpperCase()} ${m[2]}${m[3].toUpperCase()}` : null; };
const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');
const title = (s) => s.replace(/\s+/g, ' ').trim();
const realName = (s) => /[a-z]{2}/i.test(s) && !asCode(s);

function cityAt(pt) { return cities.find((c) => inRings(pt, c.rings))?.name ?? null; }
/** One way's vote on who maintains the road, weighted later by its length. */
function maintainerOf(w, mid, codes) {
  const t = w.tags;
  const refs = (t.ref ?? '').split(';').map(normRef).filter(Boolean);
  if (refs.length || STATE_ROUTE.test(t.name ?? '') || /^(motorway|trunk|primary)/.test(t.highway)) return 'state';
  if (t.access === 'private' || t.highway === 'service' || codes.some((c) => c.startsWith('PR-'))) return 'private';
  const city = cityAt(mid);
  if (codes.some((c) => c.startsWith('CS-'))) return city === 'Murray' || !city ? 'city_murray' : 'unknown';
  if (codes.some((c) => c.startsWith('CR-'))) return 'county';
  if (t.highway === 'track') return 'unknown';
  if (city === 'Murray') return 'city_murray';
  if (city) return 'unknown'; // Hazel: a city street, but not one the hub has a contact for
  return 'county';
}

// ---- grouping: one entry per normalized name, plus one per state or US route ---------------------------------------
/** key -> { names:{display:metres}, aliases:Set, refVotes:{ref:metres}, lines:[], votes:{maintainer:metres}, towns:{} } */
const groups = new Map();
function add(key, display, w, line, extraAliases = []) {
  const mid = line[Math.floor(line.length / 2)];
  const m = metres(line);
  const g = groups.get(key) ?? { names: {}, aliases: new Set(), refVotes: {}, lines: [], votes: {}, towns: {}, metres: 0 };
  g.names[display] = (g.names[display] ?? 0) + m; g.lines.push(line); g.metres += m;
  const names = [w.tags.name, w.tags.alt_name, w.tags.old_name, w.tags.official_name, w.tags.loc_name, w.tags.name_1, w.tags.short_name].filter(Boolean).flatMap((v) => v.split(';')).map(title).filter(Boolean);
  const codes = names.map(asCode).filter(Boolean);
  for (const a of [...names, ...extraAliases]) { const c = asCode(a); if (c) g.aliases.add(c); else if (realName(a) && normalizeRoadName(a) !== normalizeRoadName(display)) g.aliases.add(a); }
  for (const r of (w.tags.ref ?? '').split(';').map(normRef).filter(Boolean)) g.refVotes[r] = (g.refVotes[r] ?? 0) + m;
  const mt = maintainerOf(w, mid, codes); g.votes[mt] = (g.votes[mt] ?? 0) + m;
  const town = cityAt(mid); if (town) g.towns[town] = (g.towns[town] ?? 0) + m;
  groups.set(key, g);
}
for (const w of ways) {
  const line = w.geometry.map((p) => [p.lon, p.lat]);
  const refs = (w.tags.ref ?? '').split(';').map(normRef).filter(Boolean);
  const names = [w.tags.name, w.tags.alt_name, w.tags.official_name, w.tags.loc_name, w.tags.name_1].filter(Boolean).flatMap((v) => v.split(';')).map(title).filter(Boolean);
  // Prefer a real name over an inventory code ("CR-1025" with alt_name "Geurin Road" is Geurin Road).
  const primary = names.find(realName) ?? names.find(asCode) ?? null;
  if (primary) {
    const display = asCode(primary) ?? primary;
    const norm = normalizeRoadName(display);
    const key = normRef(display) || /^(ky|us) \d/.test(norm) ? 'r:' + norm : 'n:' + norm; // ways named "KY 121" join the route
    add(key, display, w, line, refs);
  }
  // A route (US 641, KY 121) is one road to residents even where its segments carry street names.
  for (const r of refs) add('r:' + normalizeRoadName(r), r, w, line, names.filter((n) => realName(n) && normalizeRoadName(n) !== normalizeRoadName(r)));
}

const roads = [];
const seen = new Set();
for (const [key, g] of groups) {
  const isRoute = key.startsWith('r:');
  // Display name: the unabbreviated spelling where OSM has both ("Byars Rd" and "Byars Road"), else the longest stretch.
  const name = isRoute ? (Object.keys(g.names).map(normRef).find(Boolean) ?? Object.keys(g.names)[0]) : Object.entries(g.names).sort((a, b) => b[0].length - a[0].length || b[1] - a[1])[0][0];
  const total = g.metres;
  if (!isRoute && !realName(name) && total < 40) continue; // a code-only stub a few metres long
  if (!/[a-z0-9]{2}/i.test(name)) continue; // "( P D )"
  const lines = g.lines.map((l) => simplify(l).map(([x, y]) => [round(x), round(y)])).filter((l) => l.length > 1);
  if (!lines.length) continue;
  const refEntry = Object.entries(g.refVotes).sort((a, b) => b[1] - a[1])[0];
  const ref = isRoute ? name : refEntry && refEntry[1] > total / 2 ? refEntry[0] : null; // a street is "KY 121" only where most of it is
  let maintainer = Object.entries(g.votes).sort((a, b) => b[1] - a[1])[0][0];
  if (ref) maintainer = 'state';
  const townEntry = Object.entries(g.towns).sort((a, b) => b[1] - a[1])[0];
  const town = townEntry && townEntry[1] > total / 2 ? townEntry[0] : null;
  let id = slug(name); let n = 2; while (seen.has(id)) id = `${slug(name)}-${n++}`; seen.add(id);
  const aliases = [...new Set([...Object.keys(g.names).filter((v) => v !== name), ...g.aliases])].filter((a) => a !== ref && normalizeRoadName(a) !== normalizeRoadName(name)).sort();
  const road = { id, name, maintainer, len: Math.round(total), geom: lines };
  if (aliases.length) road.aliases = aliases;
  if (ref) road.ref = ref;
  if (town) road.town = town;
  roads.push(road);
}
roads.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));

const out = { built: new Date().toISOString().slice(0, 10), source: 'OpenStreetMap contributors, via the Overpass API', license: 'ODbL 1.0', attribution: '© OpenStreetMap contributors', county: 'Calloway County, Kentucky', roads };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out));
const by = roads.reduce((acc, r) => ((acc[r.maintainer] = (acc[r.maintainer] ?? 0) + 1), acc), {});
console.log(`${roads.length} roads (${Object.entries(by).map(([k, v]) => `${k} ${v}`).join(', ')}), ${roads.reduce((s, r) => s + r.geom.reduce((t, l) => t + l.length, 0), 0)} points, ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB -> ${OUT}`);
