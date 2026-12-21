import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { ArrowRight, BookOpen, CalendarDays, Construction, FileText, Landmark, MapPinned, Users } from 'lucide-react';
import { Meta } from '../../components/Meta';
import { Hero, Section, Stat, Ext, ShareButton } from '../../components/ui';
import previewCity from '../../../data/city/murray.json';
import { backendReady, supabase } from '../../lib/supabase';
import { CityLaw } from './cityLaw';
import { CityVotes, cityMinutes } from './cityVotes';
import './city.css';

type CityData = Omit<typeof previewCity, 'actions'> & { actions: { id: string; summary: string; outcome: string; source: string }[] };
const useCity = () => useOutletContext<CityData>();
const factById = (city: CityData, id: string) => city.facts.find((fact) => fact.id === id)!;
const money = (amount: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(amount);
const tabs = [
  ['/city', 'Overview'], ['/city/money', 'Money'], ['/city/decisions', 'Decisions'],
  ['/city/people', 'People'], ['/city/roads', 'Roads'], ['/city/records', 'Records'], ['/city/planning', 'Planning'],
];

function Source({ id, label }: { id: string; label?: string }) {
  const city = useCity();
  const source = city.sources.find((item) => item.id === id);
  if (!source) return null;
  return <Ext href={source.url}>{label ?? source.label}</Ext>;
}

function Context() {
  const city = useCity();
  return <p className="city-context">{import.meta.env.VITE_CITY_PREVIEW === '1' ? 'Review preview · City records are not yet public · ' : ''}City of Murray · Official records first · Sources checked {city.checkedAt}. City and county funds, officials and decisions are tracked separately.</p>;
}

export function CityLayout() {
  const { pathname } = useLocation();
  const isPreview = import.meta.env.VITE_CITY_PREVIEW === '1';
  const [city, setCity] = useState<CityData | null>(isPreview ? previewCity : null);
  const [loading, setLoading] = useState(!isPreview);
  useEffect(() => {
    if (isPreview) return;
    if (!backendReady) { setLoading(false); return; }
    let active = true;
    supabase().from('city_snapshot_public').select('payload').single().then(({ data, error }) => {
      if (!active) return;
      if (error) console.warn('City records', error.message);
      const snapshot = data?.payload as unknown as CityData | undefined;
      setCity(snapshot?.facts?.length ? snapshot : null);
      setLoading(false);
    });
    return () => { active = false; };
  }, [isPreview]);
  return <>
    <Hero pill="City of Murray" tone="mint" title={<>Your city.<br /><span className="hl-2">Your records.</span></>} compact={pathname !== '/city'}
      lede={pathname === '/city' ? 'See what City Hall is responsible for, follow its money and meetings, and check every claim against the original record.' : undefined} />
    <nav className="subnav city-tabs" aria-label="City of Murray sections">
      {tabs.map(([to, label]) => <NavLink key={to} to={to} end={to === '/city'} className={({ isActive }) => isActive ? 'active' : ''}>{label}</NavLink>)}
    </nav>
    {loading ? <div className="card" role="status">Loading City records…</div> : city ? <><Outlet context={city} /></> : <div className="card" role="status"><h2>City records awaiting release</h2><p>The City dataset is being checked. Return after it is published, or browse the <Link to="/brief">latest local reporting</Link>.</p></div>}
  </>;
}

const cards = [
  { to: '/city/money', title: 'Follow city money', description: 'The FY2027 budget for every city fund, five audited years, line items, grants and debt.', icon: Landmark },
  { to: '/city/decisions', title: 'Follow decisions', description: 'Every Council motion and vote in the posted minutes, 2022 to 2024, plus meeting access and ordinances.', icon: CalendarDays },
  { to: '/city/people', title: 'Know who serves', description: 'The new mayor and council, their 2026 vote totals and what each one promised.', icon: Users },
  { to: '/city/roads', title: 'Find city street help', description: 'Check who maintains the road, report a concern and follow its public ticket.', icon: Construction },
  { to: '/city/planning', title: 'See what is planned', description: 'Planning, zoning, and the boards that shape city services.', icon: MapPinned },
];

export function CityOverview() {
  const city = useCity();
  return <>
    <Meta title="City of Murray" description="Explore the City of Murray's finances, council, boards, planning and official records, separately from Calloway County government." />
    <Context />
    <div className="grid cols-2 city-door-grid">
      {cards.map(({ to, title, description, icon: Icon }) => <Link className="city-door card" to={to} key={to}><Icon size={24} aria-hidden="true" /><span><strong>{title}</strong><small>{description}</small></span><ArrowRight size={18} aria-hidden="true" /></Link>)}
    </div>
    <Section title="Start with the record" action={<Link className="small" to="/city/records">All city sources →</Link>} />
    <div className="grid cols-3">
      <Stat label="General Fund revenue" value={money(factById(city, 'general-revenue').value)} sub="FY2025 audited actual" />
      <Stat label="General Fund spending" value={money(factById(city, 'general-spending').value)} sub="FY2025 audited actual" />
      <Stat label="City Council" value={`${city.council.members.length} members`} sub={`${city.council.termEnds.slice(0, 4)} published roster`} />
    </div>
    <p className="city-source-line">Financial figures: <Source id="audit2025" />. Council composition: <Source id="council" />.</p>
    <div className="card city-callout"><h2>Who handles what?</h2><p>The City of Murray runs city departments and its street system. Calloway County Fiscal Court has its own budget, officials and road responsibilities. The Parks Board is a shared city and county body; Murray Independent Schools and Murray State are separate institutions.</p><div className="row"><Link className="btn small" to="/roads/report">Report a road problem</Link><Link className="btn small" to="/county">Explore County records</Link><Link className="btn small" to="/city/planning">City planning and services</Link></div></div>
  </>;
}

export function CityDecisions() {
  const city = useCity();
  const actions = city.actions ?? [];
  return <>
    <Meta title="Murray city decisions" description="City Council schedule, agendas, ordinances and records access with clear status labels." />
    <Context />
    <div className="city-title-row"><div><h2>City decisions</h2><p>Follow meetings and the documents that show what was proposed and what was actually approved.</p></div><ShareButton title="Murray city decisions" /></div>
    <div className="grid cols-2">
      <div className="card accent"><CalendarDays size={23} /><h3>City Council</h3><p>Normally meets the second Thursday of each month at 6 p.m. Central. Check the live calendar for changes and special meetings.</p><Source id="calendar" label="Check city calendar" /> · <Source id="council" label="Council page and video information" /></div>
      <div className="card accent-2"><FileText size={23} /><h3>Agendas and minutes</h3><p>Minutes are posted after the Council approves them at a later meeting. The City has posted approved Council minutes from {new Date(cityMinutes.coverage.from + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })} to {new Date(cityMinutes.coverage.to + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}. The hub has read every one; the votes are below.</p><Source id="minutes" label="Official agendas and minutes" /> · <Source id="clerk" label="Request records from City Clerk" /></div>
    </div>
    <CityVotes />
    <Section title="Meetings in the City calendar" />
    <div className="grid cols-3">{city.meetings.map((meeting) => <div className="card" key={meeting.id}><span className="eyebrow">Calendar listing · outcome unverified</span><h3>{meeting.body === 'council' ? 'City Council' : meeting.body === 'planning' ? 'Planning Commission' : 'Zoning Adjustments'}</h3><p>{new Date(meeting.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })} · {meeting.time} CT</p><Source id={meeting.source} label="Official calendar" /></div>)}</div>
    <Section title="Verified actions" />
    {actions.length ? <div className="grid cols-2">{actions.map((action) => <div className="card" key={action.id}><span className="eyebrow">{action.outcome}</span><p>{action.summary}</p><Source id={action.source} label="Original action record" /></div>)}</div> : <div className="card"><p>No City vote or action has passed the source review yet. Meeting listings alone do not establish an outcome.</p><Source id="clerk" label="Request the official record" /></div>}
    <Section title="Ordinance status matters" />
    <div className="card"><ol className="city-steps"><li>Proposed or introduced</li><li>Read and considered</li><li>Approved and signed</li><li>Published, then codified</li></ol><p className="small muted">An agenda item or draft is not an adopted law. Recent passed ordinances may appear before the online code is updated. <Source id="code" /></p></div>
    <CityLaw topics={['council', 'meetings']} title="The rules for the Council and its meetings" />
  </>;
}

export function CityPlanning() {
  const city = useCity();
  const [query, setQuery] = useState('');
  const boards = city.boards.filter((board) => `${board.name} ${board.focus}`.toLowerCase().includes(query.toLowerCase()));
  return <>
    <Meta title="Murray planning and boards" description="Find Murray planning, zoning and civic boards with links to their official pages." />
    <Context />
    <h2>Planning and boards</h2><p>Find the body responsible for an issue. Board finances and votes remain separate from City Council decisions.</p>
    <label className="city-search">Search boards<input className="input" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Try zoning, parks, housing…" /></label>
    <div className="grid cols-2">{boards.map((board) => <div className="card city-board" key={board.id}><span className="eyebrow">Board or commission</span><h3>{board.name}</h3><p>{board.focus}</p><Source id={board.source} label="Official board information" /></div>)}</div>
    {boards.length === 0 && <div className="card">No matching board. <Source id="boards" label="Browse the full city directory" />.</div>}
    <div className="card accent city-callout"><h3>Planning a project?</h3><p>Read the current zoning guidance and check the Planning Commission before relying on a summary here. A proposal or public hearing does not establish final approval.</p><Source id="zoning" label="City zoning resources" /> · <Source id="planning" label="Planning Commission" /></div>
    <CityLaw topics={['planning']} title="The rules for planning and zoning" />
  </>;
}

export function CityRoads() {
  return <>
    <Meta title="Murray city streets" description="Find the maintainer of a Murray road, report a street concern and follow the ticket." />
    <Context />
    <h2>City streets and road reports</h2>
    <p>Search the road or place a pin first. Some roads inside Murray are maintained by the state or county, so the report checks the maintainer before choosing an agency.</p>
    <div className="grid cols-2 city-door-grid">
      <Link className="city-door card" to="/roads/report"><Construction size={24} aria-hidden="true" /><span><strong>Report a road problem</strong><small>Find the maintainer, describe the issue and track what happens next.</small></span><ArrowRight size={18} aria-hidden="true" /></Link>
      <Link className="city-door card" to="/roads/list"><FileText size={24} aria-hidden="true" /><span><strong>Follow road tickets</strong><small>See public reports and updates without exposing the reporter’s contact details.</small></span><ArrowRight size={18} aria-hidden="true" /></Link>
    </div>
    <div className="card city-callout"><h3>Sending to the City</h3><p>The City street complaint form is available for road concerns. The hub will state clearly whether it has actually sent your report; creating a public ticket alone does not notify the City.</p><Ext href="https://www.murrayky.gov/assets/files/uploads/_20241028150015810_3085b8504cae4c31b3dd6ed200f9401a.pdf">City street complaint form</Ext></div>
  </>;
}

export function CityRecords() {
  const city = useCity();
  const [query, setQuery] = useState('');
  const sources = useMemo(() => city.sources.filter((source) => source.label.toLowerCase().includes(query.toLowerCase())), [query]);
  return <>
    <Meta title="Murray city source records" description="Official City of Murray budgets, audit, minutes, council, boards, zoning, calendar and public records links." />
    <Context />
    <div className="city-title-row"><div><h2>City source library</h2><p>Each link opens the original government page or document. Checked {city.checkedAt}; linked pages may change afterward.</p></div><BookOpen size={26} aria-hidden="true" /></div>
    <label className="city-search">Find a source<input className="input" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Budget, council, zoning…" /></label>
    <div className="grid cols-2">{sources.map((source) => <div className="card city-source" key={source.id}><span className="eyebrow">Official city record</span><h3>{source.label}</h3><p className="small muted">Last checked {source.checkedAt}</p><Ext href={source.url}>Open original</Ext></div>)}</div>
    {sources.length === 0 && <div className="card">No matching source. Try another search term.</div>}
    <div className="card city-callout"><h3>Record missing?</h3><p>The City Clerk keeps minutes, ordinances and orders. If the public portal is unavailable, ask for the specific meeting record. We will not fill a missing vote with a guess.</p><Source id="clerk" label="City Clerk records instructions" /></div>
    <p className="small muted">Independent and nonpartisan. Not affiliated with the City of Murray. <Link to="/records/corrections">Report a correction</Link>.</p>
  </>;
}
