// Print SQL that copies meetings (and their motions, votes and attendance) from data/*.json into Supabase hub.*.
// Inserts only; rows that already exist are left alone. Run the output in the Supabase SQL editor or via MCP.
// Usage: node scripts/minutes-sql.mjs <meeting-id> [<meeting-id> ...]
import fs from 'node:fs';
const ids = process.argv.slice(2);
if (!ids.length) { console.error('usage: node scripts/minutes-sql.mjs <meeting-id> ...'); process.exit(1); }
const { meetings } = JSON.parse(fs.readFileSync('data/meetings.json', 'utf8'));
const { motions } = JSON.parse(fs.readFileSync('data/motions.json', 'utf8'));
const { members } = JSON.parse(fs.readFileSync('data/members.json', 'utf8'));
const q = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const arr = (a) => (a == null ? 'null' : `array[${a.map(q).join(',')}]::text[]`);
const out = ['begin;'];
for (const id of ids) {
  const m = meetings.find((x) => x.id === id);
  if (!m) { console.error('no such meeting in data/meetings.json:', id); process.exit(1); }
  const kindLabel = m.kind === 'special' ? 'special meeting ' : '';
  out.push(`insert into hub.documents (id, kind, title, url, document_date) values (${q(m.source_doc_id)}, 'minutes', ${q(`Fiscal Court ${kindLabel}minutes, ${m.date_label}`)}, ${q(m.minutes_url)}, ${q(m.date)}) on conflict (id) do nothing;`);
  out.push(`insert into hub.meetings (id, meeting_date, kind, source_doc_id, summary, vote_notes, verification, extraction) values (${q(m.id)}, ${q(m.date)}, ${q(m.kind)}, ${q(m.source_doc_id)}, ${arr(m.summary)}, ${arr(m.vote_notes)}, 'verified', ${q(m.extraction)}) on conflict (id) do nothing;`);
  const roster = members.filter((p) => (!p.term_start || p.term_start <= m.date) && (!p.term_end || p.term_end >= m.date)).map((p) => p.id);
  out.push(`insert into hub.attendance (meeting_id, member_id, present) values ${roster.map((p) => `(${q(m.id)}, ${q(p)}, ${!m.absent.includes(p)})`).join(', ')} on conflict do nothing;`);
  for (const x of motions.filter((y) => y.meeting_id === id).sort((a, b) => a.seq - b.seq)) {
    out.push(`insert into hub.motions (id, meeting_id, sequence, text, category, mover_id, seconder_id, outcome, vote_method, result_label, note, dollar_amount, is_routine, source_doc_id, verification, fragment, text_note, extraction) values (${q(x.id)}, ${q(id)}, ${x.seq}, ${q(x.text)}, ${arr(x.category)}, ${q(x.mover)}, ${q(x.seconder)}, ${q(x.outcome)}, ${q(x.vote_method)}, ${q(x.result_label)}, ${q(x.note)}, ${x.dollar_amount ?? 'null'}, ${x.is_routine}, ${q(x.source_doc_id)}, 'verified', ${x.fragment}, ${q(x.text_note)}, ${q(x.extraction)}) on conflict (id) do nothing;`);
    out.push(`insert into hub.votes (motion_id, member_id, value) values ${Object.entries(x.votes).map(([mem, val]) => `(${q(x.id)}, ${q(mem)}, ${q(val)})`).join(', ')} on conflict do nothing;`);
  }
}
out.push('commit;');
console.log(out.join('\n'));
