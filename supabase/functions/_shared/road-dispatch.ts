export type Agency = 'county' | 'city_murray';
export function validAgencyRecipient(agency: Agency, recipient: string) {
  return agency === 'county' ? /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@callowaycountyky\.gov$/i.test(recipient) :
    recipient.toLowerCase() === 'fortis_streetcomplaint@murrayky.gov';
}
export function roadReplyAddress(id: string, domain: string): string | null {
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(domain) || !/^CT-\d{4}-\d{4,}$/.test(id)) return null;
  return `roads+${id.toLowerCase()}@${domain.toLowerCase()}`;
}
export function dispatchKey(id: string, agency: Agency) { return `road-${id}-${agency}`; }
export function districtLabel(id: number | null) {
  // The district number is stable across terms; avoid hard-coded officeholders in outgoing handoffs.
  return id && [1,2,3,4].includes(id) ? `District ${id}` : 'Unknown/Not Sure';
}
export type Delivery = { id?: string; error?: string; rejected?: boolean };
export async function agencyEmail(fetcher: typeof fetch, key: string, apiKey: string, message: Record<string, unknown>): Promise<Delivery> {
  try {
    const r = await fetcher('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify(message), signal: AbortSignal.timeout(20000) });
    if (!r.ok) return { error: `provider_${r.status}`, rejected: [400,401,403,422].includes(r.status) };
    const data = await r.json();
    return typeof data?.id === 'string' && data.id.trim() ? { id: data.id } : { error: 'provider_missing_id' };
  } catch { return { error: 'provider_outcome_unknown' }; }
}
