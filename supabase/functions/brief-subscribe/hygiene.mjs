// Rules for unconfirmed signups, kept free of Deno APIs so scripts/test-brief.mjs can run them in Node.
export const REMIND_AFTER_HOURS = 48; // one reminder, two days after the confirmation email
export const REMIND_WINDOW_DAYS = 21; // never remind about a signup older than this
export const PURGE_AFTER_DAYS = 30;   // matches hub.purge_stale_brief_signups()
export const REMIND_BATCH = 40;       // per run; the provider allows about 100 messages a day
export const CONFIRMATIONS_PER_ADDRESS = 3; // confirmation emails to one address per day

/** Signups whose confirmation email went out inside this range are due their single reminder. */
export function reminderWindow(now = new Date()) {
  const t = now.getTime();
  return { from: new Date(t - REMIND_WINDOW_DAYS * 86400e3).toISOString(), to: new Date(t - REMIND_AFTER_HOURS * 3600e3).toISOString() };
}

/** What a repeat signup does for an address the hub already holds. */
export function signupPlan(existingStatus) {
  if (existingStatus === 'active') return 'none';      // already subscribed; do not disclose it
  if (existingStatus === 'complained') return 'none';  // marked us as spam; never email again
  return 'send';                                        // new, pending, unsubscribed or bounced: (re)send the confirmation
}
