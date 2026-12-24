import { trackTool } from '../../lib/track';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, ChevronLeft, ChevronRight, FileText, MapPin, Copy, Check, ExternalLink, Gavel, List, CalendarDays } from 'lucide-react';
import { calendarEvents, calendarMeta, KINDS, GROUPS, dayOf, lastDayOf, todayCentral, timeLabel, longDate, onDay, isLong, downloadIcs, googleLink, mapsLink, type CalEvent, type CalGroup } from '../../lib/calendar';
import { meetingsMeta } from '../../lib/data';
import { SourceNote, Ext, Empty, Section } from '../../components/ui';

const COURT = (e: CalEvent) => e.kind === 'fiscal_court' || e.kind === 'special_meeting';
const monthKey = (day: string) => day.slice(0, 7);
const monthLabel = (key: string) => new Date(key + '-15T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const shiftMonth = (key: string, n: number) => { const d = new Date(key + '-15T12:00:00'); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 7); };
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function CalendarPage() {
  const today = todayCentral();
  const [groups, setGroups] = useState<Set<CalGroup>>(new Set(['court', 'county', 'public', 'community', 'closure']));
  const [view, setView] = useState<'list' | 'month'>('list');
  const [month, setMonth] = useState(monthKey(today));
  const [picked, setPicked] = useState<string | null>(null);
  const [showPast, setShowPast] = useState(false);

  const shown = useMemo(() => calendarEvents.filter((e) => groups.has(KINDS[e.kind].group)), [groups]);
  const nextCourt = calendarEvents.find((e) => COURT(e) && lastDayOf(e) >= today);
  const comingUp = calendarEvents.filter((e) => !COURT(e) && e.kind !== 'closure' && ['court', 'county'].includes(KINDS[e.kind].group) && dayOf(e.start) >= today).slice(0, 4);
  const toggle = (g: CalGroup) => setGroups((s) => { const n = new Set(s); if (n.has(g)) { if (n.size > 1) n.delete(g); } else n.add(g); return n; });

  return (
    <>
      <p className="lede">Upcoming Fiscal Court meetings and other public meetings in Calloway County, with agendas when they are posted, plus community events. Past Fiscal Court meetings link to the minutes and every vote. {meetingsMeta.regular_schedule}.</p>

      {nextCourt && <NextMeeting e={nextCourt} today={today} />}

      {comingUp.length > 0 && <>
        <Section title="Also coming up at the county" />
        <ul className="list-reset cal-mini">{comingUp.map((e) => <li key={e.id}><DateChip day={dayOf(e.start)} /><div style={{ minWidth: 0 }}><strong>{e.title}</strong><div className="small muted">{timeLabel(e)}{e.location ? ` · ${e.location}` : ''}</div></div></li>)}</ul>
      </>}

      <h2 className="sr-only">Meeting and event calendar</h2>
      <div className="cal-controls" role="group" aria-label="Show events">
        <div className="row" style={{ gap: 6 }}>{GROUPS.map((g) => <button key={g.id} type="button" className={`chip ${groups.has(g.id) ? 'active' : ''}`} aria-pressed={groups.has(g.id)} onClick={() => toggle(g.id)}><span className="cal-dot" style={{ background: g.color }} />{g.label}</button>)}</div>
        <div className="seg" role="group" aria-label="View">
          <button type="button" className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} onClick={() => setView('list')}><List size={15} /> List</button>
          <button type="button" className={view === 'month' ? 'on' : ''} aria-pressed={view === 'month'} onClick={() => setView('month')}><CalendarDays size={15} /> Month</button>
        </div>
      </div>

      {view === 'list'
        ? <ListView events={shown} today={today} showPast={showPast} onShowPast={() => setShowPast(true)} />
        : <MonthView events={shown} month={month} today={today} picked={picked} onPick={setPicked} onMonth={(m) => { setMonth(m); setPicked(null); }} />}

      <Subscribe />

      <SourceNote>
        Fiscal Court sessions, work sessions, committee meetings and office closures come from the county's own calendar, <Ext href={calendarMeta.county.page}>callowaycountyky.gov/fiscal-court-calendar</Ext>, checked every few hours (last read {new Date(calendarMeta.countyFetched).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} Central). Special meetings, agendas, other public meetings and community events are added by the hub from public notices, <Ext href="https://themurraysentinel.org/calendar/">The Murray Sentinel's calendar</Ext>, the <Ext href="https://business.mymurray.com/calendar">Murray-Calloway County Chamber</Ext> and the <Ext href="https://www.tourmurray.com/events">Murray CVB</Ext>; each event links to its source. Listing a community event is not an endorsement. Times are Central.
      </SourceNote>
    </>
  );
}

function DateChip({ day }: { day: string }) {
  const d = new Date(day + 'T12:00:00');
  return <span className="cal-date" aria-hidden="true"><span>{d.toLocaleDateString('en-US', { month: 'short' })}</span><strong>{d.getDate()}</strong></span>;
}

function NextMeeting({ e, today }: { e: CalEvent; today: string }) {
  const day = dayOf(e.start); const days = Math.round((new Date(day + 'T12:00:00').getTime() - new Date(today + 'T12:00:00').getTime()) / 864e5);
  return (
    <div className="card cal-next">
      <DateChip day={day} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="kicker"><Gavel size={14} /> Next Fiscal Court meeting · {days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`}</div>
        <h2 className="heading-compact" style={{ margin: '4px 0 2px' }}>{e.kind === 'special_meeting' ? 'Special meeting' : 'Regular session'}, {longDate(day)}</h2>
        <p style={{ margin: 0 }}>{timeLabel(e)}{e.location && <> · <a href={mapsLink(e.location)} target="_blank" rel="noopener noreferrer">{e.location}</a></>}</p>
        <div className={`notice ${e.agenda ? 'ok' : ''}`} style={{ marginTop: 10 }}>
          {e.agenda
            ? <><FileText size={15} style={{ verticalAlign: '-3px' }} /> <strong><a href={e.agenda.url} target="_blank" rel="noopener noreferrer">{e.agenda.label}</a></strong> <span className="small muted">({e.agenda.source_label})</span></>
            : <><strong>Agenda not posted yet.</strong> <span className="small">Under the county's Administrative Code the agenda goes to Fiscal Court members and the media 1 to 3 days before the meeting. The hub attaches it here once it is public.</span></>}
        </div>
        <AddButtons e={e} />
      </div>
    </div>
  );
}

function AddButtons({ e, small }: { e: CalEvent; small?: boolean }) {
  return <div className="row" style={{ gap: 6, marginTop: small ? 6 : 10 }}>
    <button type="button" className={`btn ${small ? 'small' : ''}`} onClick={() => downloadIcs([e], `${dayOf(e.start)}-${e.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}.ics`)}><CalendarPlus size={15} /> Add to calendar</button>
    <a className={`btn ${small ? 'small' : ''}`} href={googleLink(e)} onClick={()=>trackTool('calendar_export')} target="_blank" rel="noopener noreferrer">Google Calendar</a>
  </div>;
}

function EventCard({ e, today }: { e: CalEvent; today: string }) {
  const k = KINDS[e.kind]; const past = lastDayOf(e) < today;
  return (
    <li className="card cal-event" style={{ borderLeftColor: k.color }}>
      <div className="row between" style={{ alignItems: 'flex-start', gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <span className="cal-kind"><span className="cal-dot" style={{ background: k.color }} />{k.label}</span>
          <h4 style={{ margin: '2px 0' }}>{e.title}</h4>
          <div className="small muted">{timeLabel(e)}{e.location && <> · <MapPin size={12} style={{ verticalAlign: '-1px' }} /> {e.location}</>}</div>
          {e.description && <p className="small" style={{ margin: '6px 0 0' }}>{e.description}</p>}
        </div>
      </div>
      <div className="cal-links small">
        {e.agenda && <a href={e.agenda.url} target="_blank" rel="noopener noreferrer"><FileText size={13} /> {e.agenda.label}</a>}
        {!e.agenda && !past && COURT(e) && <span className="muted">Agenda not posted yet</span>}
        {e.meeting_id && <Link to={`/decisions/meetings/${e.meeting_id}`}><Gavel size={13} /> Minutes &amp; votes</Link>}
        {past && COURT(e) && !e.meeting_id && <span className="muted">Minutes not posted yet</span>}
        <a href={e.source_url} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} /> {e.source_label}</a>
        {!past && <button type="button" className="linkish" onClick={() => downloadIcs([e], `${dayOf(e.start)}-event.ics`)}><CalendarPlus size={13} /> Add to calendar</button>}
      </div>
    </li>
  );
}

function ListView({ events, today, showPast, onShowPast }: { events: CalEvent[]; today: string; showPast: boolean; onShowPast: () => void }) {
  const from = showPast ? shiftMonth(monthKey(today), -3) + '-01' : today;
  const rows = events.filter((e) => lastDayOf(e) >= from);
  // a long all-day event (a festival) is listed once, on the later of its start and the first day shown
  const byDay = new Map<string, CalEvent[]>();
  for (const e of rows) { const d = dayOf(e.start) < from ? from : dayOf(e.start); byDay.set(d, [...(byDay.get(d) ?? []), e]); }
  const days = [...byDay.keys()].sort();
  if (!days.length) return <Empty>No events match these filters.</Empty>;
  let lastMonth = '';
  return (
    <div className="cal-list">
      {!showPast && <button type="button" className="btn small" onClick={onShowPast} style={{ marginBottom: 8 }}>Show the last three months</button>}
      {days.map((d) => { const m = monthKey(d); const head = m !== lastMonth; lastMonth = m; return (
        <div key={d}>
          {head && <h3 className="cal-month">{monthLabel(m)}</h3>}
          <div className={`cal-day ${d === today ? 'today' : ''}`}>
            <div className="cal-day-label"><span>{new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' })}</span><strong>{new Date(d + 'T12:00:00').getDate()}</strong>{d === today && <em>Today</em>}</div>
            <ul className="list-reset grid" style={{ gap: 8, flex: 1, minWidth: 0 }}>{byDay.get(d)!.map((e) => <EventCard key={e.id} e={e} today={today} />)}</ul>
          </div>
        </div>); })}
    </div>
  );
}

function MonthView({ events, month, today, picked, onPick, onMonth }: { events: CalEvent[]; month: string; today: string; picked: string | null; onPick: (d: string | null) => void; onMonth: (m: string) => void }) {
  const first = new Date(month + '-01T12:00:00'); const startDow = first.getDay();
  const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(startDow).fill(null), ...Array.from({ length: daysIn }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  const sel = picked ?? (monthKey(today) === month ? today : null);
  const selEvents = sel ? onDay(events, sel) : [];
  const ongoing = events.filter((e) => isLong(e) && dayOf(e.start) <= `${month}-31` && lastDayOf(e) >= `${month}-01`);
  return (
    <div>
      <div className="row between cal-monthbar">
        <button type="button" className="btn small" onClick={() => onMonth(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft size={16} /></button>
        <h3 style={{ margin: 0 }}>{monthLabel(month)}</h3>
        <button type="button" className="btn small" onClick={() => onMonth(shiftMonth(month, 1))} aria-label="Next month"><ChevronRight size={16} /></button>
      </div>
      {ongoing.length > 0 && <p className="small cal-ongoing"><strong>Running this month:</strong> {ongoing.map((e, i) => <span key={e.id}>{i > 0 && ' · '}<span className="cal-dot" style={{ background: KINDS[e.kind].color }} /> {e.title} ({timeLabel(e)})</span>)}</p>}
      <table className="cal-grid">
        <thead><tr>{DOW.map((d) => <th key={d} scope="col">{d}</th>)}</tr></thead>
        <tbody>{weeks.map((w, i) => <tr key={i}>{w.map((d, j) => {
          if (!d) return <td key={j} className="empty" />;
          const evs = onDay(events, d, false);
          return <td key={j} className={`${d === today ? 'today' : ''} ${d === sel ? 'sel' : ''}`}>
            <button type="button" onClick={() => onPick(d)} aria-label={`${longDate(d)}: ${evs.length ? evs.map((e) => e.title).join(', ') : 'no events'}`}>
              <span className="n">{Number(d.slice(8))}</span>
              <span className="cal-chips">{evs.slice(0, 3).map((e) => <span key={e.id} className="cal-chip" style={{ ['--c' as string]: KINDS[e.kind].color }}>{e.title}</span>)}{evs.length > 3 && <span className="cal-more">+{evs.length - 3}</span>}</span>
              <span className="cal-dots">{evs.slice(0, 4).map((e) => <span key={e.id} className="cal-dot" style={{ background: KINDS[e.kind].color }} />)}</span>
            </button>
          </td>; })}</tr>)}</tbody>
      </table>
      {sel && <>
        <h3 className="cal-month">{longDate(sel)}</h3>
        {selEvents.length ? <ul className="list-reset grid" style={{ gap: 8 }}>{selEvents.map((e) => <EventCard key={e.id} e={e} today={today} />)}</ul> : <Empty>Nothing on the calendar this day.</Empty>}
      </>}
    </div>
  );
}

function Subscribe() {
  const [copied, setCopied] = useState('');
  const base = typeof window !== 'undefined' ? `${window.location.host}${import.meta.env.BASE_URL}` : '';
  const feeds = [
    { file: 'calendar-meetings.ics', label: 'Public meetings', note: 'Fiscal Court sessions, special meetings, work sessions, county committees and other public boards.' },
    { file: 'calendar-all.ics', label: 'Everything', note: 'Public meetings plus community events and county office closures.' },
  ];
  const copy = async (url: string) => { try { await navigator.clipboard.writeText(url); setCopied(url); setTimeout(() => setCopied(''), 2000); } catch { /* clipboard blocked */ } };
  return (
    <>
      <Section title="Subscribe in your calendar app" />
      <div className="grid cols-2">
        {feeds.map((f) => { const https = `https://${base}${f.file}`; return (
          <div key={f.file} className="card">
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, letterSpacing: 0 }}>{f.label}</h3>
            <p className="small muted" style={{ margin: '4px 0 10px' }}>{f.note} Your calendar app checks for changes on its own.</p>
            <div className="row" style={{ gap: 6 }}>
              <a className="btn small primary" href={`webcal://${base}${f.file}`} onClick={()=>trackTool('calendar_subscribe')}><CalendarPlus size={15} /> Subscribe</a>
              <button type="button" className="btn small" onClick={() => { copy(https); trackTool('calendar_subscribe'); }}>{copied === https ? <><Check size={15} /> Copied</> : <><Copy size={15} /> Copy link</>}</button>
              <a className="btn small" href={https} download onClick={()=>trackTool('calendar_export')}>Download .ics</a>
            </div>
          </div>); })}
      </div>
      <p className="small muted" style={{ marginTop: 8 }}>On a phone, tap Subscribe. In Google Calendar on a computer, choose Other calendars, then From URL, and paste the copied link.</p>
    </>
  );
}
