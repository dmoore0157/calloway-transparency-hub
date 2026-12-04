// Offline tests for the road finder (src/lib/roads.ts over data/roads.json): spelling tolerance, ranking, geometry
// helpers, and that the build script and the client normalize names the same way. No network needed.
//   node scripts/test-roads.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';

const outfile = path.join(os.tmpdir(), `roads-core-${process.pid}.mjs`);
await build({ entryPoints: ['src/lib/roads.ts'], bundle: true, format: 'esm', platform: 'node', outfile, logLevel: 'warning' });
const { normalizeRoadName, searchRoads, loadRoads, nearestOnRoad, roadMidpoint, roadBounds, distanceM } = await import(outfile);

let pass = 0, failn = 0;
const t = (name, cond, extra = '') => { if (cond) pass++; else { failn++; console.log(`FAIL ${name} ${extra}`); } };

// The build script and the client must agree on what a name normalizes to; compare the source text of both copies.
{
  const pick = (src) => { const a = /const ABBR[^\n]*\n/.exec(src)?.[0] ?? ''; const f = /export function normalizeRoadName[\s\S]*?\n}\n/.exec(src)?.[0] ?? ''; return (a + f).replace(/: Record<string, string>/, '').replace(/\(s: string\): string/, '(s)').replace(/\s+/g, ' ').trim(); };
  const a = pick(fs.readFileSync('scripts/build-roads.mjs', 'utf8')), b = pick(fs.readFileSync('src/lib/roads.ts', 'utf8'));
  t('normalizer identical in script and client', a.length > 200 && a === b);
}

// Spelling and abbreviation tolerance
for (const [a, b] of [['Doores Tr', 'Doores Trail'], ['Byars Rd', 'Byars Road'], ['N 12th St', 'North 12th Street'], ['Hwy 121', 'KY 121'], ['State Route 94 West', 'KY 94 West'], ['U.S. 641', 'US 641'], ['US Highway 641', 'US 641'], ['Kentucky 121', 'KY-121'], ['Coles Cmpgrd Rd', 'Coles Campground Road'], ['Briggs & Stratton Road', 'Briggs and Stratton Rd']])
  t(`normalize "${a}" = "${b}"`, normalizeRoadName(a) === normalizeRoadName(b), `${normalizeRoadName(a)} vs ${normalizeRoadName(b)}`);

// Search: each query should put the intended road first (or in the top three where noted).
const { file } = await loadRoads();
t('road list is not small', file.roads.length > 800, String(file.roads.length));
t('every road has geometry', file.roads.every((r) => r.geom.length > 0 && r.geom.every((l) => l.length > 1)));
t('ids unique', new Set(file.roads.map((r) => r.id)).size === file.roads.length);
const first = async (q) => (await searchRoads(q))[0]?.name;
const top = async (q, n = 3) => (await searchRoads(q)).slice(0, n).map((r) => r.name);
const cases = [['Doores Trail', 'Doores Trail'], ['dores trail', 'Doores Trail'], ['doores tr', 'Doores Trail'], ['DOORES', 'Doores Trail'], ['coles camp', 'Coles Campground Road'], ['glendale', 'Glendale Road'], ['airport rd', 'Airport Road']];
for (const [q, want] of cases) t(`"${q}" -> ${want}`, (await first(q)) === want, `got ${await first(q)}`);
t('"121" finds KY 121 first', (await first('121')) === 'KY 121', `got ${await first('121')}`);
t('"hwy 121" finds KY 121 first', (await first('hwy 121')) === 'KY 121', `got ${await first('hwy 121')}`);
t('"641" finds US 641 in top 3', (await top('641')).includes('US 641'), (await top('641')).join(' | '));
t('"us 641" finds US 641 first', (await first('us 641')) === 'US 641', `got ${await first('us 641')}`);
t('"12th st" finds a 12th Street in top 3', (await top('12th st')).some((n) => /12th Street/.test(n)), (await top('12th st')).join(' | '));
t('"kirksey" finds Kirksey roads in top 3', (await top('kirksey')).filter((n) => /Kirksey/.test(n)).length >= 2, (await top('kirksey')).join(' | '));
t('one letter gives nothing', (await searchRoads('d')).length === 0);
t('nonsense gives nothing', (await searchRoads('zzqxv lane')).length === 0, (await top('zzqxv lane')).join(' | '));
t('at most 6 results', (await searchRoads('road')).length <= 6);

// Geometry helpers
{
  const r = file.roads.find((x) => x.name === 'Doores Trail') ?? file.roads[0];
  const [[w, s], [e, n]] = roadBounds(r);
  t('bounds contain every point', r.geom.every((l) => l.every(([x, y]) => x >= w && x <= e && y >= s && y <= n)));
  const v = r.geom[0][1] ?? r.geom[0][0];
  t('nearest point on a vertex is the vertex', nearestOnRoad(r, v).distance < 0.01);
  const off = [v[0] + 0.001, v[1]]; const near = nearestOnRoad(r, off);
  t('nearest point from 90 m away is about 90 m or closer', near.distance > 1 && near.distance <= distanceM(off, v) + 0.01, String(near.distance));
  const mid = roadMidpoint(r);
  t('midpoint lies on the road', nearestOnRoad(r, mid).distance < 0.5, String(nearestOnRoad(r, mid).distance));
  t('midpoint inside bounds', mid[0] >= w && mid[0] <= e && mid[1] >= s && mid[1] <= n);
}

fs.rmSync(outfile, { force: true });
console.log(`${pass} passed, ${failn} failed`);
process.exit(failn ? 1 : 0);
