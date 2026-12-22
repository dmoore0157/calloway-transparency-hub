import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { Webhook } from 'npm:svix@1';
import { service, hub } from './common.ts';
import { classifyEvent } from './events.mjs';

const ok = (body: Record<string, unknown> = {}) => new Response(JSON.stringify({ ok: true, ...body }), { headers: { 'Content-Type': 'application/json' } });
const fail = (code: number) => new Response('Invalid request', { status: code });

// Signed Resend webhook for email.bounced, email.complained and email.suppressed.
// A permanent bounce or a spam complaint stops further newsletter mail to that address.
Deno.serve(async (req) => {
  if (req.method !== 'POST') return fail(405);
  const secret = Deno.env.get('RESEND_BRIEF_WEBHOOK_SECRET');
  if (!secret) return fail(503);
  const raw = await req.text();
  let event: { type?: string; data?: Record<string, unknown> };
  try {
    event = new Webhook(secret).verify(raw, {
      'svix-id': req.headers.get('svix-id') ?? '',
      'svix-timestamp': req.headers.get('svix-timestamp') ?? '',
      'svix-signature': req.headers.get('svix-signature') ?? '',
    }) as typeof event;
  } catch { return fail(401); }
  const change = classifyEvent(event);
  if (!change) return ok({ ignored: true });
  const sb = service(), now = new Date().toISOString();
  // A complaint is final. A bounce never overrides a complaint or an unsubscribe.
  const from = change.status === 'complained' ? ['pending', 'active', 'unsubscribed', 'bounced'] : ['pending', 'active'];
  const { data, error } = await hub(sb).from('brief_subscribers')
    .update({ status: change.status, suppressed_at: now, suppressed_reason: change.reason, updated_at: now })
    .in('email', change.emails).in('status', from).select('id');
  if (error) { console.error('brief-events update failed:', error.message); return fail(500); } // the provider retries
  if (change.emailId) await hub(sb).from('brief_deliveries').update({ error: change.status }).eq('provider_id', change.emailId);
  if (data?.length) console.log('brief-events:', change.status, data.length);
  return ok({ updated: data?.length ?? 0 });
});
