// Checks public/county-fill.js against the saved markup of the county's road concern form (scripts/fixtures/county-form.html).
// Needs Playwright with Chromium available to `require('playwright')` (not a dependency of this repo, so this is not in CI):
//   node scripts/test-county-fill.mjs
// What it proves: every field the hub sends is typed into the right input, the honeypot fields stay empty, nothing is
// submitted, a resident who did not share contact details leaves those fields blank with a warning, and the banner turns
// into the link back to the hub once the county's confirmation appears.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const fixture = pathToFileURL(new URL('./fixtures/county-form.html', import.meta.url).pathname).href;
const script = readFileSync(new URL('../public/county-fill.js', import.meta.url), 'utf8');
const b64url = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const packet = (fields) => '#hub=' + b64url(JSON.stringify({ id: 'CT-2026-0002', back: 'https://opencalloway.org/admin/tickets?sent=CT-2026-0002', fields }));
const full = { first: 'Ada', last: 'Lovelace', address: '1204 Doores Trl, Murray, KY 42071', phone: '270-555-0101', email: 'ada@example.org', magistrate: 'District 2 - Larry Crutcher', location: 'Edinborough Dr W near the culvert (Edinborough Drive West) — GPS 36.61000, -88.31000. Public ticket CT-2026-0002', description: 'Pothole about a foot across, deep enough to hold water after rain.', severity: 'Routine (e.g., potholes, grading requests)' };

let failed = 0; const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };
const browser = await chromium.launch();
const run = async (hash) => {
  const page = await browser.newPage(); let submitted = false;
  page.on('request', (r) => { if (r.method() === 'POST') submitted = true; });
  await page.goto(fixture + hash); await page.addScriptTag({ content: script });
  const val = (sel) => page.$eval(sel, (el) => el.value);
  return { page, val, submitted: () => submitted };
};

{ // every field, resident shared contact details
  const { page, val, submitted } = await run(packet(full));
  ok(await val('[name="wpforms[fields][3][first]"]') === 'Ada', 'first name');
  ok(await val('[name="wpforms[fields][3][last]"]') === 'Lovelace', 'last name');
  ok(await val('[name="wpforms[fields][12]"]') === full.address, 'address');
  ok(await val('[name="wpforms[fields][14]"]') === full.phone, 'phone');
  ok(await val('[name="wpforms[fields][6]"]') === full.email, 'email');
  ok(await val('[name="wpforms[fields][7]"]') === 'District 2 - Larry Crutcher', 'magistrate select');
  ok(await val('[name="wpforms[fields][8]"]') === full.location, 'location textarea');
  ok(await val('[name="wpforms[fields][9]"]') === full.description, 'description textarea');
  ok(await page.$eval('[name="wpforms[fields][10]"]:checked', (el) => el.value) === full.severity, 'severity radio');
  ok(await val('[name="wpforms[fields][1]"]') === '' && await val('[name="wpforms[fields][2]"]') === '', 'honeypot fields untouched');
  const banner = await page.textContent('#hub-county-fill');
  ok(/Filled 9 fields from hub ticket CT-2026-0002/.test(banner), 'banner reports 9 fields: ' + banner.slice(0, 60));
  ok(await page.$eval('#hub-county-fill a', (a) => a.href) === 'https://opencalloway.org/admin/tickets?sent=CT-2026-0002', 'banner links back to the hub');
  ok(!submitted(), 'nothing was submitted');
  // the county's confirmation replaces the form after an AJAX submit
  await page.evaluate(() => { const f = document.getElementById('wpforms-form-3078'); const d = document.createElement('div'); d.className = 'wpforms-confirmation-container-full'; d.textContent = 'Thanks for contacting us!'; f.replaceWith(d); });
  await page.waitForFunction(() => /Submitted to the county/.test(document.getElementById('hub-county-fill')?.textContent ?? ''), null, { timeout: 4000 }).catch(() => {});
  ok(/Submitted to the county/.test(await page.textContent('#hub-county-fill')), 'banner notices the confirmation');
  await page.close();
}
{ // resident did not share contact details
  const { page, val } = await run(packet({ ...full, first: '', last: '', address: '', phone: '', email: '' }));
  ok(await val('[name="wpforms[fields][3][first]"]') === '' && await val('[name="wpforms[fields][6]"]') === '', 'contact fields left blank');
  ok(await val('[name="wpforms[fields][9]"]') === full.description, 'problem fields still filled');
  const banner = await page.textContent('#hub-county-fill');
  ok(/did not share contact details/.test(banner), 'banner asks the editor for their own details');
  await page.close();
}
{ // unknown district and a severity the hub names differently
  const { page, val } = await run(packet({ ...full, magistrate: 'Unknown/Not Sure', severity: 'Emergency (e.g., downed trees, flooding)' }));
  ok(await val('[name="wpforms[fields][7]"]') === 'Unknown/Not Sure', 'unknown magistrate option');
  ok(await page.$eval('[name="wpforms[fields][10]"]:checked', (el) => el.value).then((v) => v.startsWith('Emergency')), 'emergency radio');
  await page.close();
}
{ // no packet in the link
  const { page } = await run('');
  ok(/Nothing to fill/.test(await page.textContent('#hub-county-fill')), 'explains when opened without a ticket');
  ok(await page.$eval('[name="wpforms[fields][9]"]', (el) => el.value) === '', 'fills nothing');
  await page.close();
}
{ // field ids changed on the county's side: labels still find the inputs
  const page = await browser.newPage();
  await page.goto(fixture + packet(full));
  await page.evaluate(() => { document.querySelectorAll('[name^="wpforms[fields]"]').forEach((el) => { if (!/\[1\]|\[2\]/.test(el.name)) el.name = el.name.replace(/\[(\d+)\]/, (_, n) => `[${Number(n) + 100}]`); }); });
  await page.addScriptTag({ content: script });
  ok(await page.$eval('#wpforms-3078-field_3', (el) => el.value) === 'Ada', 'first name found by label');
  ok(await page.$eval('#wpforms-3078-field_9', (el) => el.value) === full.description, 'description found by label');
  ok(await page.$eval('#wpforms-3078-field_7', (el) => el.value) === 'District 2 - Larry Crutcher', 'magistrate found by label');
  await page.close();
}
await browser.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
