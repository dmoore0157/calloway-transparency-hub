import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { Webhook } from 'npm:svix@1';
import { service, hub } from './common.ts';
import { classifyEvent, applyBriefChange } from './events.mjs';

const ok = (body: Record<string, unknown> = {}) => new Response(JSON.stringify({ ok: true, ...body }), { headers: { 'Content-Type': 'application/json' } });
const fail = (code: number) => new Response('Invalid request', { status: code });

// Signed Resend webhook for email.bounced, email.complained and email.suppressed, for an account whose plan allows a
// second webhook endpoint. On the one-endpoint plan these events arrive at road-replies, which applies the same rules.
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
  const sb = service();
  const result = await applyBriefChange((name: string) => hub(sb).from(name), change);
  if (result.error) { console.error('brief-events update failed:', result.error); return fail(500); } // the provider retries
  if (result.updated) console.log('brief-events:', change.status, result.updated);
  return ok({ updated: result.updated });
});
