import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Section, Stat, Ext } from '../../components/ui';
import minutes from '../../../data/city/minutes.json';

export type CityVote = 'aye' | 'nay' | 'abstain' | 'absent' | 'not_listed';
export type CityMotion = {
  id: string; meeting_id: string; date: string; seq: number; item: string; context: string | null; motion: string;
  mover: string | null; seconder: string | null; method: string; outcome: string; result: string;
  stated_tally: number[] | null; votes: Record<string, CityVote>; routine: boolean; category: string[]; note: string | null; minutes_url: string;
};
export type CityMeeting = {
  id: string; date: string; date_label: string; kind: string; agenda_url: string | null; minutes_url: string | null;
  present: string[]; absent: string[]; motion_count: number; split_votes: number; portal_date: string | null; note: string | null;
};
type BoardDoc = { date: string; agenda_url: string | null; minutes_url: string | null };
type MemberInfo = { name: string; first: string | null; last: string | null; recorded_as?: string[]; name_note?: string };

export const cityMinutes = minutes as unknown as {
  compiled: string; source: { label: string; url: string; how: string }; coverage: { from: string; to: string; note: string };
  portal_notes: string[]; method: string[]; members: Record<string, MemberInfo>;
  meetings: CityMeeting[]; motions: CityMotion[]; boards: { planning: BoardDoc[]; bza: BoardDoc[] };
};

const M = cityMinutes;
const day = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
const short = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
export const memberName = (id: string | null) => (id ? M.members[id]?.name ?? id : 'Not recorded');
const lastName = (id: string) => memberName(id).split(' ').slice(-1)[0];
const isSplit = (m: CityMotion) => m.outcome === 'failed' || Object.values(m.votes).some((v) => v === 'nay');
const VOTE_WORD: Record<CityVote, string> = { aye: 'Yes', nay: 'No', abstain: 'Abstained', absent: 'Absent', not_listed: 'Not listed' };

function title(item: string, n = 170) {
  const t = item.replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const k = t.lastIndexOf(' ', n);
  return t.slice(0, k > 40 ? k : n).replace(/[,;:]$/, '') + '…';
}

function names(m: CityMotion, v: CityVote) {
  return Object.entries(m.votes).filter(([, x]) => x === v).map(([id]) => lastName(id)).sort().join(', ');
}

export function motionsFor(id: string) { return M.motions.filter((m) => id in m.votes); }

function MotionRow({ m, focus }: { m: CityMotion; focus?: string }) {
  const nays = names(m, 'nay'), absent = names(m, 'absent'), abst = names(m, 'abstain'), notListed = names(m, 'not_listed');
  return <li className="city-motion">
    <p className="city-motion-item">{title(m.item, 260)}</p>
    {m.context && <p className="small muted">{title(m.context, 220)}</p>}
    <p className="small">{m.motion} <strong>{m.result}.</strong>{focus && m.votes[focus] ? <> {memberName(focus)}: <strong>{VOTE_WORD[m.votes[focus]]}</strong>.</> : null}</p>
    {(nays || abst || absent || notListed) && <p className="small muted">{nays && <>No: {nays}. </>}{abst && <>Abstained: {abst}. </>}{absent && <>Absent: {absent}. </>}{notListed && <>Not listed in the roll call: {notListed}.</>}</p>}
    {m.note && <p className="small muted">Note: {m.note}</p>}
    <p className="small"><Ext href={m.minutes_url}>Minutes, {short(m.date)}</Ext></p>
  </li>;
}

/** City Council votes from the approved minutes the City posts online. */
export function CityVotes() {
  const [showRoutine, setShowRoutine] = useState(false);
  const [year, setYear] = useState('all');
  const withMinutes = M.meetings.filter((m) => m.minutes_url);
  const split = M.motions.filter(isSplit);
  const rollCalls = M.motions.filter((m) => m.method === 'roll_call').length;
  const years = [...new Set(M.meetings.map((m) => m.date.slice(0, 4)))].sort().reverse();
  const meetings = M.meetings.filter((m) => year === 'all' || m.date.startsWith(year));
  const byMeeting = useMemo(() => {
    const g: Record<string, CityMotion[]> = {};
    for (const m of M.motions) (g[m.meeting_id] ??= []).push(m);
    return g;
  }, []);
  const members = Object.entries(M.members).map(([id, info]) => {
    const ms = motionsFor(id);
    const count = (v: CityVote) => ms.filter((m) => m.votes[id] === v).length;
    return { id, info, yes: count('aye'), no: count('nay'), absent: count('absent'), other: count('abstain') + count('not_listed'), moved: M.motions.filter((m) => m.mover === id).length, seconded: M.motions.filter((m) => m.seconder === id).length };
  }).sort((a, b) => (b.info.last ?? '').localeCompare(a.info.last ?? '') || a.info.name.split(' ').slice(-1)[0].localeCompare(b.info.name.split(' ').slice(-1)[0]));

  return <>
    <Section title={`Council votes, ${short(M.coverage.from)} to ${short(M.coverage.to)}`} />
    <p>Every motion in the approved City Council minutes the City has posted online, with who made it, who seconded it and how each member voted. Each motion links to the minutes it came from.</p>
    <div className="grid cols-4">
      <Stat label="Meetings with minutes" value={withMinutes.length} sub={`${short(M.coverage.from)} to ${short(M.coverage.to)}`} />
      <Stat label="Motions" value={M.motions.length} sub={`${M.motions.filter((m) => !m.routine).length} not routine`} />
      <Stat label="Roll-call votes" value={rollCalls} sub="Each member's vote named" />
      <Stat label="Split or failed votes" value={split.length} sub="At least one no vote" />
    </div>
    <div className="card accent-2 city-callout"><h3>What is missing</h3><p>{M.coverage.note}</p><p className="small"><Ext href={M.source.url}>{M.source.label}</Ext>. {M.source.how}</p></div>

    <Section title="Votes where members disagreed" />
    <div className="card">
      <div className="table-wrap"><table className="data stack">
        <thead><tr><th scope="col">Date</th><th scope="col">Question</th><th scope="col">Result</th><th scope="col">Voted no</th></tr></thead>
        <tbody>{split.map((m) => <tr key={m.id}>
          <td className="stack-head">{short(m.date)}</td>
          <td data-label="Question"><span className="small">{title(m.item, 150)}</span>{m.context && <span className="small muted"> {title(m.context, 120)}</span>}<br /><span className="small muted">Moved by {lastName(m.mover ?? '')}, seconded by {m.seconder ? lastName(m.seconder) : 'not recorded'}. </span><Ext href={m.minutes_url}>Minutes</Ext></td>
          <td data-label="Result" className="nowrap">{m.result.replace(/(\d)-(\d)/g, '$1\u2011$2')}</td>
          <td data-label="Voted no">{names(m, 'nay') || '—'}</td>
        </tr>)}</tbody>
      </table></div>
      <p className="small muted">Every other motion in these minutes passed with no recorded no votes. A split vote is not good or bad on its own; read the minutes for what was discussed.</p>
    </div>

    <Section title="How each member voted" />
    <div className="card">
      <div className="table-wrap"><table className="data stack">
        <thead><tr><th scope="col">Member</th><th scope="col">In these minutes</th><th scope="col" className="num">Yes</th><th scope="col" className="num">No</th><th scope="col" className="num">Absent</th><th scope="col" className="num">Made motion</th><th scope="col" className="num">Seconded</th></tr></thead>
        <tbody>{members.map((r) => <tr key={r.id}>
          <th scope="row" className="stack-head">{PEOPLE.has(r.id) ? <Link to={`/city/people/${r.id}`}>{r.info.name}</Link> : r.info.name}</th>
          <td data-label="In these minutes" className="small">{r.info.first && r.info.last ? `${short(r.info.first)} to ${short(r.info.last)}` : '—'}</td>
          <td data-label="Yes" className="num">{r.yes}</td><td data-label="No" className="num">{r.no}</td><td data-label="Absent" className="num">{r.absent}</td>
          <td data-label="Made motion" className="num">{r.moved}</td><td data-label="Seconded" className="num">{r.seconded}</td>
        </tr>)}</tbody>
      </table></div>
      <p className="small muted">Counts include routine motions such as approving minutes and adjourning. "Yes" includes voice votes where the minutes say all members present voted aye. {M.members.ross?.name_note}</p>
    </div>

    <Section title="Meetings and motions" />
    <div className="city-filter-row">
      <label>Year <select className="input" value={year} onChange={(e) => setYear(e.target.value)}><option value="all">All years</option>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
      <label className="city-check-label"><input type="checkbox" checked={showRoutine} onChange={(e) => setShowRoutine(e.target.checked)} /> Show routine motions (minutes, adjourning, hearings, closed sessions)</label>
    </div>
    <div className="city-meetings">{meetings.map((mt) => {
      const ms = (byMeeting[mt.id] ?? []).filter((m) => showRoutine || !m.routine);
      return <details className="card city-meeting" key={mt.id} id={`meeting-${mt.id}`}>
        <summary><strong>{mt.date_label}</strong> · {mt.kind === 'special' ? 'Special meeting' : 'Regular meeting'}<span className="small muted"> · {mt.minutes_url ? `${mt.motion_count} motions${mt.split_votes ? `, ${mt.split_votes} split` : ''}` : 'agenda only'}</span></summary>
        <p className="small">{mt.minutes_url && <Ext href={mt.minutes_url}>Approved minutes</Ext>}{mt.minutes_url && mt.agenda_url && ' · '}{mt.agenda_url && <Ext href={mt.agenda_url}>Agenda</Ext>}</p>
        {mt.present.length > 0 && <p className="small muted">Present: {mt.present.map(lastName).join(', ')}.{mt.absent.length ? ` Absent: ${mt.absent.map(lastName).join(', ')}.` : ''}</p>}
        {mt.note && <p className="small muted">Note: {mt.note}</p>}
        {ms.length ? <ol className="city-motions">{ms.map((m) => <MotionRow m={m} key={m.id} />)}</ol> : mt.minutes_url ? <p className="small muted">Only routine motions at this meeting. Turn on routine motions to see them.</p> : null}
      </details>;
    })}</div>

    <Section title="How the hub reads the minutes" />
    <div className="card"><ul className="small">{[...M.method, ...M.portal_notes].map((x) => <li key={x}>{x}</li>)}</ul></div>

    <Section title="Planning Commission and Board of Zoning Adjustments records" />
    <div className="grid cols-2">
      <BoardList label="Planning Commission" docs={M.boards.planning} />
      <BoardList label="Board of Zoning Adjustments" docs={M.boards.bza} />
    </div>
    <p className="city-source-line">These boards advise or decide on zoning matters. Their minutes are linked as posted and are not broken into votes here. Source: <Ext href={M.source.url}>{M.source.label}</Ext>, checked {day(M.compiled)}.</p>
  </>;
}

function BoardList({ label, docs }: { label: string; docs: BoardDoc[] }) {
  return <details className="card city-meeting"><summary><strong>{label}</strong><span className="small muted"> · {docs.length} meetings, {docs.length ? `${short(docs[docs.length - 1].date)} to ${short(docs[0].date)}` : 'none posted'}</span></summary>
    <ul className="small">{docs.map((d) => <li key={d.date}>{short(d.date)}: {d.minutes_url ? <Ext href={d.minutes_url}>Minutes</Ext> : 'no minutes'}{d.agenda_url && <> · <Ext href={d.agenda_url}>Agenda</Ext></>}</li>)}</ul>
  </details>;
}

const PEOPLE = new Set(['hudspeth', 'avery', 'bell', 'bolin', 'higginson', 'mccuiston', 'hornbuckle', 'ross', 'rouse', 'futrell', 'cherry', 'cunha', 'claud']);

/** One member's record in the posted City Council minutes, for the person page. */
export function CityMemberVotes({ id, name }: { id: string; name: string }) {
  const info = M.members[id];
  const ms = info ? motionsFor(id) : [];
  if (!info || !ms.length) return <div className="card"><p>{name} does not appear as a council member in the City Council minutes the City has posted online ({short(M.coverage.from)} to {short(M.coverage.to)}), so the hub has no council votes for {name} yet.</p><p className="small muted">{M.coverage.note}</p></div>;
  const count = (v: CityVote) => ms.filter((m) => m.votes[id] === v).length;
  const split = ms.filter(isSplit);
  const moved = M.motions.filter((m) => m.mover === id && !m.routine).length;
  return <>
    <div className="grid cols-4">
      <Stat label="Motions in the minutes" value={ms.length} sub={`${short(info.first!)} to ${short(info.last!)}`} />
      <Stat label="Voted yes" value={count('aye')} sub="Includes voice votes" />
      <Stat label="Voted no" value={count('nay')} sub={`${count('abstain')} abstained`} />
      <Stat label="Absent" value={count('absent')} sub={`Made ${moved} non-routine motions`} />
    </div>
    {info.name_note && <p className="small muted">{info.name_note}</p>}
    <div className="card">
      <h3>Split and failed votes while {name} was on the council</h3>
      {split.length ? <ol className="city-motions">{split.map((m) => <MotionRow m={m} key={m.id} focus={id} />)}</ol> : <p>None.</p>}
    </div>
    <p className="small muted">These are votes from {short(M.coverage.from)} to {short(M.coverage.to)}, the only City Council minutes the City has posted online. <Link to="/city/decisions">See every meeting and motion</Link>.</p>
  </>;
}
