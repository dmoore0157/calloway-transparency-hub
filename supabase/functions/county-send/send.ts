import { validAgencyRecipient, roadReplyAddress, dispatchKey, type Delivery } from '../_shared/road-dispatch.ts';
// Admin -> Tickets -> "Send to county": emails one existing report to the Road Department from the ticket's own reply
// address, so the agency's reply reaches road-replies and the reporter. submit-ticket does the same for a new report.
// No Deno or database imports: the caller passes its dependencies in, and scripts/test-county-send.mjs tests it offline.

export type SendTicket = { id: string; status: string; severity: string; description: string; location_text: string; road_name: string | null; district_id: number | null; maintainer: string; submitted_to_county_at: string | null };
export type SendContact = { first_name: string; last_name: string; phone: string; email: string; home_address: string; email_opt_in: boolean; share_with_county: boolean };
export type SendConfig = { roadDeptEmail: string; replyDomain: string; resendKey: string; emailFrom: string; siteUrl: string };
export type Dispatch = { id: string; state: string };

export const countyReplyAddress = roadReplyAddress;

/** Names of settings that are blank or unusable. Values are never returned. */
export function missingSettings(c: SendConfig): string[] {
  const out: string[] = [];
  // The report carries a resident's contact details, so it only ever goes to the county's own mail domain.
  if (!validAgencyRecipient('county', c.roadDeptEmail)) out.push('ROAD_DEPT_EMAIL');
  if (!countyReplyAddress('CT-2026-0001', c.replyDomain)) out.push('ROAD_REPLY_DOMAIN');
  if (!c.resendKey) out.push('RESEND_API_KEY');
  if (!c.emailFrom) out.push('EMAIL_FROM');
  return out;
}

/** Why this ticket must not be emailed, or null when it may be. */
export function blockReason(t: SendTicket, c: SendContact | null, mappedMaintainer: string | null, prior: Dispatch | null): string | null {
  if (t.maintainer !== 'county') return 'Only reports on county-maintained roads go to the Road Department';
  if (mappedMaintainer !== 'county') return 'The road map does not confirm that the county maintains the road at this pin';
  if (t.status.startsWith('closed') || t.status === 'fixed') return 'This ticket is closed';
  if (!c?.share_with_county) return 'The resident did not authorize sharing this report and their contact details';
  if (prior?.state === 'pending' || prior?.state === 'failed') return 'An earlier send did not finish. Check the email provider before sending again';
  if (prior) return 'This report was already emailed to the Road Department';
  if (t.submitted_to_county_at) return 'This report was already marked as sent to the county';
  return null;
}

export function countyMessage(t: SendTicket, c: SendContact, point: { lat: number; lng: number } | null, labels: { magistrate: string; severity: string }, siteUrl: string) {
  const url = `${siteUrl}/roads/tickets/${t.id}`;
  const gps = point ? `, GPS ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` : '';
  const fields = [
    ['Resident', `${c.first_name} ${c.last_name}`], ['Resident address', c.home_address], ['Phone', c.phone], ['Email', c.email], ['Magistrate', labels.magistrate],
    ['Location of the issue', `${t.location_text}${t.road_name ? ` (${t.road_name})` : ''}${gps}`], ['Description', t.description], ['Severity', labels.severity],
  ];
  return {
    subject: `Road concern ${t.id}: ${t.road_name ?? t.location_text}`.replace(/\s+/g, ' ').slice(0, 180),
    text: `Submitted through Open Calloway on behalf of ${c.first_name} ${c.last_name}, with their permission. Please reply to this message so the hub can relay updates to the resident.\n\n${fields.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nHub report: ${url}\n\nThis email is a submission, not an acknowledgement or agency tracking number.`,
  };
}

export function reporterMessage(t: SendTicket, siteUrl: string) {
  return {
    subject: `Your road report ${t.id} was sent to the County Road Department`,
    text: `We emailed your road report to the Calloway County Road Department.\n\nThis confirms sending only. The county has not confirmed it yet. When they reply, we will email you a summary.\n\nTrack it: ${siteUrl}/roads/tickets/${t.id}\n\nFor an emergency call 911.`,
  };
}

export type SendDeps = {
  /** Insert a new pending dispatch; never reopen an existing record. Returns null when another send holds it. */
  claim: (row: { ticket_id: string; recipient: string; reply_address: string }, prior: Dispatch | null) => Promise<string | null>;
  email: (m: { to: string; reply_to: string; subject: string; text: string; key: string }) => Promise<Delivery>;
  sent: (dispatchId: string, providerId: string) => Promise<string | null>;
  failed: (dispatchId: string, code: string) => Promise<void>;
  tellReporter: (to: string, subject: string, text: string) => Promise<boolean>;
};

export async function sendToCounty(t: SendTicket, c: SendContact, prior: Dispatch | null, point: { lat: number; lng: number } | null, labels: { magistrate: string; severity: string }, cfg: SendConfig, deps: SendDeps) {
  const blocked = blockReason(t, c, t.maintainer, prior);
  if (blocked || missingSettings(cfg).length) return { ok: false as const, code: 'validation', message: blocked ?? 'Agency email is not configured' };
  const reply_address = countyReplyAddress(t.id, cfg.replyDomain)!;
  const dispatchId = await deps.claim({ ticket_id: t.id, recipient: cfg.roadDeptEmail, reply_address }, prior);
  if (!dispatchId) return { ok: false as const, code: 'conflict', message: 'Another send of this report is in progress or done' };
  const m = countyMessage(t, c, point, labels, cfg.siteUrl);
  const r: Delivery = await deps.email({ to: cfg.roadDeptEmail, reply_to: reply_address, ...m, key: dispatchKey(t.id, 'county') }).catch(() => ({ error: 'provider_outcome_unknown' }));
  if (!r.id) {
    if (r.rejected) await deps.failed(dispatchId, r.error ?? 'rejected').catch(() => undefined);
    return { ok: false as const, code: 'email', message: r.rejected ? 'The provider rejected the email. Reconcile the dispatch before another attempt.' : 'Email delivery is uncertain. Check the provider; do not resend.' };
  }
  // The county has the report from here on: a bookkeeping problem is reported as a warning, never as a failed send.
  const warning = await deps.sent(dispatchId, r.id).catch(() => "The provider accepted the email, but recording failed. Do not resend.");
  let reporter: 'notified' | 'not_opted_in' | 'failed' = 'not_opted_in';
  if (c.email_opt_in && c.email) { const n = reporterMessage(t, cfg.siteUrl); reporter = (await deps.tellReporter(c.email, n.subject, n.text).catch(() => false)) ? 'notified' : 'failed'; }
  return { ok: true as const, recipient: cfg.roadDeptEmail, reply_address, reporter, warning };
}
