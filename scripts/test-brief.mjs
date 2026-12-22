// Offline checks for the Brief's signup follow-up rules: node scripts/test-brief.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reminderWindow, signupPlan, REMIND_AFTER_HOURS, REMIND_WINDOW_DAYS, PURGE_AFTER_DAYS } from '../supabase/functions/brief-subscribe/hygiene.mjs';
import { classifyEvent } from '../supabase/functions/brief-events/events.mjs';
import { suggestEmail } from '../src/lib/emailHint.ts';

let passed = 0;
const test = (name, fn) => { try { fn(); passed++; } catch (e) { console.error(`FAIL ${name}\n  ${e.message}`); process.exitCode = 1; } };
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('a signup is reminded after two days, never after three weeks', () => {
  const now = new Date('2026-12-23T15:20:00Z'), { from, to } = reminderWindow(now);
  const due = (sentAt) => sentAt >= from && sentAt <= to;
  assert.equal(due('2026-12-21T14:00:00.000Z'), true, '49 hours old');
  assert.equal(due('2026-12-22T03:20:00.000Z'), false, '36 hours old');
  assert.equal(due('2026-11-30T00:00:00.000Z'), false, 'older than the window');
  assert.ok(REMIND_AFTER_HOURS >= 24 && REMIND_WINDOW_DAYS < PURGE_AFTER_DAYS);
});
test('the purge age in the migration matches the emails', () => {
  assert.match(read('supabase/migrations/0022_brief_subscriber_hygiene.sql'), new RegExp(`max_age interval default interval '${PURGE_AFTER_DAYS} days'`));
  assert.match(read('src/pages/brief/Newsletter.tsx'), new RegExp(`deleted within ${PURGE_AFTER_DAYS} days`));
});
test('repeat signups: active and complained addresses get no email', () => {
  assert.equal(signupPlan(undefined), 'send');
  assert.equal(signupPlan('pending'), 'send');
  assert.equal(signupPlan('unsubscribed'), 'send');
  assert.equal(signupPlan('bounced'), 'send');
  assert.equal(signupPlan('active'), 'none');
  assert.equal(signupPlan('complained'), 'none');
});
test('a permanent bounce suppresses the address', () => {
  const r = classifyEvent({ type: 'email.bounced', data: { email_id: 'e1', to: ['Reader@Example.com'], bounce: { type: 'Permanent', subType: 'General', message: 'No such user' } } });
  assert.deepEqual(r, { status: 'bounced', reason: 'General: No such user', emails: ['reader@example.com'], emailId: 'e1' });
});
test('a temporary bounce changes nothing', () => {
  assert.equal(classifyEvent({ type: 'email.bounced', data: { to: ['a@b.co'], bounce: { type: 'Temporary', subType: 'MailboxFull' } } }), null);
  assert.equal(classifyEvent({ type: 'email.bounced', data: { to: ['a@b.co'] } }), null);
});
test('a complaint and a provider suppression are recorded', () => {
  assert.equal(classifyEvent({ type: 'email.complained', data: { to: ['a@b.co'] } }).status, 'complained');
  assert.equal(classifyEvent({ type: 'email.suppressed', data: { to: 'Name <a@b.co>' } }).status, 'bounced');
  assert.deepEqual(classifyEvent({ type: 'email.suppressed', data: { to: 'Name <a@b.co>' } }).emails, ['a@b.co']);
});
test('other events and malformed payloads are ignored', () => {
  for (const event of [null, {}, { type: 'email.delivered', data: { to: ['a@b.co'] } }, { type: 'email.opened', data: { to: ['a@b.co'] } }, { type: 'email.bounced', data: { to: [], bounce: { type: 'Permanent' } } }, { type: 'email.complained', data: { to: ['not an address'] } }])
    assert.equal(classifyEvent(event), null);
});
test('the page suggests a fix for common domain typos only', () => {
  assert.equal(suggestEmail('pat@gmial.com'), 'pat@gmail.com');
  assert.equal(suggestEmail('Pat.Smith@yahoo.con'), 'Pat.Smith@yahoo.com');
  assert.equal(suggestEmail('pat@att.ne'), 'pat@att.net');
  assert.equal(suggestEmail('pat@gmial.con'), 'pat@gmail.com');
  for (const fine of ['pat@gmail.com', 'pat@yahoo.com', 'pat@murraystate.edu', 'pat@att.net', 'pat@callowaycountyky.gov', 'patt.smith@yahoo.com', 'pat', 'pat@', '']) assert.equal(suggestEmail(fine), null, fine);
});
test('the signup function keeps the earlier link and caps email per address', () => {
  const src = read('supabase/functions/brief-subscribe/index.ts');
  assert.match(src, /previous_confirmation_hash\.eq\.\$\{hash\}/, 'confirm accepts the previous link');
  assert.match(src, /brief:email:/, 'per-address cap');
  assert.match(src, /x-brief-cron/, 'reminder run is not public');
});
console.log(`${passed} passed`);
