import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { COUNTY_FORM_URL, MAGISTRATES, COUNTY_SEVERITIES, SITE_URL, service, hub, json, fail, preflight, sha256, ipOf, underLimit, verifyCaptcha, str, sendEmail } from './common.ts';
import { CITY_FORM_URL, CITY_STREET_EMAIL, cityPdf, dispatchAgency, replyAddress } from './agency.ts';

const CATEGORIES = ['pothole', 'washout', 'drainage', 'downed_tree', 'sign', 'bridge', 'gravel_grading', 'vegetation', 'other'];
const SEVERITIES = COUNTY_SEVERITIES;
const MAINTAINERS = ['county', 'state', 'city_murray', 'private', 'unknown'];
const FORM_URL = COUNTY_FORM_URL;
// Reports on county roads are emailed to the Road Department as they come in. The default is the public inbox where the
// county's own road concern form delivers; ROAD_DEPT_EMAIL overrides it. A send also requires verified road ownership,
// explicit consent, and a working inbound reply domain. Otherwise the hand-off packet lists the county's form fields.
const ROAD_DEPT_EMAIL = (Deno.env.get('ROAD_DEPT_EMAIL') || 'ccrd@callowaycountyky.gov').trim();
// Enable only after the inbound subdomain and signed webhook are verified end to end.
const ROAD_REPLY_DOMAIN = Deno.env.get('ROAD_REPLY_DOMAIN') ?? '';
// City streets go to the address on the City's own complaint form. CITY_ROAD_EMAIL_ENABLED=false turns that off.
const CITY_ROAD_EMAIL_ENABLED = Deno.env.get('CITY_ROAD_EMAIL_ENABLED') !== 'false';
const SITE = SITE_URL;
// Calloway County bounding box with a margin
const inCounty = (lat: number, lng: number) => lat > 36.40 && lat < 36.85 && lng > -88.60 && lng < -87.90;

Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  if (req.method !== 'POST') return fail('method', 'POST only', 405);
  let b: Record<string, unknown>; try { b = await req.json(); } catch { return fail('bad_json', 'Body must be JSON'); }
  if (str(b.website)) return fail('spam', 'Rejected'); // honeypot
  const sb = service(); const ip = ipOf(req); const ipHash = await sha256(ip); const device = str(b.device_token, 80);
  if (!device) return fail('device', 'Missing device token');
  if (!(await verifyCaptcha(str(b.turnstile_token, 4000), ip))) return fail('captcha', 'Captcha check failed');
  if (!(await underLimit(sb, `ticket:ip:${ipHash}`, 10)) || !(await underLimit(sb, `ticket:dev:${await sha256(device)}`, 3))) return fail('rate_limited', 'Too many reports today from this device or network. Call the Road Department at (270) 753-4846 for anything urgent.', 429);

  const category = str(b.category, 40); const severity = str(b.severity, 20); const description = str(b.description, 2000); const location_text = str(b.location_text, 300); const road_name = str(b.road_name, 120) || null; const maintainer = MAINTAINERS.includes(str(b.maintainer)) ? str(b.maintainer) : 'unknown';
  const loc = (b.location ?? {}) as { lat?: number; lng?: number }; const lat = Number(loc.lat), lng = Number(loc.lng);
  if (!CATEGORIES.includes(category)) return fail('validation', 'Pick a problem type');
  if (!SEVERITIES[severity]) return fail('validation', 'Pick a severity');
  if (description.length < 10) return fail('validation', 'Describe the problem in at least 10 characters');
  if (location_text.length < 3) return fail('validation', 'Describe the location');
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !inCounty(lat, lng)) return fail('validation', 'Place the pin inside Calloway County');
  const c = (b.contact ?? {}) as Record<string, unknown>; const contact = { first_name: str(c.first_name, 80), last_name: str(c.last_name, 80), phone: str(c.phone, 40), email: str(c.email, 160), home_address: str(c.home_address, 240), email_opt_in: c.email_opt_in !== false, share_with_county: c.share_with_county === true };
  if (!contact.first_name || !contact.last_name || !contact.phone || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact.email) || !contact.home_address) return fail('validation', 'Enter your name, phone, email and contact address. The issue location is entered separately; contact details stay private.');
  const districtHint = Number(b.district_hint); const district_id = MAGISTRATES[districtHint] ? districtHint : null;

  // duplicate check
  const { data: near } = await sb.rpc('nearby_tickets', { lat, lng, meters: 75, days: 90 });
  const dups = ((near ?? []) as { id: string; category: string }[]).filter((t) => t.category === category);
  if (dups.length && b.confirm_not_duplicate !== true) return json({ error: { code: 'possible_duplicate', message: 'A similar problem was reported nearby. Confirm it is different, or add to the existing ticket.' }, possible_duplicates: dups }, 409);

  const secret = crypto.randomUUID().replace(/-/g, '');
  const { data: t, error } = await hub(sb).from('tickets').insert({ category, severity, description, location: `SRID=4326;POINT(${lng} ${lat})`, location_text, road_name, maintainer, district_id, reporter_token_hash: await sha256(secret), ip_hash: ipHash }).select('id, status, maintainer, district_id, road_name').single();
  if (error || !t) return fail('db', error?.message ?? 'Could not save', 500);
  await hub(sb).from('ticket_contacts').insert({ ticket_id: t.id, ...contact });
  const { data: ev } = await hub(sb).from('ticket_events').insert({ ticket_id: t.id, actor: 'reporter', kind: 'created' }).select('id').single();
  const photoIds = Array.isArray(b.photo_ids) ? (b.photo_ids as unknown[]).filter((x) => typeof x === 'string').slice(0, 4) : [];
  if (photoIds.length) await hub(sb).from('ticket_photos').update({ ticket_id: t.id, event_id: ev?.id ?? null }).in('id', photoIds).is('ticket_id', null);

  const magistrate = t.district_id ? MAGISTRATES[t.district_id as number] : 'Unknown/Not Sure';
  // The client's maintainer chip is advisory. Dispatch only when the server's
  // road geometry agrees with the stored ticket and the resident authorized it.
  const { data: roadMatches } = await hub(sb).rpc('nearest_road', { lat, lng, meters: 40 });
  const verifiedMaintainer = roadMatches?.[0]?.maintainer;
  const agency = verifiedMaintainer === t.maintainer ? dispatchAgency(verifiedMaintainer, contact.share_with_county) : null;
  const formUrl = verifiedMaintainer === t.maintainer ? (t.maintainer === 'city_murray' ? CITY_FORM_URL : t.maintainer === 'county' ? FORM_URL : '') : '';
  const fields = [
    { label: 'Resident Information – First', value: contact.first_name }, { label: 'Resident Information – Last', value: contact.last_name },
    { label: 'Your Street Address, City, State, Zip', value: contact.home_address }, { label: 'Phone Number', value: contact.phone }, { label: 'Email', value: contact.email },
    { label: 'Magistrate (if known)', value: magistrate },
    { label: 'Exact location of the issue', value: `${location_text}${road_name ? ` (${road_name})` : ''} — GPS ${lat.toFixed(5)}, ${lng.toFixed(5)}. Public ticket ${t.id} at ${SITE}/roads/tickets/${t.id}` },
    { label: 'Description of the concern', value: description }, { label: 'Severity Level', value: SEVERITIES[severity] },
  ];
  const clipboard_text = fields.map((f) => `${f.label}: ${f.value}`).join('\n');
  const mailto = `mailto:?subject=${encodeURIComponent(`Road concern ${t.id}: ${location_text}`)}&body=${encodeURIComponent(clipboard_text)}`;
  const recipient = agency === 'county' ? ROAD_DEPT_EMAIL : agency === 'city_murray' && CITY_ROAD_EMAIL_ENABLED ? CITY_STREET_EMAIL : '';
  const replyTo = replyAddress(t.id, ROAD_REPLY_DOMAIN);
  let sentToAgency = false;
  if (agency && recipient && replyTo && Deno.env.get('RESEND_API_KEY') && Deno.env.get('EMAIL_FROM')) {
    const { data: dispatch, error: dispatchError } = await hub(sb).from('road_agency_dispatches').insert({ ticket_id: t.id, agency, channel: 'email', recipient, reply_address: replyTo }).select('id').single();
    if (!dispatchError && dispatch) {
      try {
        const pdf = agency === 'city_murray' ? await cityPdf({ name: `${contact.first_name} ${contact.last_name}`, address: contact.home_address, phone: contact.phone, location: `${road_name ? `${road_name}: ` : ''}${location_text}`, description, category }) : null;
        const body = `Submitted on behalf of ${contact.first_name} ${contact.last_name}, with their permission. Please reply to this message so the hub can relay updates to the resident.\n\n${clipboard_text}\n\nHub report: ${SITE}/roads/tickets/${t.id}\n\nThis email is a submission, not an acknowledgement or agency tracking number.`;
        const response = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json', 'Idempotency-Key': `road-${t.id}-${agency}` }, body: JSON.stringify({ from: Deno.env.get('EMAIL_FROM'), to: recipient, reply_to: replyTo, subject: `Road concern ${t.id}: ${location_text}`, text: body, attachments: pdf ? [{ filename: `Murray-street-complaint-${t.id}.pdf`, content: pdf }] : undefined }) });
        const delivery = response.ok ? await response.json() : null;
        if (!response.ok || !delivery?.id) throw new Error(`provider_${response.status}`);
        sentToAgency = true;
        await hub(sb).from('road_agency_dispatches').update({ state: 'sent', sent_at: new Date().toISOString(), provider_message_id: delivery.id }).eq('id', dispatch.id);
        if (agency === 'county') {
          await hub(sb).from('tickets').update({ submitted_to_county_at: new Date().toISOString() }).eq('id', t.id);
          await hub(sb).rpc('set_ticket_status', { p_ticket: t.id, p_status: 'submitted_to_county', p_actor: 'system', p_note: 'Emailed to the County Road Department; receipt not yet confirmed' });
        }
        await hub(sb).from('ticket_events').insert({ ticket_id: t.id, actor: 'system', kind: 'submitted', note: `Emailed to the ${agency === 'county' ? 'County Road Department' : 'City of Murray Street Department'}; agency receipt not yet confirmed` });
      } catch (e) {
        console.error('Road dispatch failed:', e instanceof Error ? e.message : 'unknown');
        await hub(sb).from('road_agency_dispatches').update({ state: 'failed', error_code: e instanceof Error ? str(e.message, 80) : 'unknown' }).eq('id', dispatch.id);
      }
    }
  }
  const agencyName = agency === 'city_murray' ? 'City of Murray Street Department' : agency === 'county' ? 'County Road Department' : 'the road maintainer';
  if (contact.email_opt_in) await sendEmail(contact.email, `Your road report ${t.id} is posted`, `Thank you for reporting a road problem through the Calloway County Transparency Hub.\n\nTrack it: ${SITE}/roads/tickets/${t.id}\n\n${sentToAgency ? `We emailed your report to the ${agencyName}. This confirms sending only; we will relay any reply we receive.` : agency ? `We have your permission to send this to the ${agencyName}, but automatic submission is not currently available. You may use ${formUrl} yourself. The hub has not yet sent it.` : `No agency submission was made. ${formUrl ? `You may submit it yourself at ${formUrl}.` : 'Check the road maintainer before contacting an agency.'}`}\n\nFor an emergency call 911.`);
  return json({ id: t.id, reporter_secret: secret, status: sentToAgency && agency === 'county' ? 'submitted_to_county' : t.status, maintainer: t.maintainer, district: { id: t.district_id, magistrate: t.district_id ? MAGISTRATES[t.district_id as number].split(' - ')[1] : null }, handoff: { agency, agency_name: agencyName, form_url: formUrl, fields, clipboard_text, mailto, sent_to_agency: sentToAgency, sent_to_county: sentToAgency && agency === 'county' }, possible_duplicates: dups });
});
