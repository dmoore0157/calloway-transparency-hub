import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { service, hub, preflight, fail, json, sha256, ipOf, underLimit, sendEmail, str } from './common.ts';

const SITE = Deno.env.get('SITE_URL') ?? 'https://opencalloway.org';
const endpoint = (token: string) => `${Deno.env.get('SUPABASE_URL')}/functions/v1/brief-subscribe?action=confirm&token=${encodeURIComponent(token)}`;
const token = () => crypto.randomUUID() + crypto.randomUUID();
// Shared supabase.co domains rewrite HTML responses to text/plain. Let the hub render the result.
const redirect = (result: string) => {
  const url = new URL('/brief/newsletter', SITE);
  url.searchParams.set('result', result);
  return Response.redirect(url, 303);
};
const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
function confirmationHtml(url: string, frequency: string, topics: string[]) {
  const link = escapeHtml(url), site = escapeHtml(SITE);
  const address = escapeHtml(Deno.env.get('BRIEF_POSTAL_ADDRESS') ?? '212 N. 2nd St., STE 100, Richmond, KY 40475.');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Confirm your Calloway Brief subscription</title></head>
<body style="margin:0;padding:0;background:#edf2f5;color:#18243c;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">One click to start your ${frequency} local civic brief.</div>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#edf2f5"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#18243c;padding:24px 32px;color:#ffffff"><div style="font-size:12px;font-weight:bold;letter-spacing:2px;color:#67d9c4">CALLOWAY COUNTY TRANSPARENCY HUB</div><div style="font-size:26px;line-height:1.2;font-weight:bold;margin-top:9px">The Calloway Brief</div><div style="font-size:13px;color:#c9d4e0;margin-top:5px">Local facts. Original sources. A clearer week.</div></td></tr>
<tr><td style="padding:32px"><div style="font-size:12px;font-weight:bold;letter-spacing:1.6px;color:#9b6409">ONE QUICK STEP</div><h1 style="font-size:28px;line-height:1.2;margin:12px 0 16px;color:#18243c">Confirm your subscription</h1><p style="font-size:16px;line-height:1.6;margin:0 0 22px">Get local reporting, road-ticket updates, public meeting actions and votes, with links to the original sources.</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#174c55" style="border-radius:8px"><a href="${link}" style="display:inline-block;padding:15px 22px;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">Confirm my subscription →</a></td></tr></table>
<p style="font-size:13px;line-height:1.5;color:#566779;margin:20px 0 0">You chose <strong>${escapeHtml(frequency)}</strong> updates${topics.length ? ` about ${escapeHtml(topics.join(', '))}` : ''}. You can unsubscribe from any issue.</p>
<p style="font-size:13px;line-height:1.5;color:#566779;margin:18px 0 0">Button not working? <a href="${link}" style="color:#174c55">Open the confirmation link</a>.</p>
<p style="font-size:13px;line-height:1.5;color:#566779;margin:18px 0 0">If you didn’t sign up, simply ignore this message.</p></td></tr>
<tr><td style="padding:22px 32px;background:#f3f6f7;color:#566779;font-size:12px;line-height:1.6">The Calloway County Transparency Hub is independent and nonpartisan. <a href="${site}/brief" style="color:#174c55">Visit the hub</a><br>${address}</td></tr>
</table></td></tr></table></body></html>`;
}
Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  const sb = service();
  if (req.method === 'GET') {
    const url = new URL(req.url), action = url.searchParams.get('action'), value = url.searchParams.get('token');
    if (!value || !['confirm', 'unsubscribe'].includes(action ?? '')) return redirect('invalid');
    if (action === 'confirm') {
      const hash = await sha256(value);
      const { data: subscriber } = await hub(sb).from('brief_subscribers').select('id,status').eq('confirmation_hash', hash).maybeSingle();
      if (subscriber?.status === 'active') return redirect('confirmed');
      if (subscriber?.status !== 'pending') return redirect('unavailable');
      const { data } = await hub(sb).from('brief_subscribers').update({ status: 'active', confirmed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', subscriber.id).eq('status', 'pending').select('id').maybeSingle();
      return redirect(data ? 'confirmed' : 'unavailable');
    }
    // Compatibility for older issues. New issues ask the reader to confirm on the hub first.
    const { data } = await hub(sb).from('brief_subscribers').update({ status: 'unsubscribed', updated_at: new Date().toISOString() }).eq('unsubscribe_token', value).select('id').maybeSingle();
    return redirect(data ? 'unsubscribed' : 'unavailable');
  }
  if (req.method !== 'POST') return fail('method', 'POST required', 405);
  const body = await req.json().catch(() => ({}));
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
  const { data: existing } = await hub(sb).from('brief_subscribers').select('status').eq('email', email).maybeSingle();
  if (existing?.status === 'active') return json({ ok: true }); // do not disclose account membership
  const confirm = token(), unsubscribe = token();
  const { error } = await hub(sb).from('brief_subscribers').upsert({ email, topics, frequency, status: 'pending', confirmation_hash: await sha256(confirm), unsubscribe_token: unsubscribe, updated_at: new Date().toISOString() }, { onConflict: 'email' });
  if (error) return fail('database', 'Signup temporarily unavailable', 503);
  const confirmUrl = endpoint(confirm);
  const sent = await sendEmail(email, 'Confirm your Calloway Brief subscription', `Thanks for signing up for The Calloway Brief.\n\nConfirm your subscription: ${confirmUrl}\n\nYou chose ${frequency} updates about ${topics.join(', ')}. You can unsubscribe from any issue.\n\nIf you did not request this, ignore this email.\n\nCalloway County Transparency Hub · ${SITE}\n${Deno.env.get('BRIEF_POSTAL_ADDRESS') ?? ''}`, { html: confirmationHtml(confirmUrl, frequency, topics) });
  if (!sent) return fail('email', 'Confirmation email could not be sent. Please try again later.', 503);
  return json({ ok: true });
});
