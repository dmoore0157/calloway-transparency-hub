import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { service, hub, json, fail, preflight, requireAdmin, audit, str, sendEmail, MAGISTRATES, COUNTY_SEVERITIES, SITE_URL } from './common.ts';
import { blockReason, countyReplyAddress, missingSettings, sendToCounty, type Dispatch, type SendContact, type SendTicket } from './send.ts';

// The Road Department's public inbox, where the county's own road concern form delivers. ROAD_DEPT_EMAIL overrides it.
const ROAD_DEPT_INBOX = 'ccrd@callowaycountyky.gov';

Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  if (req.method !== 'POST') return fail('method', 'POST only', 405);
  const sb = service(); const admin = await requireAdmin(req, sb); if (!admin) return fail('forbidden', 'Editors only', 403);
  let b: Record<string, unknown>; try { b = await req.json(); } catch { return fail('bad_json', 'Body must be JSON'); }
  const action = str(b.action, 40); const who = admin.email;

  // Email an existing report to the Road Department (send.ts). county_email_check shows where it would go; county_email sends it.
  if (action === 'county_email_check' || action === 'county_email') {
    const id = str(b.ticket_id, 40);
    const { data: t, error: te } = await hub(sb).from('tickets').select('id, status, severity, description, location_text, road_name, district_id, maintainer, submitted_to_county_at').eq('id', id).maybeSingle();
    if (te) return fail('db', te.message, 500);
    if (!t) return fail('not_found', 'No ticket', 404);
    const { data: c, error: ce } = await hub(sb).from('ticket_contacts').select('first_name, last_name, phone, email, home_address, email_opt_in, share_with_county').eq('ticket_id', id).maybeSingle();
    if (ce) return fail('db', ce.message, 500);
    const { data: prior, error: pe } = await hub(sb).from('road_agency_dispatches').select('id, state').eq('ticket_id', id).eq('agency', 'county').eq('channel', 'email').maybeSingle();
    if (pe) return fail('db', pe.message, 500);
    const { data: pt } = await sb.from('tickets_public').select('lat, lng').eq('id', id).maybeSingle();
    const point = pt ? { lat: Number(pt.lat), lng: Number(pt.lng) } : null;
    const { data: roads } = point ? await hub(sb).rpc('nearest_road', { ...point, meters: 40 }) : { data: null };
    const cfg = { roadDeptEmail: (Deno.env.get('ROAD_DEPT_EMAIL') || ROAD_DEPT_INBOX).trim(), replyDomain: (Deno.env.get('ROAD_REPLY_DOMAIN') ?? '').trim(), resendKey: Deno.env.get('RESEND_API_KEY') ?? '', emailFrom: Deno.env.get('EMAIL_FROM') ?? '', siteUrl: SITE_URL };
    const missing = missingSettings(cfg);
    const blocked = blockReason(t as SendTicket, c as SendContact | null, roads?.[0]?.maintainer ?? null, prior as Dispatch | null);
    if (action === 'county_email_check') return json({ id, missing, blocked, recipient: missing.includes('ROAD_DEPT_EMAIL') ? null : cfg.roadDeptEmail, reply_address: countyReplyAddress(id, cfg.replyDomain), reporter_notice: Boolean(c?.email_opt_in && c?.email) });
    if (blocked) return fail('validation', blocked);
    if (missing.length) return fail('config', `Not set up yet: ${missing.join(', ')}`, 503);
    const now = () => new Date().toISOString();
    const result = await sendToCounty(t as SendTicket, c as SendContact, prior as Dispatch | null, point, { magistrate: t.district_id ? MAGISTRATES[t.district_id as number] : 'Unknown/Not Sure', severity: COUNTY_SEVERITIES[t.severity as string] ?? String(t.severity) }, cfg, {
      claim: async (row, before) => {
        const q = before
          ? hub(sb).from('road_agency_dispatches').update({ ...row, state: 'pending', error_code: null }).eq('id', before.id).eq('state', 'failed')
          : hub(sb).from('road_agency_dispatches').insert({ ...row, agency: 'county', channel: 'email' });
        const { data } = await q.select('id'); return data?.[0]?.id ?? null;
      },
      email: async (m) => {
        try {
          const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${cfg.resendKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': m.key }, body: JSON.stringify({ from: cfg.emailFrom, to: m.to, reply_to: m.reply_to, subject: m.subject, text: m.text }), signal: AbortSignal.timeout(20000) });
          const d = r.ok ? await r.json() : null; return d?.id ? { id: String(d.id) } : { error: `provider_${r.status}` };
        } catch { return { error: 'provider_unreachable' }; }
      },
      sent: async (dispatchId, providerId) => {
        const errors: string[] = []; const check = (e: { message: string } | null) => { if (e) errors.push(e.message); };
        check((await hub(sb).from('road_agency_dispatches').update({ state: 'sent', sent_at: now(), provider_message_id: providerId }).eq('id', dispatchId)).error);
        check((await hub(sb).from('tickets').update({ submitted_to_county_at: now() }).eq('id', id)).error);
        if (t.status === 'reported') check((await hub(sb).rpc('set_ticket_status', { p_ticket: id, p_status: 'submitted_to_county', p_actor: 'admin', p_note: 'Emailed to the County Road Department; receipt not yet confirmed' })).error);
        else check((await hub(sb).from('ticket_events').insert({ ticket_id: id, actor: 'admin', kind: 'submitted', note: 'Emailed to the County Road Department; receipt not yet confirmed' })).error);
        if (errors.length) console.error('County email sent but not fully recorded:', id, errors.join('; '));
        return errors.length ? 'The email went out, but the ticket was not fully updated. Do not send it again' : null;
      },
      failed: async (dispatchId, code) => { console.error('County email failed:', id, code); await hub(sb).from('road_agency_dispatches').update({ state: 'failed', error_code: str(code, 80) }).eq('id', dispatchId); },
      tellReporter: (to, subject, text) => sendEmail(to, subject, text).catch(() => false),
    });
    if (!result.ok) return fail(result.code, result.message, result.code === 'conflict' ? 409 : 502);
    await audit(sb, who, action, id, null, { reporter: result.reporter, warning: result.warning });
    return json(result);
  }
  return fail('action', 'Unknown action');
});
