// After the build: write subscribable iCalendar feeds from the same data the calendar page shows.
//   dist/calendar-meetings.ics  public meetings (Fiscal Court, special meetings, work sessions, county committees, other boards)
//   dist/calendar-all.ics       everything, including community events and office closures
// Covers the last 13 months and everything ahead. Times are written in UTC; all-day events as dates.
import fs from 'node:fs';
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const county = read('data/calendar/county.json'), added = read('data/calendar/added.json'), meetings = read('data/meetings.json').meetings;
const SITE = 'https://dmoore0157.github.io/calloway-transparency-hub';
const COURT_PLACE = 'Calloway County Courthouse Annex, 201 S. 4th St., Murray';
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });
const dayOf = (iso) => (iso.length === 10 ? iso : dayFmt.format(new Date(iso)));
const cutoff = (() => { const d = new Date(); d.setMonth(d.getMonth() - 13); return d.toISOString().slice(0, 10); })();
const agendaFor = (day, kind) => added.agendas.find((a) => a.date === day && (a.kind === kind || (a.kind === 'fiscal_court' && kind === 'special_meeting')));

const events = [];
const used = new Set();
for (const c of county.events) {
  const day = dayOf(c.start); const court = ['fiscal_court', 'work_session', 'special_meeting'].includes(c.kind);
  const mt = c.kind === 'fiscal_court' ? meetings.find((m) => m.date === day && m.kind === 'regular') : null; if (mt) used.add(mt.id);
  events.push({ id: `county-${c.uid}`, title: c.title, kind: c.kind, all_day: c.all_day, start: c.start, end: c.end, location: c.location ?? (court ? COURT_PLACE : null), description: c.description, url: mt ? `${SITE}/decisions/meetings/${mt.id}` : county.source.page, agenda: agendaFor(day, c.kind)?.url });
}
for (const m of meetings) if (!used.has(m.id)) events.push({ id: `meeting-${m.id}`, title: m.kind === 'special' ? 'Fiscal Court special meeting' : 'Fiscal Court regular meeting', kind: m.kind === 'special' ? 'special_meeting' : 'fiscal_court', all_day: true, start: m.date, end: m.date, location: COURT_PLACE, description: m.summary[0], url: `${SITE}/decisions/meetings/${m.id}`, agenda: agendaFor(m.date, m.kind === 'special' ? 'special_meeting' : 'fiscal_court')?.url });
for (const a of added.events) events.push({ id: `added-${a.id}`, title: a.title, kind: a.kind, all_day: a.all_day, start: a.start, end: a.end, location: a.location ?? (a.kind === 'special_meeting' ? COURT_PLACE : null), description: [a.description, `Listed from: ${a.source_label}`].filter(Boolean).join('\n'), url: a.source_url, agenda: a.agenda_url ?? agendaFor(dayOf(a.start), a.kind)?.url });

const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const fold = (l) => (l.length <= 74 ? l : l.match(/.{1,74}/g).join('\r\n '));
const utc = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const next = (d) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10).replace(/-/g, ''); };
const stamp = utc(new Date().toISOString());
function ics(list, name) {
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Calloway County Transparency Hub//Calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(name)}`, 'X-WR-TIMEZONE:America/Chicago', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H'];
  for (const e of list) {
    const desc = [e.description, e.agenda ? `Agenda: ${e.agenda}` : null, `More: ${e.url}`].filter(Boolean).join('\n');
    out.push('BEGIN:VEVENT', `UID:${e.id.replace(/[^A-Za-z0-9._#:-]/g, '-')}@calloway-hub`, `DTSTAMP:${stamp}`,
      ...(e.all_day ? [`DTSTART;VALUE=DATE:${e.start.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${next(e.end ?? e.start)}`] : [`DTSTART:${utc(e.start)}`, `DTEND:${utc(e.end ?? new Date(new Date(e.start).getTime() + 3600_000).toISOString())}`]),
      `SUMMARY:${esc(e.title)}`, ...(e.location ? [`LOCATION:${esc(e.location)}`] : []), `DESCRIPTION:${esc(desc)}`, `URL:${e.url}`, 'END:VEVENT');
  }
  out.push('END:VCALENDAR');
  return out.map(fold).join('\r\n') + '\r\n';
}
const recent = events.filter((e) => (e.all_day ? e.end ?? e.start : dayOf(e.start)) >= cutoff);
const meetingKinds = new Set(['fiscal_court', 'special_meeting', 'work_session', 'committee', 'public_meeting']);
fs.writeFileSync('dist/calendar-meetings.ics', ics(recent.filter((e) => meetingKinds.has(e.kind)), 'Calloway County public meetings (Transparency Hub)'));
fs.writeFileSync('dist/calendar-all.ics', ics(recent, 'Calloway County calendar (Transparency Hub)'));
console.log(`calendar feeds: ${recent.filter((e) => meetingKinds.has(e.kind)).length} meetings, ${recent.length} events in all`);
