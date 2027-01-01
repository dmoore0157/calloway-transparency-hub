import { Link, useParams } from 'react-router-dom';
import { ArrowRight, Quote, Users } from 'lucide-react';
import { Meta } from '../../components/Meta';
import { Section, Stat, Ext, ShareButton, Crumb } from '../../components/ui';
import { CityLaw } from './cityLaw';
import { BriefSignup } from '../../components/BriefSignup';
import { CityMemberVotes } from './cityVotes';
import council from '../../../data/city/council_2027.json';

type SourceId = keyof typeof council.sources;
type Statement = { topic: string; quote: string | null; reported?: string; source: string; kind: string; page?: number; question?: string };
type Person = { id: string; name: string; ballot_name: string; role: string; incumbent: boolean; votes: number; rank: number; occupation: string | null; responded: string[]; statements: Statement[]; e911: { stance: string; quote: string | null } | null; background?: string; unopposed?: boolean };

const people = [council.mayor, ...council.council] as Person[];
const personById = Object.fromEntries(people.map((p) => [p.id, p]));
const n = (v: number) => v.toLocaleString('en-US');
const day = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
const termStarted = () => new Date().toISOString().slice(0, 10) >= council.term.starts;
const sourceOf = (id: string) => council.sources[id as SourceId];

function SourceLink({ id, page }: { id: string; page?: number }) {
  const s = sourceOf(id);
  if (!s) return null;
  return <Ext href={page ? `${s.url}#page=${page}` : s.url}>{s.label}{page ? `, page ${page}` : ''}</Ext>;
}

function StatementCard({ s }: { s: Statement }) {
  const src = sourceOf(s.source);
  return <div className="card city-statement" id={s.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')}>
    <span className="eyebrow">{s.kind === 'claim' ? 'Claim about the record' : 'Campaign statement'} · {s.topic}</span>
    {s.quote ? <blockquote><Quote size={16} aria-hidden="true" /> {s.quote}</blockquote> : <p>{s.reported} <span className="small muted">(as reported, not a direct quote)</span></p>}
    {s.question && <p className="small muted">Asked: {s.question}</p>}
    <p className="small">{src?.said_on ? `${day(src.said_on)} · ` : ''}<SourceLink id={s.source} page={s.page} /></p>
    <p className="city-check small"><strong>Record check:</strong> {s.kind === 'claim' ? 'Not rated yet. The posted City Council minutes stop in April 2024, so they cannot confirm or contradict a statement about 2024 to 2026. Votes on the minutes that are posted are listed below.' : (termStarted() ? 'Not started. The term began January 1, 2027. The hub tests promises against approved City Council minutes from the new term once the City posts them.' : 'Not started. The hub tests promises against approved City Council minutes after the term begins.')}</p>
  </div>;
}

export function CityPeople() {
  const started = termStarted();
  const answered = council.council.filter((p) => p.responded.length).length;
  return <>
    <Meta title="Murray mayor and council, 2027–2028" description="Murray's mayor and 12 City Council members for the term starting January 1, 2027: 2026 vote totals, what each one said during the campaign, and where they stand on 911." />
    <p className="city-context">City of Murray · Statements are quoted as published · Compiled {day(council.compiled)}. City and county officials are tracked separately.</p>
    <div className="city-title-row"><div><h2>Mayor and council, {council.term.starts.slice(0, 4)}–{council.term.council_ends.slice(0, 4)}</h2><p>{started ? 'Serving since' : 'Taking office'} {day(council.term.starts)}. {council.term.note} Each profile shows what the person said during the 2026 campaign, word for word, with a link to where they said it.</p></div><ShareButton title="Murray mayor and council" /></div>
    <div className="grid cols-3">
      <Stat label="Mayor" value={council.mayor.name} sub={`Ran unopposed · ${n(council.mayor.votes)} votes`} />
      <Stat label="Council seats" value="12" sub={`${council.election.council.length} candidates · ${council.council.filter((p) => !p.incumbent).length} newcomers won`} />
      <Stat label="Campaign statements" value={people.reduce((t, p) => t + p.statements.length, 0)} sub={`${answered} of 12 winners answered a candidate survey`} />
    </div>

    <Link to="/city/people/hudspeth" className="card city-mayor city-person-link">
      <span className="eyebrow">Mayor · {started ? 'term' : 'takes office'} {day(council.term.starts)} to {day(council.term.mayor_ends)}</span>
      <h3>{council.mayor.name}</h3><p className="small muted">{council.mayor.background}</p>
      <span className="small">Read the statements <ArrowRight size={14} aria-hidden="true" /></span>
    </Link>

    <Section title={`City Council · ${council.term.starts.slice(0, 4)}–${council.term.council_ends.slice(0, 4)}`} />
    <div className="grid cols-3">{(council.council as Person[]).map((p) => <Link className="card city-person city-person-link" key={p.id} to={`/city/people/${p.id}`}>
      <Users size={18} aria-hidden="true" /><strong>{p.name}</strong>
      <span className="small muted">{p.incumbent ? 'Returning member' : 'New member'} · {n(p.votes)} votes ({ordinal(p.rank)})</span>
      <span className="small">{p.statements.length ? `${p.statements.length} campaign statement${p.statements.length === 1 ? '' : 's'}` : 'Answered neither candidate survey'}</span>
    </Link>)}</div>

    <Section title="Where they stand: a 911 review" />
    <div className="card">
      <p>The City of Murray and Calloway County each run a 911 dispatch center. The Chamber of Commerce asked every council candidate: “{council.issue_911.question}”</p>
      <div className="table-wrap"><table className="data stack city-stance">
        <thead><tr><th scope="col">Member</th><th scope="col">Stated position</th><th scope="col">In their words</th></tr></thead>
        <tbody>{(council.council as Person[]).map((p) => <tr key={p.id}><th scope="row" className="stack-head"><Link to={`/city/people/${p.id}`}>{p.name}</Link></th><td data-label="Position">{p.e911?.stance ?? 'No survey response'}</td><td className="small" data-label="In their words">{p.e911?.quote ? `“${p.e911.quote}”` : '—'}</td></tr>)}</tbody>
      </table></div>
      <p className="small muted">Positions are the candidates' own survey answers, summarized in the middle column and quoted in full in the right one. <SourceLink id="chamber" /></p>
    </div>

    <Section title="2026 City Council results" />
    <div className="card">
      <div className="table-wrap"><table className="data">
        <thead><tr><th scope="col">Candidate</th><th scope="col" className="num">Votes</th><th scope="col">Result</th></tr></thead>
        <tbody>{council.election.council.map((c) => <tr key={c.name}><td>{c.name}{c.incumbent ? ' *' : ''}</td><td className="num">{n(c.votes)}</td><td>{c.won ? 'Elected' : 'Not elected'}</td></tr>)}</tbody>
      </table></div>
      <p className="small muted">* Incumbent. Voters could choose up to 12. Mayor: {council.election.mayor[0].name}, {n(council.election.mayor[0].votes)} votes, unopposed. Election day {day(council.election.date)}. Unofficial results as reported by <SourceLink id="wkms" />.</p>
    </div>

    <Section title="Leaving office December 31, 2026" />
    <div className="grid cols-3">{council.leaving.map((l) => <div className="card city-person" key={l.name}><strong>{l.name}</strong><span className="small muted">{l.role}</span><span className="small">{l.note}</span></div>)}</div>
    <p className="city-source-line">Candidate list: <SourceLink id="ledger_filings" />.</p>

    <div className="card accent city-callout"><h3>How promises get checked</h3><p>{council.record_check.note}</p><p className="small">Spot an error or a missing statement? <Link to="/records/corrections">Send a correction</Link>.</p></div>
    <BriefSignup title="Follow the new council every week" compact />
    <CityLaw topics={['people']} title="The rules for who serves" />
  </>;
}

function ordinal(k: number) { const s = ['th', 'st', 'nd', 'rd'], v = k % 100; return k + (s[(v - 20) % 10] || s[v] || s[0]); }

export function CityPerson() {
  const { id = '' } = useParams();
  const p = personById[id];
  if (!p) return <div className="card"><h2>Not found</h2><p>No Murray official with that address. <Link to="/city/people">See the mayor and council</Link>.</p></div>;
  const started = termStarted();
  const title = p.role === 'mayor' ? 'Mayor of Murray' : 'Murray City Council member';
  const responded = p.responded.map((r) => r === 'chamber' ? 'the Chamber of Commerce survey' : 'the Murray State News questionnaire');
  return <>
    <Meta title={`${p.name}, ${title}`} description={`What ${p.name} said during the 2026 campaign, quoted from the source, plus 2026 vote totals and where ${p.name} stands on a 911 review.`} />
    <Crumb items={[{ to: '/city', label: 'City of Murray' }, { to: '/city/people', label: 'Mayor and council' }, { label: p.name }]} />
    <div className="city-title-row"><div><span className="eyebrow">{title} · {started ? 'term began' : 'takes office'} {day(council.term.starts)}</span><h2>{p.name}</h2>
      <p>{p.role === 'mayor' ? p.background : `${p.incumbent ? 'Returning member' : 'New member'}${p.occupation ? ` · ${p.occupation}` : ''}. ${p.incumbent ? 'Re-elected' : 'Elected'} with ${n(p.votes)} votes, ${ordinal(p.rank)} of ${council.election.council.length} candidates.`}</p></div><ShareButton title={`${p.name}, ${title}`} /></div>
    <div className="grid cols-3">
      <Stat label="2026 votes" value={n(p.votes)} sub={p.role === 'mayor' ? 'Unopposed' : `${ordinal(p.rank)} of ${council.election.council.length} for 12 seats`} />
      <Stat label="Term" value={`${council.term.starts.slice(0, 4)}–${(p.role === 'mayor' ? council.term.mayor_ends : council.term.council_ends).slice(0, 4)}`} sub={p.role === 'mayor' ? 'Four-year term' : 'Two-year term'} />
      <Stat label="Campaign statements" value={p.statements.length} sub={p.statements.length ? 'Each linked to its source' : 'None found'} />
    </div>

    <Section title="What they said during the campaign" />
    {p.statements.length ? <div className="grid cols-2">{p.statements.map((s, i) => <StatementCard s={s} key={i} />)}</div>
      : <div className="card"><p>{p.name} did not submit answers to the Chamber of Commerce candidate survey or the Murray State News questionnaire, and the hub found no other published campaign statement. If you know of one, <Link to="/records/corrections">send it in</Link> with a link and the hub will add it.</p></div>}
    {responded.length > 0 && <p className="city-source-line">Answered {responded.join(' and ')}.</p>}

    {p.role !== 'mayor' && <><Section title="911 review" />
      <div className="card"><p className="small muted">Asked: {council.issue_911.question}</p><p><strong>{p.e911?.stance ?? 'No survey response'}</strong></p>{p.e911?.quote && <blockquote>“{p.e911.quote}”</blockquote>}<p className="small"><Link to="/city/people">Compare all 12 members</Link></p></div></>}

    <Section title="Voting record" />
    <CityMemberVotes id={p.id} name={p.name} />
    <BriefSignup title="Follow the council every week" compact />
  </>;
}
