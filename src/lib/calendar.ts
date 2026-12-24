// The hub calendar: the county's own Fiscal Court calendar (refreshed at every build), Fiscal Court meetings the hub
// has minutes for, and the hand-checked additions in data/calendar/added.json (special meetings, agendas, other
// public meetings, community events). Everything is shown in Central time, where the Fiscal Court meets.
import countyJson from '../../data/calendar/county.json';
import addedJson from '../../data/calendar/added.json';
import { meetings } from './data';
import { trackTool } from './track';

export type CalKind = 'fiscal_court' | 'special_meeting' | 'work_session' | 'committee' | 'county_other' | 'public_meeting' | 'community' | 'closure';
export type CalGroup = 'court' | 'county' | 'public' | 'community' | 'closure';
export type CalEvent = {
  id: string; title: string; kind: CalKind; all_day: boolean;
  start: string; end: string | null;           // ISO instant for timed events; YYYY-MM-DD (inclusive) for all-day
  location: string | null; description: string | null;
  source_label: string; source_url: string;
  agenda?: { url: string; label: string; source_label: string } | null;
  meeting_id?: string | null; minutes_url?: string | null;
  time_note?: string | null;
};

export const TZ = 'America/Chicago';
export const COURT_PLACE = 'Calloway County Courthouse Annex, 201 S. 4th St., Murray';
export const KINDS: Record<CalKind, { label: string; group: CalGroup; color: string }> = {
  fiscal_court: { label: 'Fiscal Court', group: 'court', color: '#E09A00' },
  special_meeting: { label: 'Special meeting', group: 'court', color: '#D9497F' },
  work_session: { label: 'Work session', group: 'court', color: '#E09A00' },
  committee: { label: 'County committee or board', group: 'county', color: '#13A08C' },
  county_other: { label: 'County event', group: 'county', color: '#13A08C' },
  public_meeting: { label: 'Other public meeting', group: 'public', color: '#2F6FD6' },
  community: { label: 'Community event', group: 'community', color: '#7357D9' },
  closure: { label: 'County offices closed', group: 'closure', color: '#8A99AD' },
};
export const GROUPS: { id: CalGroup; label: string; color: string }[] = [
  { id: 'court', label: 'Fiscal Court', color: '#E09A00' },
  { id: 'county', label: 'County committees & boards', color: '#13A08C' },
  { id: 'public', label: 'Other public meetings', color: '#2F6FD6' },
  { id: 'community', label: 'Community events', color: '#7357D9' },
  { id: 'closure', label: 'Office closures', color: '#8A99AD' },
];

type CountyEvent = { uid: string; title: string; kind: string; all_day: boolean; start: string; end: string | null; location: string | null; description: string | null };
type Added = { id: string; title: string; kind: string; start: string; end: string | null; all_day: boolean; location: string | null; description: string | null; source_label: string; source_url: string; agenda_url?: string | null };
type AgendaRow = { date: string; kind: string; url: string; label?: string; source_label: string };
const county = countyJson as unknown as { source: { label: string; page: string; feed: string }; fetched_at: string; events: CountyEvent[] };
const added = addedJson as unknown as { updated: string; agendas: AgendaRow[]; events: Added[] };
export const calendarMeta = { county: county.source, countyFetched: county.fetched_at, addedUpdated: added.updated };

/** The Central-time calendar date (YYYY-MM-DD) an event starts on. */
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
export const dayOf = (iso: string) => (iso.length === 10 ? iso : dayFmt.format(new Date(iso)));
export const lastDayOf = (e: CalEvent) => (e.all_day ? e.end ?? e.start : dayOf(e.start));
export const todayCentral = () => dayFmt.format(new Date());

const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
export const timeLabel = (e: CalEvent) => {
  if (e.all_day) return e.time_note ?? (e.end && e.end !== e.start ? `${shortDate(e.start)} – ${shortDate(e.end)}` : 'All day');
  const s = timeFmt.format(new Date(e.start));
  return e.end ? `${s} – ${timeFmt.format(new Date(e.end))}` : s;
};
export const shortDate = (day: string) => new Date(day + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
export const longDate = (day: string) => new Date(day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

function build(): CalEvent[] {
  const agendaFor = (day: string, kind: string) => {
    const a = added.agendas.find((x) => x.date === day && (x.kind === kind || (x.kind === 'fiscal_court' && kind === 'special_meeting')));
    return a ? { url: a.url, label: a.label ?? 'Agenda', source_label: a.source_label } : null;
  };
  const out: CalEvent[] = [];
  const usedMeetings = new Set<string>();
  for (const c of county.events) {
    const kind = (c.kind in KINDS ? c.kind : 'county_other') as CalKind;
    const day = dayOf(c.start);
    const mt = kind === 'fiscal_court' ? meetings.find((m) => m.date === day && m.kind === 'regular') : kind === 'special_meeting' ? meetings.find((m) => m.date === day && m.kind === 'special') : undefined;
    if (mt) usedMeetings.add(mt.id);
    const isCourt = kind === 'fiscal_court' || kind === 'work_session' || kind === 'special_meeting';
    out.push({ id: `county:${c.uid}`, title: c.title, kind, all_day: c.all_day, start: c.start, end: c.end, location: c.location ?? (isCourt ? COURT_PLACE : null), description: c.description, source_label: 'County Fiscal Court calendar', source_url: county.source.page, agenda: agendaFor(day, kind), meeting_id: mt?.id ?? null, minutes_url: mt?.minutes_url ?? null });
  }
  // meetings the hub has minutes for that are not on the county calendar (older meetings, most special meetings)
  for (const m of meetings) {
    if (usedMeetings.has(m.id)) continue;
    const kind: CalKind = m.kind === 'special' ? 'special_meeting' : 'fiscal_court';
    out.push({ id: `meeting:${m.id}`, title: m.kind === 'special' ? 'Fiscal Court special meeting' : 'Fiscal Court regular meeting', kind, all_day: true, start: m.date, end: m.date, location: COURT_PLACE, description: m.summary[0] ?? null, source_label: 'Fiscal Court minutes', source_url: m.minutes_url, agenda: agendaFor(m.date, kind), meeting_id: m.id, minutes_url: m.minutes_url, time_note: 'Time in the minutes' });
  }
  for (const a of added.events) {
    const kind = (a.kind in KINDS ? a.kind : 'community') as CalKind;
    const day = dayOf(a.start);
    const mt = kind === 'special_meeting' ? meetings.find((m) => m.date === day && m.kind === 'special') : undefined;
    if (mt && out.some((e) => e.meeting_id === mt.id && e.id.startsWith('meeting:'))) { const i = out.findIndex((e) => e.meeting_id === mt.id); out.splice(i, 1); }
    out.push({ id: `added:${a.id}`, title: a.title, kind, all_day: a.all_day, start: a.start, end: a.end, location: a.location ?? (kind === 'special_meeting' ? COURT_PLACE : null), description: a.description, source_label: a.source_label, source_url: a.source_url, agenda: a.agenda_url ? { url: a.agenda_url, label: 'Agenda', source_label: a.source_label } : agendaFor(day, kind), meeting_id: mt?.id ?? null, minutes_url: mt?.minutes_url ?? null });
  }
  return out.sort((x, y) => dayOf(x.start).localeCompare(dayOf(y.start)) || (x.all_day === y.all_day ? x.start.localeCompare(y.start) : x.all_day ? -1 : 1));
}

export const calendarEvents = build();

const RANK: Record<CalGroup, number> = { court: 0, county: 1, public: 2, community: 3, closure: 4 };
/** Multi-day events longer than four days (a festival running all month) are shown once, not on every day. */
export const isLong = (e: CalEvent) => e.all_day && !!e.end && (new Date(e.end + 'T12:00:00').getTime() - new Date(e.start + 'T12:00:00').getTime()) / 864e5 >= 4;
/** Events touching a given day, Fiscal Court first. Pass long=false to leave out long-running events. */
export const onDay = (events: CalEvent[], day: string, long = true) => events
  .filter((e) => dayOf(e.start) <= day && lastDayOf(e) >= day && (long || !isLong(e)))
  .sort((a, b) => RANK[KINDS[a.kind].group] - RANK[KINDS[b.kind].group] || a.start.localeCompare(b.start));

/* ---------------------------------------------------------------- add to calendar */

const icsDate = (e: CalEvent, which: 'start' | 'end') => {
  if (e.all_day) { const d = which === 'start' ? e.start : nextDay(e.end ?? e.start); return `;VALUE=DATE:${d.replace(/-/g, '')}`; }
  const iso = which === 'start' ? e.start : e.end ?? new Date(new Date(e.start).getTime() + 3600_000).toISOString();
  return ':' + new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
};
const nextDay = (d: string) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const fold = (line: string) => line.length <= 74 ? line : line.match(/.{1,74}/g)!.join('\r\n ');

export function toIcs(events: CalEvent[], name = 'Calloway County Transparency Hub'): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Calloway County Transparency Hub//Calendar//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${icsText(name)}`, `X-WR-TIMEZONE:${TZ}`];
  for (const e of events) {
    const desc = [e.description, e.agenda ? `Agenda: ${e.agenda.url}` : null, `Source: ${e.source_url}`].filter(Boolean).join('\n');
    lines.push('BEGIN:VEVENT', `UID:${e.id.replace(/[^A-Za-z0-9._#:-]/g, '-')}@calloway-hub`, `DTSTAMP:${stamp}`, `DTSTART${icsDate(e, 'start')}`, `DTEND${icsDate(e, 'end')}`, `SUMMARY:${icsText(e.title)}`, ...(e.location ? [`LOCATION:${icsText(e.location)}`] : []), `DESCRIPTION:${icsText(desc)}`, `URL:${e.source_url}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function downloadIcs(events: CalEvent[], filename: string) {
  const blob = new Blob([toIcs(events)], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); trackTool('calendar_export'); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function googleLink(e: CalEvent): string {
  const dates = `${icsDate(e, 'start').replace(/^[:;]VALUE=DATE:|^:/, '')}/${icsDate(e, 'end').replace(/^[:;]VALUE=DATE:|^:/, '')}`;
  const p = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates, details: [e.description, e.agenda ? `Agenda: ${e.agenda.url}` : null, `Source: ${e.source_url}`].filter(Boolean).join('\n'), ctz: TZ });
  if (e.location) p.set('location', e.location);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

export const mapsLink = (place: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
