import assert from 'node:assert/strict';
import fs from 'node:fs';

const city = JSON.parse(fs.readFileSync('data/city/murray.json', 'utf8'));
const iso = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (value) => iso.test(value) && !Number.isNaN(Date.parse(value)) && value <= new Date().toISOString().slice(0, 10);
const approved = (review, label) => {
  assert.equal(review?.source, 'passed', `${label}: source review must pass`);
  assert.equal(review?.editorial, 'passed', `${label}: editorial review must pass`);
  assert.ok(validDate(review?.checkedAt), `${label}: valid review date required`);
};

assert.equal(city.government, 'City of Murray');
assert.ok(validDate(city.checkedAt));
approved(city.review, 'city dataset');

const sources = new Map();
for (const source of city.sources) {
  assert.ok(source.id && !sources.has(source.id), 'source IDs must be unique');
  assert.ok(source.label && source.kind === 'official');
  const url = new URL(source.url);
  assert.equal(url.protocol, 'https:');
  assert.ok(url.hostname === 'murrayky.gov' || url.hostname.endsWith('.murrayky.gov'), `${source.id}: use the original city source`);
  assert.ok(validDate(source.checkedAt), `${source.id}: checkedAt required`);
  sources.set(source.id, source);
}
const sourceExists = (id, label) => assert.ok(sources.has(id), `${label}: missing source ${id}`);
const factIds = new Set();
for (const fact of city.facts) {
  assert.ok(fact.id && !factIds.has(fact.id), 'fact IDs must be unique');
  factIds.add(fact.id);
  assert.ok(fact.label && fact.period && fact.unit === 'USD');
  assert.ok(Number.isSafeInteger(fact.value) && fact.value >= 0);
  assert.ok(['revenue', 'expenditure'].includes(fact.flow) && fact.fund === 'General Fund');
  assert.equal(fact.basis, 'audited_actual');
  assert.equal(fact.sourcePage, 55);
  sourceExists(fact.source, fact.id);
  approved(fact.review, fact.id);
}
for (const flow of ['revenue', 'expenditure']) {
  const rows = city.facts.filter((fact) => fact.flow === flow);
  assert.equal(rows.filter((fact) => fact.isTotal).length, 1, `${flow}: one total required`);
  assert.equal(rows.filter((fact) => !fact.isTotal).reduce((sum, fact) => sum + fact.value, 0), rows.find((fact) => fact.isTotal).value, `${flow}: audit lines must reconcile`);
}
for (const id of ['general-revenue', 'general-spending', 'police', 'fire', 'streets', 'planning']) assert.ok(factIds.has(id), `missing ${id}`);
assert.equal(city.council.members.length, 12);
assert.equal(new Set(city.council.members).size, 12);
assert.ok(city.council.mayor && iso.test(city.council.termEnds));
sourceExists(city.council.source, 'council');
approved(city.council.review, 'council');
for (const board of city.boards) {
  assert.ok(board.id && board.name && board.focus);
  sourceExists(board.source, board.id);
}
console.log(`City review gate: ${city.facts.length} sourced financial facts, ${city.council.members.length} council members, ${city.boards.length} boards, ${city.sources.length} official sources.`);

// Mayor and council elected November 2026: structure, vote order and sourcing.
const cc = JSON.parse(fs.readFileSync('data/city/council_2027.json', 'utf8'));
assert.ok(iso.test(cc.term.starts) && iso.test(cc.term.council_ends) && iso.test(cc.term.mayor_ends));
assert.equal(cc.council.length, 12, 'twelve council seats');
assert.equal(new Set(cc.council.map((p) => p.id)).size, 12, 'unique council ids');
const ranked = [...cc.election.council].sort((a, b) => b.votes - a.votes);
assert.deepEqual(ranked.filter((c) => c.won).map((c) => c.name).sort(), ranked.slice(0, 12).map((c) => c.name).sort(), 'winners are the top 12 vote-getters');
assert.deepEqual(cc.council.map((p) => p.ballot_name).sort(), ranked.slice(0, 12).map((c) => c.name).sort(), 'profiles match the winners');
for (const p of [cc.mayor, ...cc.council]) {
  assert.ok(/^[a-z]+$/.test(p.id) && p.name && Number.isSafeInteger(p.votes), `${p.id}: basic fields`);
  for (const st of p.statements) {
    assert.ok(cc.sources[st.source], `${p.id}: unknown source ${st.source}`);
    assert.ok(st.topic && (st.quote || st.reported), `${p.id}: statement needs words`);
    assert.ok(['promise', 'claim'].includes(st.kind), `${p.id}: statement kind`);
    if (st.source === 'chamber') assert.ok(Number.isInteger(st.page), `${p.id}: chamber page`);
  }
  if (p.e911?.quote) assert.ok(p.e911.stance, `${p.id}: 911 stance`);
}
for (const s of Object.values(cc.sources)) assert.equal(new URL(s.url).protocol, 'https:');
console.log(`City council gate: mayor + ${cc.council.length} members, ${[cc.mayor, ...cc.council].reduce((t, p) => t + p.statements.length, 0)} sourced campaign statements.`);

// City money: FY2027 budget and five audits. Every total is re-added here so a bad edit fails the build.
const cm = JSON.parse(fs.readFileSync('data/city/money.json', 'utf8'));
const sum = (xs, k) => xs.reduce((t, x) => t + (x[k] ?? 0), 0);
const near = (a, b, msg, tol = 1) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const af = cm.budget.all_funds;
assert.equal(sum(af.by_fund, 'sources'), af.funding_sources.fy2027_budget, 'funds add to funding sources');
assert.equal(sum(af.by_fund, 'spending'), af.expenditures.fy2027_budget, 'funds add to spending');
near(sum(af.spending_lines, 'fy2027_budget'), af.expenditures.fy2027_budget, 'spending lines FY2027');
near(sum(af.spending_lines, 'fy2026_budget'), af.expenditures.fy2026_budget, 'spending lines FY2026');
const gfs = Object.fromEntries(cm.budget.gf_summary.map((r) => [r.name, r]));
for (const k of ['fy2025_actual', 'fy2026_budget', 'fy2027_budget']) near(sum(cm.budget.receipts, k), gfs['Total Receipts'][k], `receipts ${k}`, 0);
for (const d of cm.budget.departments) for (const part of ['personnel', 'operating', 'capital']) if (d[part]) near(sum(d[part].lines, 'fy2027_budget'), d[part].subtotal.fy2027_budget, `${d.name} ${part}`);
for (const a of cm.audited) {
  assert.ok(cm.sources[a.source] && Number.isInteger(a.page) && Number.isInteger(a.findings_page), `audit ${a.fy}`);
  for (const col of ['original', 'final', 'actual']) {
    near(sum(a.revenue, col), a.totals.revenue[col], `FY${a.fy} revenue ${col}`, 0);
    near(sum(a.spending, col), a.totals.spending[col], `FY${a.fy} spending ${col}`, 0);
  }
}
assert.deepEqual(cm.audited.map((a) => a.fy), [2021, 2022, 2023, 2024, 2025]);
const dt = cm.debt;
assert.equal(sum(dt.governmental, 'balance'), dt.totals.governmental);
assert.equal(sum(dt.business, 'balance'), dt.totals.business);
assert.equal(sum(dt.schedule, 'gov_principal') + sum(dt.schedule, 'bus_principal'), dt.totals.governmental + dt.totals.business);
for (const s of Object.values(cm.sources)) assert.ok(new URL(s.url).hostname === 'www.murrayky.gov', 'city money sources are City documents');
for (const st of cm.budget.statements) assert.ok(st.text && Number.isInteger(st.page));
console.log(`City money gate: ${cm.budget.receipts.length} receipt lines, ${cm.budget.departments.length} departments, ${cm.audited.length} audits, ${dt.governmental.length + dt.business.length} loans, all totals reconcile.`);

// City law and explainers: every cited statute exists in data/krs.json, is in force, and the title matches.
const cityLaw = JSON.parse(fs.readFileSync('data/city/law.json', 'utf8'));
const cityGloss = JSON.parse(fs.readFileSync('data/city/glossary.json', 'utf8'));
const krsAll = new Map(JSON.parse(fs.readFileSync('data/krs.json', 'utf8')).sections.map((x) => [x.cite, x]));
const lawCites = new Set();
for (const [key, t] of Object.entries(cityLaw.topics)) {
  assert.ok(t.title && t.intro && t.sections.length, `law topic ${key}`);
  for (const sec of t.sections) {
    const k = krsAll.get(sec.cite);
    assert.ok(k, `KRS ${sec.cite} missing from data/krs.json`);
    assert.equal(k.status, 'in_force', `KRS ${sec.cite} not in force`);
    assert.equal(sec.title, k.title, `KRS ${sec.cite} title drifted`);
    assert.equal(sec.url, k.url, `KRS ${sec.cite} url drifted`);
    assert.ok(sec.why && !/—/.test(sec.why), `KRS ${sec.cite} needs a plain summary without em-dashes`);
    lawCites.add(sec.cite);
  }
}
for (const t of cityGloss.terms) {
  assert.ok(['in', 'cat', 'fund'].includes(t.badge) && t.aliases.length && t.what && t.why, `city term ${t.aliases[0]}`);
  assert.ok(!/—/.test(t.what + t.why), `city term ${t.aliases[0]} has an em-dash`);
  for (const c of t.law) assert.ok(lawCites.has(c), `city term ${t.aliases[0]} cites KRS ${c}, which is not in data/city/law.json`);
}
console.log(`City law gate: ${lawCites.size} statutes in ${Object.keys(cityLaw.topics).length} topics match data/krs.json; ${cityGloss.terms.length} city explainer notes.`);

// City Council minutes: every motion belongs to a meeting, links to City minutes, and roll calls match the stated tallies.
{
  const cm = JSON.parse(fs.readFileSync('data/city/minutes.json', 'utf8'));
  const mids = new Set(cm.meetings.map((m) => m.id));
  const ids = new Set();
  const VOTES = new Set(['aye', 'nay', 'abstain', 'absent', 'not_listed']);
  for (const m of cm.meetings) {
    for (const u of [m.minutes_url, m.agenda_url].filter(Boolean)) assert.ok(/^https:\/\/www\.murrayky\.gov\/assets\/AgendaMinutes\/[0-9A-F]+\.pdf$/.test(u), `meeting ${m.id} url ${u}`);
    if (m.minutes_url) assert.ok(m.present.length >= 7, `meeting ${m.id} needs a quorum listed`);
    for (const p of [...m.present, ...m.absent]) assert.ok(cm.members[p], `meeting ${m.id} unknown member ${p}`);
  }
  for (const m of cm.motions) {
    assert.ok(!ids.has(m.id), `duplicate motion ${m.id}`); ids.add(m.id);
    assert.ok(mids.has(m.meeting_id), `motion ${m.id} meeting`);
    assert.ok(m.item && m.motion && m.result && m.minutes_url, `motion ${m.id} fields`);
    for (const [p, v] of Object.entries(m.votes)) { assert.ok(cm.members[p], `motion ${m.id} member ${p}`); assert.ok(VOTES.has(v), `motion ${m.id} vote ${v}`); }
    if (m.mover) assert.ok(cm.members[m.mover], `motion ${m.id} mover`);
    if (m.method === 'roll_call' && m.stated_tally && !m.note) {
      const yes = Object.values(m.votes).filter((v) => v === 'aye').length, no = Object.values(m.votes).filter((v) => v === 'nay').length;
      assert.deepEqual([yes, no], m.stated_tally, `motion ${m.id} roll call ${yes}-${no} vs stated ${m.stated_tally.join('-')}`);
    }
    if (m.method === 'none') assert.ok(m.note, `motion ${m.id} without a vote needs a note`);
    assert.ok(!/—/.test(m.note ?? ''), `motion ${m.id} note has an em-dash`);
  }
  const split = cm.motions.filter((m) => m.outcome === 'failed' || Object.values(m.votes).includes('nay'));
  assert.ok(cm.motions.length >= 280 && split.length >= 12, 'expected the full 2022 to 2024 set');
  console.log(`City minutes gate: ${cm.meetings.filter((m) => m.minutes_url).length} meetings, ${cm.motions.length} motions, ${split.length} split or failed votes, ${Object.keys(cm.members).length} members.`);
}
