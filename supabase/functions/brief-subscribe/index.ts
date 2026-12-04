import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { service, hub, preflight, fail, json, sha256, ipOf, underLimit, sendEmail, str } from './common.ts';

const SITE = Deno.env.get('SITE_URL') ?? 'https://opencalloway.org';
const endpoint = (action: string, token: string) => `${Deno.env.get('SUPABASE_URL')}/functions/v1/brief-subscribe?action=${action}&token=${encodeURIComponent(token)}`;
const token = () => crypto.randomUUID() + crypto.randomUUID();
const page = (title: string, copy: string) => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font:16px system-ui;background:#18243c;color:#fff;max-width:36rem;margin:12vh auto;padding:1rem"><h1>${title}</h1><p>${copy}</p><a style="color:#5ed8c4" href="${SITE}/brief">Return to the Calloway Brief</a></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  const sb = service();
  if (req.method === 'GET') {
    const url = new URL(req.url), action = url.searchParams.get('action'), value = url.searchParams.get('token');
    if (!value || !['confirm', 'unsubscribe'].includes(action ?? '')) return page('Invalid link', 'This link is incomplete.');
    const hash = await sha256(value);
    if (action === 'confirm') {
      const { data } = await hub(sb).from('brief_subscribers').update({ status: 'active', confirmed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('confirmation_hash', hash).eq('status', 'pending').select('id').maybeSingle();
      return data ? page('You’re subscribed', 'Your email is confirmed. Look for the next Calloway Brief.') : page('Link unavailable', 'This confirmation link has expired or was already used.');
    }
    const { data } = await hub(sb).from('brief_subscribers').update({ status: 'unsubscribed', updated_at: new Date().toISOString() }).eq('unsubscribe_token', value).select('id').maybeSingle();
    return data ? page('Unsubscribed', 'You will no longer receive the Calloway Brief.') : page('Link unavailable', 'This unsubscribe link is not valid.');
  }
  if (req.method !== 'POST') return fail('method', 'POST required', 405);
  if (!Deno.env.get('RESEND_API_KEY') || !Deno.env.get('EMAIL_FROM')) return fail('unavailable', 'Newsletter signup is not configured yet', 503);
  const body = await req.json().catch(() => ({}));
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
  const sent = await sendEmail(email, 'Confirm your Calloway Brief subscription', `Thanks for signing up. Confirm your subscription: ${endpoint('confirm', confirm)}\n\nIf you did not request this, you can ignore this email.\n\nOpen Calloway · ${SITE}`);
  if (!sent) return fail('email', 'Confirmation email could not be sent. Please try again later.', 503);
  return json({ ok: true });
});
