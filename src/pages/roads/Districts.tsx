import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { Empty, SourceNote } from '../../components/ui';
import { people } from '../../lib/data';
import { magistrateFor } from '../../lib/roadDistrict';
import { DistrictLookup } from './DistrictLookup';

export default function Districts() {
  const { data, loading } = useAsync(() => api.districtStats(), [], []);
  return (<>
    <p className="lede">Road requests by magistrate district, with how long fixes take based on resident reports. Framed carefully: these are resident-reported outcomes, not county work orders.</p>
    <h2 className="sr-only">Requests by district</h2>
    {loading ? <p className="muted">Loading…</p> : data.length === 0 ? <Empty>No district data yet.</Empty> : (
      <div className="grid cols-4">{data.map((d) => { const mag = magistrateFor(people, d.district_id); return (
        <div key={d.district_id} className="card"><div className="eyebrow">{d.name}</div><h3 style={{ fontSize: 16 }}>{mag ? <Link to={`/leaders/${mag.id}`}>{mag.full_name}</Link> : '—'}</h3>
          <div className="row between small"><span>Open requests</span><strong>{d.open_tickets}</strong></div><div className="row between small"><span>Fixed</span><strong>{d.fixed_tickets}</strong></div><div className="row between small"><span>Median days to fix</span><strong>{d.median_days_to_fix != null ? Math.round(d.median_days_to_fix) : '—'}</strong></div>
          <p className="tiny muted" style={{ margin: '8px 0 0' }}><Link to={`/roads/list`}>See requests ›</Link></p></div>); })}</div>
    )}
    <p className="small muted" style={{ marginTop: 10 }}>The district is assigned from the problem pin when the verified boundary resolves. If it does not, the reporter's fallback choice is retained; otherwise the district is unknown.</p>
    <DistrictLookup />
    <SourceNote>Hub ticket records. Fix dates come from resident confirmations or county updates, whichever arrives first.</SourceNote>
  </>);
}
