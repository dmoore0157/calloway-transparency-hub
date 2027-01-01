// Fiscal Court and county office turnover on January 4, 2027.
// Run once, on or after that date (Central time):  node scripts/turnover-2027.mjs
// It edits data/members.json and data/officials.json, then prints the SQL that
// updates the Supabase mirror (hub.members). Use --force only to test it early
// on a throwaway copy; never publish an early run.
import fs from 'node:fs';

const DAY = '2027-01-04';
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
if (today < DAY && !process.argv.includes('--force')) {
  console.error(`Not yet: it is ${today} in Calloway County. The new terms start ${DAY}.`);
  process.exit(1);
}

const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const write = (p, d) => fs.writeFileSync(p, JSON.stringify(d, null, 1) + '\n');
const mem = read('data/members.json');
const off = read('data/officials.json');
const byId = Object.fromEntries(mem.members.map((m) => [m.id, m]));

if (!byId.houston?.incoming && !byId.rister?.next_role) {
  console.error('Already applied: Houston and Beane are no longer marked incoming and Rister has no pending role.');
  process.exit(1);
}

// Members
Object.assign(byId.imes, {
  title: 'Judge-Executive (2018 to 2027)', active: false, served_from: 2018,
  status_note: 'Judge/Executive from 2018 to January 3, 2027 (appointed, then elected in November 2018 and re-elected in 2022). Lost the May 2026 Republican primary.',
});
Object.assign(byId.cherry, {
  title: 'Magistrate, District 3 (2015 to 2027)', active: false, served_from: 2015,
  status_note: 'Magistrate, District 3, from January 2015 to January 3, 2027. Lost the May 2026 Republican primary to Cole Houston.',
});
const r = byId.rister;
delete r.next_role;
Object.assign(r, {
  title: 'Judge-Executive', role: 'judge_executive', district: null,
  prior_title: 'Magistrate, District 4', role_since: DAY, served_from: 2019,
  status_note: 'Judge/Executive since January 4, 2027. Magistrate, District 4, from January 2019 to January 3, 2027. Won the May 2026 Republican primary over Judge/Executive Kenny Imes and the general election on November 3, 2026.',
});
delete byId.houston.incoming;
Object.assign(byId.houston, {
  title: 'Magistrate, District 3',
  status_note: 'Magistrate, District 3, since January 4, 2027. Won the May 2026 Republican primary over incumbent Don Cherry and was unopposed in November 2026.',
});
delete byId.beane.incoming;
Object.assign(byId.beane, {
  title: 'Magistrate, District 4',
  status_note: 'Magistrate, District 4, since January 4, 2027. Won the open District 4 seat on November 3, 2026 over Davin Tabers.',
});
mem.note = `${mem.note} On January 4, 2027, Paul Rister became Judge/Executive and Cole Houston (District 3) and Darrell Beane (District 4) joined the court; Kenny Imes and Don Cherry left office.`;

// Offices: the member-elect becomes the holder and the outgoing holder is kept as previous.
// Office phone lines stay with the office; a magistrate's personal number does not pass to the successor.
const officePhone = new Set(['judge-executive', 'jailer', 'district-judge']);
let changed = 0;
for (const o of off.offices) {
  if (!o.incoming) continue;
  if (o.incoming.takes_office !== DAY) throw new Error(`${o.id}: incoming holder starts ${o.incoming.takes_office}, not ${DAY}`);
  const prev = o.current;
  o.previous = { member_id: prev.member_id, name: prev.name, party: prev.party, since: prev.since, term_end: prev.term_end };
  o.current = {
    member_id: o.incoming.member_id, name: o.incoming.name, party: o.incoming.party,
    since: DAY.slice(0, 4), takes_office: DAY, term_end: o.incoming.term_end,
    ...(officePhone.has(o.id) && prev.phone ? { phone: prev.phone } : {}),
    ...(prev.address ? { address: prev.address } : {}),
    ...(prev.url ? { url: prev.url } : {}),
  };
  o.incoming = null;
  changed++;
}
off.updated = DAY;

write('data/members.json', mem);
write('data/officials.json', off);
console.log(`Updated 5 members and ${changed} offices.`);
console.log(`\nSupabase mirror (project ccvfdtgjwwjfrzcvocom), run once:\n
begin;
update hub.members set active = false where id in ('imes', 'cherry');
update hub.members set role = 'judge_executive', district_id = null where id = 'rister';
commit;
select id, role, district_id, term_start, term_end, active from hub.members order by id;`);
