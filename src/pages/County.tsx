import { Link } from 'react-router-dom';
import { Landmark, CalendarDays, Users, Construction, FolderOpen } from 'lucide-react';
import { Meta } from '../components/Meta';

const areas = [
  { to: '/money', title: 'Money', detail: 'Budgets, spending, revenue, grants and debt', icon: Landmark },
  { to: '/decisions', title: 'Decisions', detail: 'Fiscal Court meetings, motions and votes', icon: CalendarDays },
  { to: '/leaders', title: 'People', detail: 'County officials, elections and commitments', icon: Users },
  { to: '/roads', title: 'Roads', detail: 'Find a road, report an issue and follow tickets', icon: Construction },
  { to: '/records', title: 'Records', detail: 'Audits, original documents and data', icon: FolderOpen },
];

export default function County() {
  return <>
    <Meta title="Calloway County government" description="Find Calloway County Fiscal Court money, meetings, leaders, roads and original records." />
    <div className="brief-head"><div><span className="kicker">Calloway County government</span><h1>Explore the county</h1><p>Start with a topic. Each claim leads to the record behind it.</p></div></div>
    <nav className="subnav" aria-label="County sections"><Link to="/county" aria-current="page">Overview</Link>{areas.map((area) => <Link to={area.to} key={area.to}>{area.title}</Link>)}</nav>
    <div className="grid cols-2 city-door-grid">{areas.map(({ to, title, detail, icon: Icon }) => <Link key={to} to={to} className="city-door card"><Icon size={24} aria-hidden="true" /><span><strong>{title}</strong><small>{detail}</small></span></Link>)}</div>
    <p className="small muted">Looking for city government? <Link to="/city">Explore the City of Murray</Link>.</p>
  </>;
}
