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
