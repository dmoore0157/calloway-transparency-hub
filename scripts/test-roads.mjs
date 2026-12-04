// Offline tests for the road finder (src/lib/roads.ts over data/roads.json): spelling tolerance, ranking, geometry
// helpers, and that the build script and the client normalize names the same way. No network needed.
//   node scripts/test-roads.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';

const outfile = path.join(os.tmpdir(), `roads-core-${process.pid}.mjs`);
await build({ entryPoints: ['src/lib/roads.ts'], bundle: true, format: 'esm', platform: 'node', outfile, logLevel: 'warning' });
const { normalizeRoadName, searchRoads, loadRoads, nearestOnRoad, roadMidpoint, roadBounds, distanceM, parseAddress, locateAddress, searchAddresses, ticketOnRoad } = await import(outfile);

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

// The state's data: maintainer facts, routes, towns, split roads
{
  const by = (k) => file.roads.filter((r) => r.maintainer === k).length;
  t('source names the state data', /KYTC|Kentucky/.test(file.source), file.source);
  t('county, state, city and private roads all present', by('county') > 500 && by('state') > 50 && by('city_murray') > 100 && by('private') > 50, JSON.stringify({ county: by('county'), state: by('state'), city: by('city_murray'), private: by('private') }));
  t('few unknown maintainers', by('unknown') < file.roads.length * 0.05, String(by('unknown')));
  const routes = file.roads.filter((r) => /^(KY|US) \d/.test(r.name));
  t('route entries are named by their ref', routes.length > 20 && routes.every((r) => r.ref === r.name), routes.filter((r) => r.ref !== r.name).map((r) => r.name).join(' | '));
  t('a road with a route ref is a state road', file.roads.filter((r) => r.ref).every((r) => r.maintainer === 'state'));
  t('named state roads keep their name and carry the ref', file.roads.some((r) => r.name === 'Glendale Road' && /^(KY|US) \d/.test(r.ref ?? '')));
  t('KY 121 is a state road', file.roads.find((r) => r.name === 'KY 121')?.maintainer === 'state');
  const hazel = file.roads.filter((r) => r.town === 'Hazel');
  t('Hazel streets are listed with their town', hazel.length >= 5, String(hazel.length));
  t('Hazel streets are not labelled as Murray or county', hazel.filter((r) => /Street|Avenue/.test(r.name)).every((r) => r.maintainer !== 'city_murray'));
  const mains = file.roads.filter((r) => r.name === 'Main Street');
  t('same-named roads in different towns are separate entries', mains.length >= 2 && new Set(mains.map((r) => r.town)).size === mains.length, mains.map((r) => r.id + ':' + r.town).join(' | '));
  t('most roads carry address ranges', file.roads.filter((r) => r.rng?.some(Boolean)).length > file.roads.length * 0.8);
  t('every range is a pair of numbers', file.roads.every((r) => !r.rng || (r.rng.length === r.geom.length && r.rng.every((x) => x === null || (x.length === 2 && x.every(Number.isFinite))))));
}

// Addresses: "1204 doores trl" lands on Doores Trail within its number range
{
  t('parseAddress reads number and street', JSON.stringify(parseAddress('1204 doores trl')) === JSON.stringify({ number: 1204, street: 'doores trl' }));
  t('parseAddress drops what follows a comma', parseAddress('1204 Doores Trail, Murray, KY')?.street === 'Doores Trail');
  t('parseAddress ignores a bare number', parseAddress('121') === null && parseAddress('641 ') === null);
  t('parseAddress ignores a route number', parseAddress('94 east') === null);
  const r = file.roads.find((x) => x.name === 'Doores Trail');
  const ranges = (r.rng ?? []).filter(Boolean);
  const inside = ranges[0] ? Math.round((ranges[0][0] + ranges[0][1]) / 2) : 0;
  const p = inside ? locateAddress(r, inside) : null;
  t('locateAddress puts a number inside a range on the road', p && nearestOnRoad(r, p).distance < 0.5, String(p && nearestOnRoad(r, p).distance));
  t('locateAddress gives nothing far outside every range', locateAddress(r, 999999) === null);
  const hits = inside ? await searchAddresses(`${inside} doores trl`) : [];
  t('searchAddresses finds the road and a point on it', hits[0]?.road.name === 'Doores Trail' && nearestOnRoad(r, hits[0].point).distance < 0.5 && hits[0].label === `${inside} Doores Trail`, JSON.stringify(hits[0]?.label));
  t('searchAddresses ignores a non-address', (await searchAddresses('doores trail')).length === 0);
  const mid = roadMidpoint(r);
  t('ticketOnRoad by pin', ticketOnRoad(r, mid, null));
  t('ticketOnRoad by typed name', ticketOnRoad(r, [mid[0] + 0.05, mid[1]], 'doores tr'));
  t('ticketOnRoad rejects an unrelated ticket', !ticketOnRoad(r, [mid[0] + 0.05, mid[1]], 'Glendale Road'));
}

fs.rmSync(outfile, { force: true });
console.log(`${pass} passed, ${failn} failed`);
process.exit(failn ? 1 : 0);
