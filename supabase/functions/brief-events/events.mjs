// Turns an email provider webhook event into a subscriber change. No Deno APIs: tested by scripts/test-brief.mjs.
// Kept identical in brief-events and road-replies: the provider plan allows one webhook endpoint, so these events
// reach whichever function that endpoint points to. Edit brief-events/events.mjs and copy it to road-replies.
const clean = (value, max = 300) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const addresses = (to) => (Array.isArray(to) ? to : [to]).map((v) => String(v ?? '').trim().toLowerCase())
  // "Name <a@b.c>" or a bare address
  .map((v) => v.match(/<([^<>\s]+@[^<>\s]+)>\s*$/)?.[1] ?? v).filter((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v));

/**
 * @returns {null | { status: 'bounced' | 'complained', reason: string, emails: string[], emailId: string | null }}
 * Only a permanent bounce, a provider suppression or a spam complaint changes a subscriber. A temporary bounce
 * (full mailbox, greylisting) is retried by the provider and is ignored here.
 */
export function classifyEvent(event) {
  const data = event?.data ?? {}, emails = addresses(data.to), emailId = typeof data.email_id === 'string' ? data.email_id : null;
  if (!emails.length) return null;
  if (event.type === 'email.complained') return { status: 'complained', reason: 'Marked as spam', emails, emailId };
  if (event.type === 'email.suppressed') return { status: 'bounced', reason: clean(data.suppressed?.message ?? data.bounce?.message) || 'On the provider suppression list', emails, emailId };
  if (event.type === 'email.bounced') {
    if (String(data.bounce?.type ?? '').toLowerCase() !== 'permanent') return null;
    return { status: 'bounced', reason: clean([data.bounce?.subType, data.bounce?.message].filter(Boolean).join(': ')) || 'Permanent bounce', emails, emailId };
  }
  return null;
}

/**
 * Applies a change from classifyEvent. `table` returns a query builder for a hub table.
 * A complaint is final. A bounce never overrides a complaint or an unsubscribe.
 * @returns {Promise<{ updated: number, error?: string }>}
 */
export async function applyBriefChange(table, change, now = new Date().toISOString()) {
  const from = change.status === 'complained' ? ['pending', 'active', 'unsubscribed', 'bounced'] : ['pending', 'active'];
  const { data, error } = await table('brief_subscribers')
    .update({ status: change.status, suppressed_at: now, suppressed_reason: change.reason, updated_at: now })
    .in('email', change.emails).in('status', from).select('id');
  if (error) return { updated: 0, error: error.message };
  if (change.emailId) await table('brief_deliveries').update({ error: change.status }).eq('provider_id', change.emailId);
  return { updated: data?.length ?? 0 };
}
