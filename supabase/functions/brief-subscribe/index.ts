import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { service, hub, preflight, fail, json, sha256, ipOf, underLimit, sendEmail, str } from './common.ts';
import { reminderWindow, signupPlan, REMIND_BATCH, PURGE_AFTER_DAYS, CONFIRMATIONS_PER_ADDRESS } from './hygiene.mjs';

const SITE = Deno.env.get('SITE_URL') ?? 'https://opencalloway.org';
const endpoint = (token: string) => `${Deno.env.get('SUPABASE_URL')}/functions/v1/brief-subscribe?action=confirm&token=${encodeURIComponent(token)}`;
const token = () => crypto.randomUUID() + crypto.randomUUID();
// Shared supabase.co domains rewrite HTML responses to text/plain. Let the hub render the result.
const redirect = (result: string) => {
  const url = new URL('/brief/newsletter/', SITE);
  url.searchParams.set('result', result);
  return Response.redirect(url, 303);
};
const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
function confirmationHtml(url: string, frequency: string, topics: string[], reminder = false) {
  const link = escapeHtml(url), site = escapeHtml(SITE);
  const address = escapeHtml(Deno.env.get('BRIEF_POSTAL_ADDRESS') ?? '212 N. 2nd St., STE 100, Richmond, KY 40475.');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${reminder ? 'Reminder: confirm' : 'Confirm'} your Calloway Brief subscription</title></head>
<body style="margin:0;padding:0;background:#edf2f5;color:#18243c;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${reminder ? 'Your signup is waiting on one click.' : `One click to start your ${frequency} local civic brief.`}</div>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#edf2f5"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#18243c;padding:24px 32px;color:#ffffff"><div style="font-size:12px;font-weight:bold;letter-spacing:2px;color:#67d9c4">CALLOWAY COUNTY TRANSPARENCY HUB</div><div style="font-size:26px;line-height:1.2;font-weight:bold;margin-top:9px">The Calloway Brief</div><div style="font-size:13px;color:#c9d4e0;margin-top:5px">Local facts. Original sources. A clearer week.</div></td></tr>
<tr><td style="padding:32px"><div style="font-size:12px;font-weight:bold;letter-spacing:1.6px;color:#9b6409">${reminder ? 'A QUICK REMINDER' : 'ONE QUICK STEP'}</div><h1 style="font-size:28px;line-height:1.2;margin:12px 0 16px;color:#18243c">${reminder ? 'Still want the Brief?' : 'Confirm your subscription'}</h1><p style="font-size:16px;line-height:1.6;margin:0 0 22px">${reminder ? 'You signed up for The Calloway Brief a couple of days ago, and your subscription starts once you confirm.' : 'Get local reporting, road-ticket updates, public meeting actions and votes, with links to the original sources.'}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#174c55" style="border-radius:8px"><a href="${link}" style="display:inline-block;padding:15px 22px;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">Confirm my subscription →</a></td></tr></table>
<p style="font-size:13px;line-height:1.5;color:#566779;margin:20px 0 0">You chose <strong>${escapeHtml(frequency)}</strong> updates${topics.length ? ` about ${escapeHtml(topics.join(', '))}` : ''}. You can unsubscribe from any issue.</p>
<p style="font-size:13px;line-height:1.5;color:#566779;margin:18px 0 0">Button not working? <a href="${link}" style="color:#174c55">Open the confirmation link</a>.</p>
<p style="font-size:13px;line-height:1.5;color:#566779;margin:18px 0 0">${reminder ? `This is the only reminder. If you didn’t sign up or changed your mind, do nothing and your address is removed within ${PURGE_AFTER_DAYS} days.` : 'If you didn’t sign up, simply ignore this message.'}</p></td></tr>
<tr><td style="padding:22px 32px;background:#f3f6f7;color:#566779;font-size:12px;line-height:1.6">The Calloway County Transparency Hub is independent and nonpartisan. <a href="${site}/brief/" style="color:#174c55">Visit the hub</a><br>${address}</td></tr>
</table></td></tr></table></body></html>`;
}
// Sent once, right after a reader confirms. One thank-you, what to expect, and one quiet line on how the hub is paid for.
function welcomeEmail(frequency: string, unsubscribeToken: string) {
  const site = escapeHtml(SITE), when = frequency === 'monthly' ? 'once a month' : 'every Monday around noon';
  const unsubscribe = `${SITE}/brief/newsletter/?unsubscribe=${encodeURIComponent(unsubscribeToken)}`;
  const address = Deno.env.get('BRIEF_POSTAL_ADDRESS') ?? '';
  const text = `Welcome to The Calloway Brief.\n\nYou're confirmed. The Brief arrives ${when}, with local reporting, road-report updates, Fiscal Court actions and recorded votes, each linked to the original source.\n\nWhile you wait for the first issue:\nThis week's news: ${SITE}/brief/\nMeetings and votes: ${SITE}/decisions/meetings/\nAsk the records: ${SITE}/ask/\nGet the app and alerts: ${SITE}/app/\n\nHow the hub stays free: there are no ads and no paywall. Readers who can chip in cover the running costs, and gifts buy no say over what is published. Support the hub: ${SITE}/support/\n\n—\nCalloway Transparency Hub · Independent and nonpartisan\n${address}\nUnsubscribe: ${unsubscribe}`;
  const link = (path: string, label: string) => `<li style="margin:0 0 6px"><a href="${site}${path}" style="color:#174c55;font-weight:bold">${label}</a></li>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Welcome to The Calloway Brief</title></head>
<body style="margin:0;padding:0;background:#edf2f5;color:#18243c;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">You're confirmed. Here's what to expect.</div>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#edf2f5"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#18243c;padding:24px 32px;color:#ffffff"><div style="font-size:12px;font-weight:bold;letter-spacing:2px;color:#67d9c4">CALLOWAY COUNTY TRANSPARENCY HUB</div><div style="font-size:26px;line-height:1.2;font-weight:bold;margin-top:9px">The Calloway Brief</div><div style="font-size:13px;color:#c9d4e0;margin-top:5px">Local facts. Original sources. A clearer week.</div></td></tr>
<tr><td style="padding:32px"><div style="font-size:12px;font-weight:bold;letter-spacing:1.6px;color:#9b6409">YOU'RE CONFIRMED</div><h1 style="font-size:28px;line-height:1.2;margin:12px 0 16px;color:#18243c">Welcome to the Brief</h1>
<p style="font-size:16px;line-height:1.6;margin:0 0 18px">The Brief arrives <strong>${escapeHtml(when)}</strong>, with local reporting, road-report updates, Fiscal Court actions and recorded votes, each linked to the original source.</p>
<p style="font-size:15px;line-height:1.6;margin:0 0 8px">While you wait for the first issue:</p>
<ul style="font-size:15px;line-height:1.5;margin:0 0 4px;padding-left:20px">${link('/brief/', "This week's news")}${link('/decisions/meetings/', 'Meetings and votes')}${link('/ask/', 'Ask the records')}${link('/app/', 'Get the app and alerts')}</ul></td></tr>
<tr><td style="padding:0 32px 28px"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#fff7e6;border-left:4px solid #e09a00;border-radius:10px"><tr><td style="padding:16px 18px;font-size:14px;line-height:1.55;color:#18243c"><strong>How the hub stays free.</strong> There are no ads and no paywall. Readers who can chip in cover the running costs, and gifts buy no say over what is published.<br><a href="${site}/support/" style="display:inline-block;margin-top:10px;color:#174c55;font-weight:bold">Support the hub →</a></td></tr></table></td></tr>
<tr><td style="padding:22px 32px;background:#f3f6f7;color:#566779;font-size:12px;line-height:1.6">The Calloway County Transparency Hub is independent and nonpartisan.<br>${escapeHtml(address)}<br><a href="${escapeHtml(unsubscribe)}" style="color:#174c55">Unsubscribe</a> · <a href="${site}/brief/" style="color:#174c55">Visit the hub</a></td></tr>
</table></td></tr></table></body></html>`;
  return { text, html };
}
const confirmationText = (url: string, frequency: string, topics: string[], reminder = false) => `${reminder ? 'A quick reminder: you signed up for The Calloway Brief a couple of days ago, and your subscription starts once you confirm.' : 'Thanks for signing up for The Calloway Brief.'}\n\nConfirm your subscription: ${url}\n\nYou chose ${frequency} updates${topics.length ? ` about ${topics.join(', ')}` : ''}. You can unsubscribe from any issue.\n\n${reminder ? `This is the only reminder. If you did not sign up or changed your mind, do nothing and your address is removed within ${PURGE_AFTER_DAYS} days.` : 'If you did not request this, ignore this email.'}\n\nCalloway County Transparency Hub · ${SITE}/\n${Deno.env.get('BRIEF_POSTAL_ADDRESS') ?? ''}`;

// One reminder per signup, two days after the confirmation email. Each row is claimed before its email goes out,
// so an overlapping run cannot send a second one. The earlier link keeps working (previous_confirmation_hash).
async function remindPending(sb: ReturnType<typeof service>) {
  const { from, to } = reminderWindow();
  const { data: due, error } = await hub(sb).from('brief_subscribers').select('id,email,frequency,topics,confirmation_hash')
    .eq('status', 'pending').is('reminder_sent_at', null).gte('confirmation_sent_at', from).lte('confirmation_sent_at', to)
    .order('confirmation_sent_at').limit(REMIND_BATCH);
  if (error) return { error: error.message };
  let reminded = 0, failed = 0;
  for (const person of due ?? []) {
    const confirm = token();
    const { data: claimed } = await hub(sb).from('brief_subscribers')
      .update({ previous_confirmation_hash: person.confirmation_hash, confirmation_hash: await sha256(confirm), reminder_sent_at: new Date().toISOString() })
      .eq('id', person.id).eq('status', 'pending').is('reminder_sent_at', null).select('id').maybeSingle();
    if (!claimed) continue;
    const url = endpoint(confirm), topics = person.topics ?? [];
    const sent = await sendEmail(person.email, 'Reminder: confirm your Calloway Brief subscription', confirmationText(url, person.frequency, topics, true), { html: confirmationHtml(url, person.frequency, topics, true) }).catch(() => false);
    if (sent) reminded++;
    else { failed++; await hub(sb).from('brief_subscribers').update({ reminder_sent_at: null }).eq('id', person.id).eq('status', 'pending'); } // next run retries
  }
  return { reminded, failed, due: due?.length ?? 0 };
}

Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  const sb = service();
  if (req.method === 'GET') {
    const url = new URL(req.url), action = url.searchParams.get('action'), value = url.searchParams.get('token');
    if (!value || !['confirm', 'unsubscribe'].includes(action ?? '')) return redirect('invalid');
    if (action === 'confirm') {
      const hash = await sha256(value);
      // The link from the first email still works after a reminder or a repeat signup replaced it.
      const { data: matches } = await hub(sb).from('brief_subscribers').select('id,status,email,frequency,unsubscribe_token').or(`confirmation_hash.eq.${hash},previous_confirmation_hash.eq.${hash}`).limit(1);
      const subscriber = matches?.[0];
      if (subscriber?.status === 'active') return redirect('confirmed');
      // Opening the link proves the mailbox works, so it also clears an earlier bounce.
      if (!subscriber || !['pending', 'bounced'].includes(subscriber.status)) return redirect('unavailable');
      const { data } = await hub(sb).from('brief_subscribers').update({ status: 'active', confirmed_at: new Date().toISOString(), suppressed_at: null, suppressed_reason: null, updated_at: new Date().toISOString() }).eq('id', subscriber.id).eq('status', subscriber.status).select('id').maybeSingle();
      if (data) {
        const welcome = welcomeEmail(subscriber.frequency, subscriber.unsubscribe_token);
        await sendEmail(subscriber.email, 'Welcome to The Calloway Brief', welcome.text, { html: welcome.html }).catch(() => false);
      }
      return redirect(data ? 'confirmed' : 'unavailable');
    }
    // Compatibility for older issues. New issues ask the reader to confirm on the hub first.
    const { data } = await hub(sb).from('brief_subscribers').update({ status: 'unsubscribed', updated_at: new Date().toISOString() }).eq('unsubscribe_token', value).select('id').maybeSingle();
    return redirect(data ? 'unsubscribed' : 'unavailable');
  }
  if (req.method !== 'POST') return fail('method', 'POST required', 405);
  const body = await req.json().catch(() => ({}));
  if (body.action === 'remind_pending') {
    const secret = Deno.env.get('BRIEF_CRON_SECRET');
    if (!secret || req.headers.get('x-brief-cron') !== secret) return fail('auth', 'Not allowed', 403);
    if (!Deno.env.get('RESEND_API_KEY') || !Deno.env.get('EMAIL_FROM')) return json({ reminded: 0, note: 'Email is not configured' });
    const result = await remindPending(sb);
    return 'error' in result ? fail('database', 'Reminder run failed', 500) : json(result);
  }
  if (body.action === 'unsubscribe') {
    const value = str(body.token, 100);
    if (!value) return fail('validation', 'The unsubscribe link is incomplete');
    const { data } = await hub(sb).from('brief_subscribers').update({ status: 'unsubscribed', updated_at: new Date().toISOString() }).eq('unsubscribe_token', value).select('id').maybeSingle();
    return data ? json({ ok: true }) : fail('validation', 'This unsubscribe link is unavailable');
  }
  if (!Deno.env.get('RESEND_API_KEY') || !Deno.env.get('EMAIL_FROM')) return fail('unavailable', 'Newsletter signup is not configured yet', 503);
  const email = str(body.email, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('validation', 'Enter a valid email address');
  if (str(body.website)) return json({ ok: true }); // honeypot
  if (!(await underLimit(sb, `brief:ip:${await sha256(ipOf(req))}`, 8))) return fail('rate_limited', 'Try again later', 429);
  const topics = Array.isArray(body.topics) ? body.topics.filter((t: unknown) => ['County','Schools','City','Roads','Weather'].includes(String(t))) : ['County','Schools','City'];
  const frequency = body.frequency === 'monthly' ? 'monthly' : 'weekly';
  const { data: existing } = await hub(sb).from('brief_subscribers').select('status,confirmation_hash').eq('email', email).maybeSingle();
  // Same reply whether or not anything is sent, so the form never discloses who is on the list.
  if (signupPlan(existing?.status) === 'none') return json({ ok: true });
  // Caps confirmation emails to one address, so the form cannot be used to flood someone else's inbox.
  if (!(await underLimit(sb, `brief:email:${await sha256(email)}`, CONFIRMATIONS_PER_ADDRESS))) return json({ ok: true });
  const confirm = token(), unsubscribe = token(), now = new Date().toISOString();
  const { error } = await hub(sb).from('brief_subscribers').upsert({ email, topics, frequency, status: 'pending', confirmation_hash: await sha256(confirm),
    // A repeat signup must not break the link in the email the reader already has.
    previous_confirmation_hash: existing?.status === 'pending' ? existing.confirmation_hash : null,
    unsubscribe_token: unsubscribe, confirmation_sent_at: now, reminder_sent_at: null, suppressed_at: null, suppressed_reason: null, updated_at: now }, { onConflict: 'email' });
  if (error) return fail('database', 'Signup temporarily unavailable', 503);
  const confirmUrl = endpoint(confirm);
  const sent = await sendEmail(email, 'Confirm your Calloway Brief subscription', confirmationText(confirmUrl, frequency, topics), { html: confirmationHtml(confirmUrl, frequency, topics) });
  if (!sent) return fail('email', 'Confirmation email could not be sent. Please try again later.', 503);
  return json({ ok: true });
});
