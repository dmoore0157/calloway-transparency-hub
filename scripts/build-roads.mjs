// Builds data/roads.json, the list of named roads in Calloway County that the roads pages search, and the file the
// database loads into hub.roads (see supabase/migrations/0009_roads_seed.sql). Two public sources, both from the state:
//   1. KYTC "All Roads in Kentucky" (Kentucky Transportation Cabinet, Division of Planning; CC0). Every road segment
//      with its route (KY/US/CR/CS/PR...) and GOV_LEVEL, the agency that maintains it. Updated weekly.
//   2. Kentucky 911 Road Centerlines (Kentucky Division of Geographic Information / local 911 coordinators). The
//      addressing names residents actually use, house-number ranges, and which incorporated city a street is in.
// The 911 lines are matched to the KYTC lines by position, so each road gets the name people say and the maintainer
// the state records. Run by hand when roads change (the committed file is what the site ships):
//   node scripts/build-roads.mjs [--out data/roads.json] [--save <dir>] [--from <dir>]
// --save keeps the raw downloads in <dir> (kytc.json, e911.json); --from rebuilds from them without network.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const OUT = opt('--out', 'data/roads.json');
const FROM = opt('--from', null);
const SAVE = opt('--save', null);
const UA = 'CallowayTransparencyHub/1.0 (+https://dmoore0157.github.io/calloway-transparency-hub)';

const KYTC = { url: 'https://services2.arcgis.com/CcI36Pduqd0OR4W9/arcgis/rest/services/KYTC_All_Roads/FeatureServer/0', where: "CO_NAME='Calloway' AND STATUS<>'NOT OPEN'", fields: 'RT_UNIQUE,RD_NAME,RT_PREFIX,RT_NUMBER,RT_SUFFIX,GOV_LEVEL,SURFTYPE,STATUS,DMI_LEN_MI,BEGIN_MP,EXTR_DATE', page: 2000 };
const E911 = { url: 'https://kygisserver.ky.gov/arcgis/rest/services/WGS84WM_Services/Ky_911_Road_Centerlines_WGS84WM/MapServer/0', where: "County_L='Calloway County' OR County_R='Calloway County'", fields: 'St_PreDir,St_Name,St_PosTyp,St_PosDir,FromAddr_L,ToAddr_L,FromAddr_R,ToAddr_R,IncMuni_L,IncMuni_R,UnincCom_L,UnincCom_R,RoadClass,DateUpdate', page: 1000 };

/** Pulls every feature of an ArcGIS layer as GeoJSON in WGS84, page by page. */
async function fetchLayer(l) {
  const features = [];
  for (let offset = 0; ; offset += l.page) {
    const u = new URL(l.url + '/query');
    for (const [k, v] of Object.entries({ where: l.where, outFields: l.fields, outSR: 4326, f: 'geojson', orderByFields: 'OBJECTID', resultOffset: offset, resultRecordCount: l.page, geometryPrecision: 6 })) u.searchParams.set(k, String(v));
    let j;
    for (let attempt = 1; ; attempt++) {
      try { const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(120_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); j = await r.json(); if (j.error) throw new Error(JSON.stringify(j.error)); break; }
      catch (e) { if (attempt === 3) throw new Error(`${new URL(l.url).host}: ${e.message}`); await new Promise((res) => setTimeout(res, 5000 * attempt)); }
    }
    features.push(...(j.features ?? []));
    process.stdout.write(`\r${new URL(l.url).host}: ${features.length} features`);
    if (!j.features || j.features.length < l.page) break;
  }
  console.log();
  return { type: 'FeatureCollection', features };
}
let kytc, e911;
if (FROM) { kytc = JSON.parse(fs.readFileSync(path.join(FROM, 'kytc.json'), 'utf8')); e911 = JSON.parse(fs.readFileSync(path.join(FROM, 'e911.json'), 'utf8')); }
else { kytc = await fetchLayer(KYTC); e911 = await fetchLayer(E911); if (SAVE) { fs.mkdirSync(SAVE, { recursive: true }); fs.writeFileSync(path.join(SAVE, 'kytc.json'), JSON.stringify(kytc)); fs.writeFileSync(path.join(SAVE, 'e911.json'), JSON.stringify(e911)); } }

// ---- geometry helpers (lng/lat arrays) -------------------------------------------------------------------------
/** Flattens a (Multi)LineString feature into lines of [lng, lat]. */
const linesOf = (f) => (f.geometry?.type === 'MultiLineString' ? f.geometry.coordinates : f.geometry?.type === 'LineString' ? [f.geometry.coordinates] : []).map((l) => l.map(([x, y]) => [x, y])).filter((l) => l.length > 1);
/** Douglas-Peucker in degrees; 0.00008° is about 8 m here: close enough for snapping a tap and for the 40 m server match. */
function simplify(line, tol = 0.00008) {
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
const KX = (lat) => 111320 * Math.cos((lat * Math.PI) / 180), KY_M = 110540;
const distM = (a, b) => Math.hypot((a[0] - b[0]) * KX((a[1] + b[1]) / 2), (a[1] - b[1]) * KY_M);
function metres(line) { let m = 0; for (let i = 1; i < line.length; i++) m += distM(line[i - 1], line[i]); return m; }
/** Point a fraction `t` of the way along a line, by length. */
function along(line, t) {
  const total = metres(line); let run = 0; const want = total * t;
  for (let i = 1; i < line.length; i++) { const seg = distM(line[i - 1], line[i]); if (run + seg >= want) { const u = seg ? (want - run) / seg : 0; return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * u, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * u]; } run += seg; }
  return line[line.length - 1];
}
/** Distance in metres from a point to a polyline. */
function distToLine(p, line) {
  let best = Infinity; const kx = KX(p[1]);
  for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i]; const dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * KY_M; const len2 = dx * dx + dy * dy; const t = len2 ? Math.max(0, Math.min(1, (((p[0] - a[0]) * kx) * dx + ((p[1] - a[1]) * KY_M) * dy) / len2)) : 0; const d = Math.hypot((p[0] - a[0]) * kx - t * dx, (p[1] - a[1]) * KY_M - t * dy); if (d < best) best = d; }
  return best;
}
const round = (v) => Math.round(v * 1e5) / 1e5;

// ---- naming ------------------------------------------------------------------------------------------------------
// Keep in step with normalizeRoadName in src/lib/roads.ts (scripts/test-roads.mjs checks a few pairs).
const ABBR = { rd: 'road', st: 'street', ln: 'lane', dr: 'drive', ct: 'court', cir: 'circle', trl: 'trail', tr: 'trail', ave: 'avenue', av: 'avenue', blvd: 'boulevard', pl: 'place', pkwy: 'parkway', hwy: 'highway', ter: 'terrace', terr: 'terrace', n: 'north', s: 'south', e: 'east', w: 'west', ne: 'northeast', nw: 'northwest', se: 'southeast', sw: 'southwest', mt: 'mount', cem: 'cemetery', xing: 'crossing', lp: 'loop', hts: 'heights', est: 'estates', ests: 'estates', sq: 'square', jct: 'junction', cmpgrd: 'campground' };
export function normalizeRoadName(s) {
  let t = s.toLowerCase().replace(/&/g, ' and ').replace(/\bu\.?s\.?\b/g, 'us').replace(/\./g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  t = t.replace(/\bus\s*(?:highway|hwy|route)?\s*(\d+[a-z]?)\b/g, 'us $1').replace(/\b(?:state (?:route|highway|road)|kentucky (?:route|highway)?|highway|hwy|route|rte|sr|ky)\s*(\d+[a-z]?)\b/g, 'ky $1');
  return t.split(' ').map((w) => ABBR[w] ?? w).join(' ').replace(/\s+/g, ' ').trim();
}
const SMALL = new Set(['and', 'of', 'the', 'at', 'to']);
/** "COOK LN" -> "Cook Lane", "N 12TH ST" -> "North 12th Street", "KY-121" -> "KY 121". For the KYTC names, which are shouted and clipped. */
function titleCase(s) {
  const code = /^(CR|CS|IC|PR|PS|PV|FD|ST)\s*-?\s*(\d[\dA-Z]*)$/i.exec(s.trim()); if (code) return `${code[1].toUpperCase()}-${code[2].toUpperCase()}`;
  s = s.replace(/\s+(NC|X|Y)$/i, ''); // KYTC's "non-cardinal" and spur markers are not part of the name
  return s.toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').map((w, i) => {
    if (/^(ky|us)$/.test(w)) return w.toUpperCase();
    const full = ABBR[w] ?? w;
    if (/^\d+(st|nd|rd|th)$/.test(full)) return full;
    if (SMALL.has(full) && i > 0) return full;
    return full.charAt(0).toUpperCase() + full.slice(1);
  }).join(' ');
}
const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');
const clean = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
/** "KY 121", "US 641", "KY 94X" from the KYTC route fields. */
const refOf = (p) => (p.RT_PREFIX === 'KY' || p.RT_PREFIX === 'US') && p.RT_NUMBER ? `${p.RT_PREFIX} ${Math.round(p.RT_NUMBER)}${clean(p.RT_SUFFIX).toUpperCase()}` : null;
/** "CR-1001", "CS-1265", "PR-1151": the inventory codes on county signs and 911 maps. */
const codeOf = (p) => (p.RT_PREFIX && p.RT_NUMBER && !refOf(p) ? `${p.RT_PREFIX}-${Math.round(p.RT_NUMBER)}${clean(p.RT_SUFFIX).toUpperCase()}` : null);

// Who maintains it, by KYTC GOV_LEVEL (01 state highway, 02 county, 04 city, 21 other state agency such as the
// university or a state park, 26 private, 66 federal). The hub only has a contact for Murray among the cities.
const MURRAY = [-88.314, 36.61];
function maintainerOf(p, mid, incMuni) {
  switch (p.GOV_LEVEL) {
    case '01': return 'state';
    case '02': return 'county';
    case '04': return (incMuni ?? (distM(mid, MURRAY) < 6000 ? 'Murray' : 'Hazel')) === 'Murray' ? 'city_murray' : 'unknown';
    case '26': return 'private';
    default: return 'unknown';
  }
}

// ---- KYTC segments and a grid index to match 911 lines against them ---------------------------------------------
const CELL = 0.004; // about 360 m by 450 m
const cellKey = (x, y) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
const grid = new Map();
const segs = [];
for (const f of kytc.features) {
  for (const line of linesOf(f)) {
    const s = { p: f.properties, line, len: metres(line) };
    segs.push(s);
    const cells = new Set(line.map(([x, y]) => cellKey(x, y)));
    for (const [x, y] of line) for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) cells.add(`${Math.floor(x / CELL) + dx},${Math.floor(y / CELL) + dy}`);
    for (const c of cells) { if (!grid.has(c)) grid.set(c, []); grid.get(c).push(s); }
  }
}
/** The KYTC segment under a point, if one is within `max` metres. */
function kytcAt(pt, max = 25) {
  let best = null, bd = max;
  for (const s of grid.get(cellKey(pt[0], pt[1])) ?? []) { const d = distToLine(pt, s.line); if (d < bd) { bd = d; best = s; } }
  return best;
}
console.log(`${kytc.features.length} KYTC segments, ${e911.features.length} 911 centerlines`);

// ---- 911 lines: name, address range, and the KYTC segment each one lies on -------------------------------------
const pieces = [];
const matchedSegs = new Set();
for (const f of e911.features) {
  const p = f.properties;
  let name = clean([p.St_PreDir, p.St_Name, p.St_PosTyp, p.St_PosDir].map(clean).filter(Boolean).join(' '));
  const asCode = /^(CR|CS|IC|PR|PS|PV|FD|ST|KY|US)\s*-?\s*(\d[\dA-Z]*)$/i.exec(name); // the 911 system names some roads by their inventory code
  if (asCode) name = /^(KY|US)$/i.test(asCode[1]) ? `${asCode[1].toUpperCase()} ${asCode[2].toUpperCase()}` : `${asCode[1].toUpperCase()}-${asCode[2].toUpperCase()}`;
  if (!name) continue;
  for (const line of linesOf(f)) {
    const votes = new Map();
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) { const s = kytcAt(along(line, t)); if (s) votes.set(s, (votes.get(s) ?? 0) + 1); }
    const seg = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    if (seg) matchedSegs.add(seg.p.RT_UNIQUE);
    const nums = [p.FromAddr_L, p.FromAddr_R, p.ToAddr_L, p.ToAddr_R].map((n) => Number(n) || 0);
    const from = Math.min(...[nums[0], nums[1]].filter(Boolean)), to = Math.max(nums[2], nums[3]);
    const inc = clean(p.IncMuni_L) || clean(p.IncMuni_R) || null;
    const uninc = clean(p.UnincCom_L) || clean(p.UnincCom_R) || null;
    pieces.push({ name, line, len: metres(line), seg, rng: Number.isFinite(from) && from > 0 && to > 0 ? [from, to] : null, inc, uninc, priv: /private/i.test(clean(p.RoadClass)) || /^private (road|drive|lane)\b/i.test(name) });
  }
}
const pieceByLine = new Map(pieces.map((pc) => [pc.line, pc]));
console.log(`${pieces.length} 911 pieces, ${pieces.filter((x) => x.seg).length} matched to a KYTC segment`);

// ---- grouping ------------------------------------------------------------------------------------------------------
// One road per 911 name (split where two unconnected roads share a name), plus one entry per KY/US route made of the
// KYTC centerline itself, plus KYTC roads the 911 data never named.
/** key -> { names:{display:metres}, lines:[], rngs:[], votes:{maintainer:metres}, refVotes:{ref:metres}, codes:Set, aliases:Set, towns:{}, metres } */
const groups = new Map();
function group(key) { if (!groups.has(key)) groups.set(key, { names: {}, lines: [], rngs: [], votes: {}, refVotes: {}, codes: new Set(), aliases: new Set(), inc: {}, uninc: {}, metres: 0, route: key.startsWith('r:') }); return groups.get(key); }
function vote(obj, k, m) { if (k) obj[k] = (obj[k] ?? 0) + m; }
function addPiece(key, display, pc) {
  const g = group(key); const m = pc.len;
  vote(g.names, display, m); g.lines.push(pc.line); g.rngs.push(pc.rng ?? null); g.metres += m;
  const mid = along(pc.line, 0.5);
  const s = pc.seg;
  if (s) { vote(g.votes, pc.priv ? 'private' : maintainerOf(s.p, mid, pc.inc), m); vote(g.refVotes, refOf(s.p), m); const c = codeOf(s.p); if (c) g.codes.add(c); const rn = clean(s.p.RD_NAME); if (rn) g.aliases.add(titleCase(rn)); }
  else vote(g.votes, pc.priv ? 'private' : pc.inc === 'Murray' ? 'city_murray' : 'unknown', m);
  vote(g.inc, pc.inc, m); vote(g.uninc, pc.uninc, m);
}
for (const pc of pieces) {
  const ref = pc.seg ? refOf(pc.seg.p) : null;
  // "641 South", "94 West": the number is the route; residents know it as US 641 or KY 94. Fold it into the route entry.
  if (ref && (/^\d+[a-z]?( (north|south|east|west))?$/i.test(pc.name) || normalizeRoadName(pc.name) === normalizeRoadName(ref))) { addPiece('r:' + normalizeRoadName(ref), ref, pc); group('r:' + normalizeRoadName(ref)).aliases.add(pc.name); continue; }
  addPiece('n:' + normalizeRoadName(pc.name), pc.name, pc);
}
// KY/US routes get their own entry built from the KYTC line (one road to residents even where segments carry street names).
for (const s of segs) { const ref = refOf(s.p); if (!ref) continue; const key = 'r:' + normalizeRoadName(ref); const g = group(key); vote(g.names, ref, s.len); g.lines.push(s.line); g.rngs.push(null); g.metres += s.len; vote(g.votes, 'state', s.len); vote(g.refVotes, ref, s.len); const rn = clean(s.p.RD_NAME); if (rn && !/^(KY|US)[ -]/i.test(rn)) g.aliases.add(titleCase(rn)); }
// KYTC roads with no 911 name: county, city and private roads the 911 system has not (yet) named. Keep the real ones.
for (const s of segs) {
  if (refOf(s.p) || matchedSegs.has(s.p.RT_UNIQUE)) continue;
  const rn = clean(s.p.RD_NAME); const code = codeOf(s.p);
  const display = rn ? titleCase(rn) : code; if (!display) continue;
  const key = (rn ? 'n:' : 'c:') + normalizeRoadName(display) + (rn ? '' : '|' + s.p.RT_UNIQUE);
  const g = group(key); vote(g.names, display, s.len); g.lines.push(s.line); g.rngs.push(null); g.metres += s.len; vote(g.votes, maintainerOf(s.p, along(s.line, 0.5), null), s.len); if (code) g.codes.add(code); g.kytcOnly = true;
}

/** Splits a group's lines into connected clusters: pieces whose ends come within `gap` metres belong to the same road. */
function clusters(lines, gap = 800) {
  const parent = lines.map((_, i) => i); const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const ends = lines.map((l) => [l[0], l[l.length - 1]]);
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) if (ends[i].some((a) => ends[j].some((b) => distM(a, b) < gap))) parent[find(i)] = find(j);
  const out = new Map(); lines.forEach((_, i) => { const r = find(i); if (!out.has(r)) out.set(r, []); out.get(r).push(i); });
  return [...out.values()];
}

const roads = [];
const seen = new Set();
const top = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1])[0];
for (const [key, g] of groups) {
  let name = g.route ? (top(g.names)?.[0] ?? '') : Object.entries(g.names).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0][0];
  if (!/[a-z0-9]{2}/i.test(name)) continue;
  if (g.kytcOnly && g.metres < 60) continue; // a driveway-length stub the 911 system did not bother to name
  const parts = g.route || key.startsWith('c:') ? [g.lines.map((_, i) => i)] : clusters(g.lines);
  for (const idxs of parts) {
    const lines = idxs.map((i) => simplify(g.lines[i]).map(([x, y]) => [round(x), round(y)])).filter((l) => l.length > 1);
    if (!lines.length) continue;
    const rngs = idxs.map((i) => g.rngs[i]);
    const total = Math.round(idxs.reduce((a, i) => a + metres(g.lines[i]), 0));
    if (parts.length > 1 && total < 60 && !rngs.some(Boolean)) continue; // a disconnected sliver of a longer road
    // Votes for this cluster: recomputed from its own pieces so a split road gets its own maintainer and town.
    const sub = { votes: {}, inc: {}, uninc: {}, refVotes: {}, aliases: new Set(), codes: new Set() };
    if (parts.length > 1) { for (const i of idxs) { const pc = pieceByLine.get(g.lines[i]); if (!pc) continue; const m = pc.len; vote(sub.votes, pc.seg ? (pc.priv ? 'private' : maintainerOf(pc.seg.p, along(pc.line, 0.5), pc.inc)) : pc.priv ? 'private' : pc.inc === 'Murray' ? 'city_murray' : 'unknown', m); vote(sub.inc, pc.inc, m); vote(sub.uninc, pc.uninc, m); if (pc.seg) { vote(sub.refVotes, refOf(pc.seg.p), m); const c = codeOf(pc.seg.p); if (c) sub.codes.add(c); const rn = clean(pc.seg.p.RD_NAME); if (rn) sub.aliases.add(titleCase(rn)); } } }
    else Object.assign(sub, { votes: g.votes, inc: g.inc, uninc: g.uninc, refVotes: g.refVotes, aliases: g.aliases, codes: g.codes });
    const refEntry = top(sub.refVotes);
    const ref = g.route ? name : refEntry && refEntry[1] > total / 2 ? refEntry[0] : null; // a street is "KY 121" only where most of it is
    let maintainer = top(sub.votes)?.[0] ?? 'unknown';
    if (ref) maintainer = 'state';
    const incEntry = top(sub.inc), unincEntry = top(sub.uninc);
    const town = incEntry && incEntry[1] > total / 2 ? incEntry[0] : unincEntry && unincEntry[1] > total / 2 ? unincEntry[0] : null;
    const aliases = [...new Set([...Object.keys(g.names).filter((v) => v !== name), ...sub.aliases, ...sub.codes])].filter((a) => a !== ref && normalizeRoadName(a) !== normalizeRoadName(name)).sort();
    let id = slug(name); if (seen.has(id) && town) id = `${slug(name)}-${slug(town)}`; let n = 2; while (seen.has(id)) id = `${slug(name)}-${n++}`; seen.add(id);
    const road = { id, name, maintainer, len: total, geom: lines };
    if (aliases.length) road.aliases = aliases;
    if (ref) road.ref = ref;
    if (town) road.town = town;
    if (rngs.some(Boolean)) road.rng = rngs;
    roads.push(road);
  }
}
roads.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));

const extracted = kytc.features.map((f) => f.properties.EXTR_DATE).filter(Boolean).sort().pop();
const out = {
  built: new Date().toISOString().slice(0, 10),
  source: 'Kentucky Transportation Cabinet, All Roads in Kentucky (maintainer and routes), matched to the Kentucky 911 Road Centerlines (names, address ranges, city limits)',
  license: 'KYTC All Roads: CC0 1.0 (public domain). Kentucky 911 Road Centerlines: public record of the Commonwealth of Kentucky.',
  attribution: 'Road data: Kentucky Transportation Cabinet and Kentucky 911 road centerlines (KyGeoNet)',
  kytc_extracted: extracted ? new Date(extracted).toISOString().slice(0, 10) : null,
  county: 'Calloway County, Kentucky', roads,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out));
const by = (k) => Object.entries(roads.reduce((a, r) => ((a[r[k] ?? 'none'] = (a[r[k] ?? 'none'] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ');
console.log(`${roads.length} roads -> ${OUT} (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB). maintainer: ${by('maintainer')}. town: ${by('town')}. routes: ${roads.filter((r) => r.ref === r.name).length}; with address ranges: ${roads.filter((r) => r.rng).length}; with aliases: ${roads.filter((r) => r.aliases).length}`);
