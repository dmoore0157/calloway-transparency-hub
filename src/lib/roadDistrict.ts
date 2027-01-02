// The public map is a hint. Like PostGIS ST_Contains, a polygon edge is not an interior.
type Point = readonly number[];
type Feature = { properties: { district: number }; geometry: { coordinates: number[][][] } };
function ringLocation([x, y]: Point, ring: Point[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j], [bx, by] = ring[i];
    const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
    if (length && Math.abs(dx * (y - ay) - dy * (x - ax)) <= 1e-10 * length &&
        x >= Math.min(ax,bx)-1e-10 && x <= Math.max(ax,bx)+1e-10 &&
        y >= Math.min(ay,by)-1e-10 && y <= Math.max(ay,by)+1e-10) return 'edge';
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside ? 'inside' : 'outside';
}
export function districtForFeatures(p: Point, features: Feature[]): number | null {
  if (!p.every(Number.isFinite)) return null;
  const hits: number[] = [];
  for (const f of features) {
    const [outer, ...holes] = f.geometry.coordinates;
    if (!outer) continue;
    const location = ringLocation(p, outer);
    if (location === 'edge') return null;
    if (location !== 'inside') continue;
    const holeLocations = holes.map(ring => ringLocation(p, ring));
    if (holeLocations.includes('edge')) return null;
    if (!holeLocations.includes('inside')) hits.push(f.properties.district);
  }
  return hits.length === 1 ? hits[0] : null;
}
type RosterMember = { role: string; district: number | null; term_start?: string | null; term_end?: string | null; incoming?: boolean; active?: boolean; next_role?: { from_date: string } };
export function centralDate(now = new Date()): string {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (type: string) => p.find(x => x.type === type)?.value;
  return [get('year'), get('month'), get('day')].join('-');
}
export function magistrateFor<T extends RosterMember>(people: T[], district: number | null, date = centralDate()): T | undefined {
  const matches = people.filter(m => m.role === 'magistrate' && m.district === district &&
    m.active !== false && (!m.incoming || !!m.term_start) && (!m.term_start || m.term_start <= date) &&
    (!m.term_end || m.term_end >= date) && (!m.next_role || m.next_role.from_date > date));
  return matches.length === 1 ? matches[0] : undefined;
}
