import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.49.4';

export const service = (): SupabaseClient => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
export const hub = (sb: SupabaseClient) => sb.schema('hub');

const ORIGIN = Deno.env.get('ALLOWED_ORIGIN') ?? '*';
export const cors: Record<string, string> = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', Vary: 'Origin' };
export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
export const fail = (code: string, message: string, status = 400) => json({ error: { code, message } }, status);
export const preflight = (req: Request) => (req.method === 'OPTIONS' ? new Response('ok', { headers: cors }) : null);

export async function sha256(s: string): Promise<string> {
  const salt = Deno.env.get('TOKEN_HASH_SALT') ?? 'calloway-hub';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const ipOf = (req: Request) => (req.headers.get('x-forwarded-for') ?? req.headers.get('cf-connecting-ip') ?? 'unknown').split(',')[0].trim();

/** Sliding-window counter in hub.rate_limits. Returns true when under the limit. */
export async function underLimit(sb: SupabaseClient, bucket: string, limit: number, windowSeconds = 86400): Promise<boolean> {
  const windowStart = new Date(Math.floor(Date.now() / (windowSeconds * 1000)) * windowSeconds * 1000).toISOString();
  const { data } = await hub(sb).from('rate_limits').select('count').eq('bucket', bucket).eq('window_start', windowStart).maybeSingle();
  const count = (data?.count ?? 0) + 1;
  await hub(sb).from('rate_limits').upsert({ bucket, window_start: windowStart, count });
  return count <= limit;
}

/** Cloudflare Turnstile (or hCaptcha) check. Enforced only when a secret is configured. */
export async function verifyCaptcha(token: string | undefined, ip: string): Promise<boolean> {
  const secret = Deno.env.get('TURNSTILE_SECRET');
  if (!secret) return true;
  if (!token) return false;
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret, response: token, remoteip: ip }) });
  const j = await r.json().catch(() => ({ success: false }));
  return Boolean(j.success);
}

export async function requireAdmin(req: Request, sb: SupabaseClient): Promise<{ email: string; role: string } | null> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user?.email) return null;
  const { data: a } = await hub(sb).from('admins').select('email, role').ilike('email', data.user.email).maybeSingle();
  return a ? { email: a.email, role: a.role } : null;
}

export async function audit(sb: SupabaseClient, actor: string, action: string, target: string, before?: unknown, after?: unknown) {
  await hub(sb).from('audit_log').insert({ actor_email: actor, action, target, before: before ?? null, after: after ?? null });
}

export const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const hasUrl = (s: string) => /https?:\/\/|www\./i.test(s);
export const FLAGGED = /\b(fuck|shit|bitch|nigg|fag|retard)/i;

const escapeEmail = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const linkedBody = (body: string) => body.split(/(https:\/\/[^\s]+)/g).map((part) => part.startsWith('https://') ? `<a href="${escapeEmail(part)}" style="color:#174c55;text-decoration:underline">${escapeEmail(part)}</a>` : escapeEmail(part).replace(/\n/g, '<br>')).join('');
export function issueHtml(subject: string, body: string, site: string, address: string, unsubscribe: string, images: Record<string, unknown> = {}) {
  const art = (url: unknown, alt: string) => typeof url === 'string' && /^https:\/\//.test(url)
    ? `<div style="margin:16px 0 24px"><img src="${escapeEmail(url)}" alt="${escapeEmail(alt)}" width="536" style="width:100%;height:auto;border-radius:12px;display:block"><div style="font-size:11px;color:#566779;margin-top:6px">AI editorial illustration · symbolic, not a photo of an event</div></div>` : '';
  const heading = (label: string) => `<h2 style="font-size:20px;line-height:1.3;color:#174c55;margin:28px 0 12px">${label}</h2>`;
  const sections = linkedBody(body)
    .replace('RECENT REPORTING<br>', heading('Recent reporting'))
    .replace('ROAD REPORTS &amp; RESPONSES<br>', `${heading('Road reports and responses')}${art(images.roads, 'Illustration of road reports and public records')}`)
    .replace('FISCAL COURT: MINUTES &amp; VOTES<br>', `${heading('Fiscal Court: minutes and votes')}${art(images.meetings, 'Illustration of county meeting records and votes')}`)
    .replace('PLAN YOUR WEEK<br>', heading('Plan your week'))
    .replace('WEATHER<br>', heading('Weather'));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeEmail(subject)}</title></head>
<body style="margin:0;padding:0;background:#edf2f5;color:#18243c;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">Sourced local updates and a clearer week in Calloway County.</div>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#edf2f5"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:#18243c;padding:24px 32px;color:#fff"><div style="font-size:12px;font-weight:bold;letter-spacing:2px;color:#67d9c4">CALLOWAY COUNTY TRANSPARENCY HUB</div><div style="font-size:26px;line-height:1.2;font-weight:bold;margin-top:9px">The Calloway Brief</div><div style="font-size:13px;color:#c9d4e0;margin-top:5px">Local facts. Original sources. A clearer week.</div></td></tr>
<tr><td style="padding:32px"><div style="font-size:12px;font-weight:bold;letter-spacing:1.6px;color:#9b6409">YOUR LOCAL CIVIC EMAIL NEWSLETTER</div><h1 style="font-size:26px;line-height:1.25;margin:12px 0 22px;color:#18243c">${escapeEmail(subject)}</h1>${art(images.hero, 'Illustration of the week in Calloway County')}<div style="font-size:15px;line-height:1.65;overflow-wrap:anywhere">${sections}</div><p style="margin:26px 0 0"><a href="${escapeEmail(site)}/brief/" style="display:inline-block;background:#174c55;border-radius:8px;padding:13px 19px;color:#fff;font-size:15px;font-weight:bold;text-decoration:none">Explore Local News →</a></p></td></tr>
<tr><td style="padding:0 32px 20px;font-size:14px;line-height:1.55;color:#18243c"><strong>Know someone in Calloway County who'd want this?</strong> Forward this email. They can sign up free at <a href="${escapeEmail(site)}/brief/newsletter/" style="color:#174c55;font-weight:bold">opencalloway.org/brief</a>.</td></tr>
<tr><td style="padding:0 32px 28px"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#fff7e6;border-left:4px solid #e09a00;border-radius:10px"><tr><td style="padding:16px 18px;font-size:14px;line-height:1.55;color:#18243c"><strong>Keep the Brief and the hub free.</strong> There are no ads and no paywall. Readers cover the running costs: web addresses, the database and records requests. Gifts buy no say over what is published.<br><a href="${escapeEmail(site)}/support/" style="display:inline-block;margin-top:10px;color:#174c55;font-weight:bold">Support the hub →</a></td></tr></table></td></tr>
<tr><td style="padding:22px 32px;background:#f3f6f7;color:#566779;font-size:12px;line-height:1.6">The Calloway County Transparency Hub is independent and nonpartisan. Follow the original links to check each source.<br>${escapeEmail(address)}<br><a href="${escapeEmail(unsubscribe)}" style="color:#174c55">Unsubscribe</a> · <a href="${escapeEmail(site)}/brief/" style="color:#174c55">Visit the hub</a></td></tr>
</table></td></tr></table></body></html>`;
}

export async function sendEmail(to: string, subject: string, text: string, opts: { replyTo?: string; cc?: string } = {}) {
  const key = Deno.env.get('RESEND_API_KEY'); const from = Deno.env.get('EMAIL_FROM');
  if (!key || !from || !to) return false;
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to, subject, text, reply_to: opts.replyTo || undefined, cc: opts.cc || undefined }) });
  if (!r.ok) console.error('email to', to.replace(/^.*@/, '…@'), 'failed:', r.status);
  return r.ok;
}
