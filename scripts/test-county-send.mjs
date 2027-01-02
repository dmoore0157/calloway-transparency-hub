// Offline checks for Admin's "Send to county": node scripts/test-county-send.mjs (Node 22.18+ strips the types)
import assert from 'node:assert/strict';
import { blockReason, countyMessage, countyReplyAddress, missingSettings, sendToCounty } from '../supabase/functions/county-send/send.ts';

const t = { id: 'CT-2026-9001', status: 'reported', severity: 'routine', description: 'Large pothole near the culvert.', location_text: 'Near the culvert', road_name: 'Example Road', district_id: 1, maintainer: 'county', submitted_to_county_at: null };
const c = { first_name: 'Pat', last_name: 'Example', phone: '555-0100', email: 'pat@example.com', home_address: '1 Example St', email_opt_in: true, share_with_county: true };
const cfg = { roadDeptEmail: 'roads@callowaycountyky.gov', replyDomain: 'replies.example.org', resendKey: 'k', emailFrom: 'hub@example.org', siteUrl: 'https://example.org' };
const labels = { magistrate: 'District 1', severity: 'Routine' };
let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; } catch (e) { console.error(`FAIL ${name}\n  ${e.message}`); process.exitCode = 1; } };
const run = async (over = {}, contact = c, prior = null) => {
  const log = [];
  const deps = {
    claim: async (row) => { log.push(['claim', row]); return 'd1'; }, email: async (m) => { log.push(['email', m]); return { id: 'p1' }; },
    sent: async (...a) => { log.push(['sent', a]); return null; }, failed: async (...a) => { log.push(['failed', a]); }, tellReporter: async (...a) => { log.push(['reporter', a]); return true; }, ...over,
  };
  return { r: await sendToCounty(t, contact, prior, { lat: 36.6, lng: -88.3 }, labels, cfg, deps), log };
};

await test('only county addresses and complete settings are accepted', () => {
  assert.deepEqual(missingSettings(cfg), []);
  for (const bad of ['', 'roads@example.com', 'roads@callowaycountyky.gov.example.com', 'a@callowaycountyky.gov, b@example.com', 'a@callowaycountyky_gov']) assert.deepEqual(missingSettings({ ...cfg, roadDeptEmail: bad }), ['ROAD_DEPT_EMAIL'], bad);
  assert.deepEqual(missingSettings({ ...cfg, replyDomain: '' }), ['ROAD_REPLY_DOMAIN']);
});
await test('the reply address is the one road-replies accepts', () => {
  const a = countyReplyAddress(t.id, 'Replies.Example.org');
  assert.equal(a, 'roads+ct-2026-9001@replies.example.org');
  assert.match(a, /^roads\+ct-\d{4}-\d{4,}@replies\.example\.org$/);
});
await test('consent, ownership, closed and repeat sends are refused', () => {
  assert.equal(blockReason(t, c, 'county', null), null);
  assert.ok(blockReason(t, c, 'county', { id: 'd', state: 'failed' }));
  assert.ok(blockReason(t, { ...c, share_with_county: false }, 'county', null));
  assert.ok(blockReason(t, null, 'county', null));
  assert.ok(blockReason(t, c, 'state', null)); assert.ok(blockReason(t, c, null, null));
  assert.ok(blockReason({ ...t, maintainer: 'city_murray' }, c, 'city_murray', null));
  assert.ok(blockReason({ ...t, status: 'closed_invalid' }, c, 'county', null));
  assert.ok(blockReason({ ...t, submitted_to_county_at: '2026-12-01' }, c, 'county', null));
  for (const state of ['sent', 'pending', 'acknowledged']) assert.ok(blockReason(t, c, 'county', { id: 'd', state }), state);
});
await test('a send records the dispatch, then tells the reporter', async () => {
  const { r, log } = await run();
  assert.equal(r.ok, true); assert.equal(r.reporter, 'notified');
  assert.deepEqual(log.map((x) => x[0]), ['claim', 'email', 'sent', 'reporter']);
  assert.equal(log[1][1].reply_to, log[0][1].reply_address); assert.equal(log[1][1].to, cfg.roadDeptEmail);
  assert.equal(log[3][1][0], c.email);
});
await test('a rejected email marks nothing as sent and tells nobody', async () => {
  const { r, log } = await run({ email: async () => ({ error: 'provider_422', rejected: true }) });
  assert.equal(r.ok, false); assert.deepEqual(log.map((x) => x[0]), ['claim', 'failed']);
});
await test('a send already in progress emails nobody', async () => {
  const { r, log } = await run({ claim: async () => null });
  assert.equal(r.code, 'conflict'); assert.equal(log.length, 0);
});
await test('a reporter who did not opt in is not emailed', async () => {
  const { r, log } = await run({}, { ...c, email_opt_in: false });
  assert.equal(r.reporter, 'not_opted_in'); assert.ok(!log.some((x) => x[0] === 'reporter'));
});
await test('the message has the report, the link and one-line subject', () => {
  const m = countyMessage({ ...t, road_name: 'Example\nRoad' }, c, { lat: 36.6, lng: -88.3 }, labels, cfg.siteUrl);
  assert.ok(!m.subject.includes('\n'));
  for (const s of [t.description, c.phone, '/roads/tickets/CT-2026-9001', 'GPS 36.60000, -88.30000']) assert.ok(m.text.includes(s), s);
});
await test('uncertain provider response is not marked failed or retried', async () => {
  for (const email of [async () => ({ error:'provider_outcome_unknown' }), async () => { throw Error('timeout'); }]) {
    const {r,log}=await run({email});
    assert.equal(r.ok,false); assert.match(r.message,/uncertain/);
    assert.deepEqual(log.map(x=>x[0]),['claim']);
  }
  for (const state of ['pending','failed','sent','acknowledged']) {
    const {r,log}=await run({},c,{id:'d',state}); assert.equal(r.ok,false); assert.equal(log.length,0);
  }
});
await test('accepted email and failed bookkeeping still reports acceptance without retry', async () => {
  const {r,log}=await run({sent:async()=>{throw Error('db');}});
  assert.equal(r.ok,true); assert.match(r.warning,/Do not resend/);
  assert.ok(!log.some(x=>x[0]==='failed')); assert.equal(log[1][1].key, 'road-CT-2026-9001-county');
});
await test('consent fails before the claim', async () => {
  const {r,log}=await run({}, {...c,share_with_county:false}); assert.equal(r.ok,false); assert.equal(log.length,0);
});
console.log(`${passed} county send checks passed`);
