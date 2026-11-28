// Refresh data/calendar/county.json from the county's public Fiscal Court calendar (the Google Calendar embedded at
// https://callowaycountyky.gov/fiscal-court-calendar/). Runs before every build in the deploy workflow, so the hub's
// calendar follows the county's within a few hours. If the feed cannot be reached, the saved copy is kept.
// Usage: node scripts/update-calendar.mjs            (fetch the live feed)
//        node scripts/update-calendar.mjs --file x.ics (parse a saved copy)
import fs from 'node:fs';

export const COUNTY_ICS = 'https://calendar.google.com/calendar/ical/4e9ff340f5aaa822ca82d9c5db510d60bdc14a15fdd6a2eb2e2eb0f798eea4d5%40group.calendar.google.com/public/basic.ics';
export const COUNTY_PAGE = 'https://callowaycountyky.gov/fiscal-court-calendar/';
const OUT = 'data/calendar/county.json';

/** Which kind of event a county calendar entry is, from its title. */
export function kindOf(title) {
  if (/^office closed/i.test(title)) return 'closure';
  if (/fiscal court session|fiscal court meeting|regular meeting/i.test(title)) return 'fiscal_court';
  if (/special (called )?meeting/i.test(title)) return 'special_meeting';
  if (/work session/i.test(title)) return 'work_session';
  if (/committee|board|commission|council/i.test(title)) return 'committee';
  return 'county_other';
}

const unescape = (s) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();
/** 20261216T150000Z -> ISO; 20261224 -> 2026-12-24 (all-day). Local times without Z are treated as Central. */
function parseDate(value, params) {
  if (/VALUE=DATE(?!-)/.test(params) || /^\d{8}$/.test(value)) return { date: `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`, allDay: true };
  const m = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
  if (m[7] === 'Z') return { date: iso + 'Z', allDay: false };
  // floating or TZID=America/Chicago: work out Central's offset for that date
  const guess = new Date(iso + 'Z');
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', timeZoneName: 'shortOffset' }).formatToParts(guess);
  const off = (parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT-6').replace('GMT', '') || '+0';
  const [h, mm = '0'] = off.split(':'); const sign = h.startsWith('-') ? '-' : '+';
  const offset = `${sign}${String(Math.abs(parseInt(h, 10))).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  return { date: new Date(iso + offset).toISOString(), allDay: false };
}

const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/** Parse an iCalendar file into plain events. Expands simple weekly/monthly repeats inside the window. */
export function parseIcs(text, { from, to }) {
  const lines = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const events = []; let cur = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT') { if (cur) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    const i = line.indexOf(':'); if (i < 0) continue;
    const [name, ...rest] = line.slice(0, i).split(';'); const params = rest.join(';'); const value = line.slice(i + 1);
    if (name === 'EXDATE') { (cur.EXDATE ??= []).push(...value.split(',').map((v) => parseDate(v, params)?.date)); continue; }
    cur[name] = { value, params };
  }
  const out = [];
  for (const e of events) {
    if (e.STATUS?.value === 'CANCELLED' || !e.DTSTART || !e.SUMMARY) continue;
    const start = parseDate(e.DTSTART.value, e.DTSTART.params); if (!start) continue;
    let end = e.DTEND ? parseDate(e.DTEND.value, e.DTEND.params) : null;
    const title = unescape(e.SUMMARY.value);
    // all-day DTEND is exclusive in iCalendar; store the last day instead
    const endValue = start.allDay ? (end ? addDays(end.date, -1) : start.date) : (end?.date ?? null);
    const base = { uid: e.UID?.value ?? `${start.date}-${title}`, title, kind: kindOf(title), all_day: start.allDay, start: start.date, end: endValue, location: e.LOCATION ? unescape(e.LOCATION.value) : null, description: e.DESCRIPTION ? unescape(e.DESCRIPTION.value).slice(0, 500) : null, updated: e['LAST-MODIFIED']?.value ?? null };
    const starts = [base.start];
    if (e.RRULE) {
      const r = Object.fromEntries(e.RRULE.value.split(';').map((p) => p.split('=')));
      const until = r.UNTIL ? parseDate(r.UNTIL, '')?.date : null; const count = r.COUNT ? Number(r.COUNT) : 500; const interval = Number(r.INTERVAL ?? 1);
      const t0 = new Date(start.allDay ? start.date + 'T12:00:00Z' : start.date);
      for (let n = 1; starts.length < count && n < 500; n++) {
        const t = new Date(t0);
        if (r.FREQ === 'WEEKLY') t.setUTCDate(t.getUTCDate() + 7 * interval * n);
        else if (r.FREQ === 'DAILY') t.setUTCDate(t.getUTCDate() + interval * n);
        else if (r.FREQ === 'MONTHLY' && r.BYDAY && /^-?\d[A-Z]{2}$/.test(r.BYDAY)) {
          const nth = parseInt(r.BYDAY, 10); const dow = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].indexOf(r.BYDAY.slice(-2));
          t.setUTCDate(1); t.setUTCMonth(t0.getUTCMonth() + interval * n);
          if (nth > 0) { while (t.getUTCDay() !== dow) t.setUTCDate(t.getUTCDate() + 1); t.setUTCDate(t.getUTCDate() + 7 * (nth - 1)); }
          else { t.setUTCMonth(t.getUTCMonth() + 1, 0); while (t.getUTCDay() !== dow) t.setUTCDate(t.getUTCDate() - 1); }
        } else if (r.FREQ === 'MONTHLY') t.setUTCMonth(t.getUTCMonth() + interval * n);
        else break;
        const s = start.allDay ? t.toISOString().slice(0, 10) : t.toISOString();
        if ((until && s > until) || s > to) break;
        starts.push(s);
      }
    }
    const dur = base.end && !base.all_day ? new Date(base.end) - new Date(base.start) : null;
    const dayspan = base.all_day ? Math.round((new Date(base.end + 'T12:00:00Z') - new Date(base.start + 'T12:00:00Z')) / 864e5) : 0;
    for (const s of starts) {
      if ((e.EXDATE ?? []).includes(s)) continue;
      const day = s.slice(0, 10); if (day < from || day > to) continue;
      out.push({ ...base, uid: starts.length > 1 ? `${base.uid}#${day}` : base.uid, start: s, end: base.all_day ? addDays(s, dayspan) : dur != null ? new Date(new Date(s).getTime() + dur).toISOString() : null });
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

async function main() {
  const args = process.argv.slice(2); const fileArg = args.indexOf('--file');
  const today = new Date().toISOString().slice(0, 10);
  const window = { from: addDays(today, -400), to: addDays(today, 550) };
  let text;
  try {
    if (fileArg >= 0) text = fs.readFileSync(args[fileArg + 1], 'utf8');
    else {
      const r = await fetch(COUNTY_ICS, { headers: { 'User-Agent': 'CallowayTransparencyHub/1.0 (calendar sync)' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      text = await r.text();
    }
    if (!text.includes('BEGIN:VCALENDAR')) throw new Error('not an iCalendar file');
  } catch (e) {
    console.warn(`calendar: could not read the county feed (${e.message}); keeping the saved copy in ${OUT}`);
    return;
  }
  const events = parseIcs(text, window);
  if (!events.length) { console.warn('calendar: the county feed had no events in range; keeping the saved copy'); return; }
  const name = (text.match(/X-WR-CALNAME:(.*)/) || [, 'Fiscal Court'])[1].trim();
  fs.mkdirSync('data/calendar', { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ source: { label: `Calloway County Fiscal Court calendar ("${name}")`, page: COUNTY_PAGE, feed: COUNTY_ICS }, fetched_at: new Date().toISOString(), window, events }, null, 1));
  console.log(`calendar: ${events.length} county events (${events.filter((e) => e.start.slice(0, 10) >= today).length} upcoming) -> ${OUT}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
