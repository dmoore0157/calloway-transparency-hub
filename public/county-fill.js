/*
 * Calloway County Transparency Hub: fills the Road Department's "road concern" form from a hub ticket.
 *
 * How it gets here: Admin → Tickets → "Send to county" opens the county's form with the ticket's fields encoded after
 * the # in the URL (the fragment never leaves the browser, so the county's server never sees it). The editor's
 * bookmarklet then loads this file from the hub and runs it on the county's page. It types the fields in, points out
 * anything it could not fill, and stops. A person reads the form and presses "Submit Concern" themselves: the form
 * carries Google reCAPTCHA and honeypot fields that exist to stop automated submissions, and this script respects that.
 * Once the county's thank-you appears, the banner offers one link back to the hub to record the hand-off.
 *
 * Plain script on purpose (no build step, no dependencies): it runs inside someone else's page.
 */
(function () {
  'use strict';
  var FORM_ID = '3078';
  // Field ids on the county's WPForms form. Each entry also carries label words to fall back on if the ids ever change.
  var FIELDS = [
    { key: 'first', name: 'wpforms[fields][3][first]', words: ['first'] },
    { key: 'last', name: 'wpforms[fields][3][last]', words: ['last'] },
    { key: 'address', name: 'wpforms[fields][12]', words: ['address'] },
    { key: 'phone', name: 'wpforms[fields][14]', words: ['phone'] },
    { key: 'email', name: 'wpforms[fields][6]', words: ['email'] },
    { key: 'magistrate', name: 'wpforms[fields][7]', words: ['magistrate'], kind: 'select' },
    { key: 'location', name: 'wpforms[fields][8]', words: ['location'] },
    { key: 'description', name: 'wpforms[fields][9]', words: ['description'] },
    { key: 'severity', name: 'wpforms[fields][10]', words: ['severity'], kind: 'radio' },
  ];
  var HONEYPOT = ['wpforms[fields][1]', 'wpforms[fields][2]']; // never touched: filling these marks the submission as spam

  function decode(hash) {
    var m = /(?:^|[#&])hub=([^&]+)/.exec(hash || '');
    if (!m) return null;
    try {
      var b64 = m[1].replace(/-/g, '+').replace(/_/g, '/'); while (b64.length % 4) b64 += '=';
      var bin = atob(b64); var bytes = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) { return null; }
  }
  function fire(el) { ['input', 'change', 'blur'].forEach(function (t) { el.dispatchEvent(new Event(t, { bubbles: true })); }); }
  function byName(form, name) { return form.querySelector('[name="' + name.replace(/"/g, '\\"') + '"]'); }
  function byLabel(form, words) {
    var labels = form.querySelectorAll('label');
    for (var i = 0; i < labels.length; i++) {
      var text = (labels[i].textContent || '').toLowerCase();
      if (!words.every(function (w) { return text.indexOf(w) >= 0; })) continue;
      var id = labels[i].getAttribute('for'); var el = id && document.getElementById(id);
      if (!el) { var c = labels[i].parentNode; el = c && c.querySelector('input:not([type=hidden]), select, textarea'); }
      if (el && HONEYPOT.indexOf(el.name) < 0) return el;
    }
    return null;
  }
  function setText(el, v) { el.focus(); el.value = v; fire(el); }
  function setSelect(el, v) {
    var want = String(v).toLowerCase(); var opts = el.options; var hit = -1;
    for (var i = 0; i < opts.length; i++) { var o = (opts[i].value + ' ' + opts[i].text).toLowerCase(); if (o.indexOf(want) >= 0 || (want.indexOf('district') === 0 && o.indexOf(want.slice(0, 10)) >= 0)) { hit = i; break; } }
    if (hit < 0) return false; el.selectedIndex = hit; fire(el); return true;
  }
  function setRadio(form, name, v) {
    var radios = form.querySelectorAll('input[type=radio][name="' + name + '"]'); var want = String(v).toLowerCase().split(' ')[0];
    for (var i = 0; i < radios.length; i++) { if (radios[i].value.toLowerCase().indexOf(want) === 0) { radios[i].click(); radios[i].checked = true; fire(radios[i]); return true; } }
    return false;
  }

  function banner(html, tone) {
    var id = 'hub-county-fill'; var b = document.getElementById(id);
    if (!b) { b = document.createElement('div'); b.id = id; b.setAttribute('role', 'status'); document.body.appendChild(b); }
    b.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:2147483647;padding:12px 16px;font:15px/1.4 system-ui,sans-serif;color:#102A43;background:' + (tone === 'ok' ? '#D9F5E6' : tone === 'bad' ? '#FDE2E2' : '#FFF1C2') + ';border-bottom:3px solid ' + (tone === 'ok' ? '#1E8E5A' : tone === 'bad' ? '#C62828' : '#E0A800') + ';box-shadow:0 2px 10px rgba(0,0,0,.15)';
    b.innerHTML = html + ' <button type="button" aria-label="Hide" style="float:right;border:0;background:transparent;font-size:18px;cursor:pointer">×</button>';
    b.querySelector('button').onclick = function () { b.remove(); };
    return b;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var p = decode(location.hash);
  if (!p || !p.id || !p.fields) { banner('<strong>Nothing to fill.</strong> Open this page from the hub: Admin → Tickets → Send to county. The ticket’s details travel in the link.', 'bad'); return; }
  var form = document.getElementById('wpforms-form-' + FORM_ID) || document.querySelector('form.wpforms-form');
  if (!form) { banner('<strong>Could not find the road concern form on this page.</strong> Is this the county’s road concern page?', 'bad'); return; }

  var missing = [], filled = 0, blank = [];
  FIELDS.forEach(function (f) {
    var v = p.fields[f.key]; if (v === undefined || v === null || String(v).trim() === '') { blank.push(f.key); return; }
    var el = byName(form, f.name) || byLabel(form, f.words);
    if (!el && f.kind !== 'radio') { missing.push(f.key); return; }
    var ok;
    if (f.kind === 'radio') ok = setRadio(form, el ? el.name : f.name, v);
    else if (f.kind === 'select' || el.tagName === 'SELECT') ok = setSelect(el, v);
    else { setText(el, String(v)); ok = true; }
    if (ok) filled++; else missing.push(f.key);
  });

  var back = p.back ? '<a href="' + esc(p.back) + '" style="font-weight:700;color:#0B5FA5">Mark ' + esc(p.id) + ' as submitted on the hub ↗</a>' : '';
  var contactBlank = ['first', 'last', 'address', 'phone', 'email'].filter(function (k) { return blank.indexOf(k) >= 0; }).length === 5;
  var notes = [];
  if (contactBlank) notes.push('the resident did not share contact details, so enter the hub team’s own name, address, phone and email');
  if (missing.length) notes.push('could not fill: ' + missing.join(', ') + ' (the county may have changed its form; fill these by hand and tell the hub team)');
  banner('<strong>Filled ' + filled + ' field' + (filled === 1 ? '' : 's') + ' from hub ticket ' + esc(p.id) + '.</strong> Check them, then press <em>Submit Concern</em> at the bottom.' + (notes.length ? ' <span style="color:#8A4B00">' + esc(notes.join('; ')) + '.</span>' : '') + (back ? ' After the county’s thank-you: ' + back : ''), notes.length ? 'warn' : 'ok');
  var submit = form.querySelector('button[type=submit], input[type=submit]'); if (submit) submit.scrollIntoView({ block: 'center' });

  // WPForms replaces the form with a confirmation after an AJAX submit; a classic submit reloads the page (and keeps the hash,
  // so this runs again and sees the confirmation). Either way, turn the banner into the single link back to the hub.
  var done = false;
  function check() {
    if (done) return;
    var conf = document.querySelector('[class*="wpforms-confirmation"]') || (!document.getElementById(form.id) && document.body);
    var liveForm = document.getElementById(form.id);
    if (conf && (!liveForm || liveForm.offsetParent === null)) { done = true; banner('<strong>Submitted to the county.</strong> ' + (back || 'Now record it on the hub.'), 'ok'); }
  }
  if (window.MutationObserver) new MutationObserver(check).observe(document.body, { childList: true, subtree: true });
  setInterval(check, 1500);
})();
