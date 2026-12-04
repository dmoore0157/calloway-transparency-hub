/**
 * The hub team submits residents' reports on the Road Department's web form without retyping them. The form carries Google
 * reCAPTCHA and honeypot fields, which exist to stop automated submissions, so no server or bot submits it. Instead:
 *   1. Admin → Tickets → "Send to county" asks admin-action for the ticket's packet (the form's fields, in its order) and
 *      opens the county's page with the packet encoded after the # in the URL. A fragment never leaves the browser.
 *   2. On the county's page the editor taps the "Fill county form" bookmark, which loads public/county-fill.js from this
 *      site. It types the fields in and stops. The editor reads the form and presses Submit Concern.
 *   3. The banner's link brings the editor back to Admin → Tickets?sent=ID, where one tap records the hand-off publicly.
 */
export type CountyPacket = { id: string; form_url: string; shared: boolean; already_submitted: string | null; fields: Record<string, string> };

const base64url = (s: string) => { const bytes = new TextEncoder().encode(s); let bin = ''; bytes.forEach((b) => { bin += String.fromCharCode(b); }); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };

/** Where this site serves the fill script and where the county page links back to. */
export const siteRoot = () => window.location.origin + import.meta.env.BASE_URL;
export const fillScriptUrl = () => siteRoot() + 'county-fill.js';
export const backUrl = (ticketId: string) => `${siteRoot()}admin/tickets?sent=${encodeURIComponent(ticketId)}`;

/** The county's form URL carrying the packet in its fragment. */
export function countyFormLink(p: CountyPacket) {
  return `${p.form_url}#hub=${base64url(JSON.stringify({ id: p.id, back: backUrl(p.id), fields: p.fields }))}`;
}

/** The bookmarklet: a tiny loader, so the fill script can be updated here without anyone re-saving the bookmark. */
export function bookmarklet() {
  const src = fillScriptUrl(); const host = new URL(src).host;
  const code = `(function(){var s=document.createElement('script');s.src=${JSON.stringify(src)}+'?'+Date.now();s.onerror=function(){alert('Could not load the hub helper from ${host}. Check the connection, then try again.')};document.body.appendChild(s)})()`;
  return 'javascript:' + encodeURIComponent(code);
}
