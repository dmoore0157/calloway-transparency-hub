// Optional alerts for the installable hub (Web Push). See supabase/migrations/0018_web_push.sql and src/lib/pwa.ts.
//
// Actions (POST JSON, no sign-in; verify_jwt is off):
//   key          -> the public VAPID key browsers subscribe with (the key pair is made on first use and kept in hub.push_keys)
//   subscribe    -> save this browser's delivery address, topics, and the road reports it proves it made (reporter secret)
//   status       -> topics and followed reports for an address
//   unsubscribe  -> delete an address
//   test         -> send one test alert to an address (5 a day)
//   run          -> find newly published records and ticket status changes and alert them once (pg_cron, every 5 min)
//   weather      -> alert each new National Weather Service warning, watch or advisory once (pg_cron, every minute)
//
// Alerts state what was posted and link to the hub's page for it. They are written from the records by fixed
// templates, the same way for every official, with no commentary.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import webpush from 'npm:web-push@3.6.7';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.49.4';
import { service, hub, json, fail, preflight, sha256, ipOf, underLimit, str, requireAdmin } from './common.ts';
import { AUDIENCES, customPayload, uuidValid } from './custom.ts';
import { calendarAlerts, storyAlert, briefAlert, briefLinkCorrection, weatherAlerts, DAY, type Alert } from './alerts.ts';

const SITE = (Deno.env.get('PUBLIC_SITE_URL') ?? 'https://opencalloway.org').replace(/\/$/, '');
const TOPICS = AUDIENCES;
// Browser push services. An address anywhere else is refused, so the hub never posts to arbitrary hosts.
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|android\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
const STATUS: Record<string, string> = {
  reported: 'Reported', submitted_to_county: 'Sent to county', acknowledged: 'Acknowledged', in_progress: 'In progress', fixed: 'Fixed',
  closed_not_county: 'Not a county road', closed_duplicate: 'Closed as a duplicate', closed_invalid: 'Closed',
};

type Sub = { endpoint: string; p256dh: string; auth: string };

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));

async function keys(sb: SupabaseClient): Promise<{ public_key: string; private_key: string }> {
  const { data } = await hub(sb).from('push_keys').select('public_key, private_key').eq('id', 1).maybeSingle();
  if (data) return data;
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const pub = new Uint8Array([4, ...fromB64url(jwk.x!), ...fromB64url(jwk.y!)]);
  await hub(sb).from('push_keys').upsert({ id: 1, public_key: b64url(pub), private_key: jwk.d! }, { onConflict: 'id', ignoreDuplicates: true });
  const { data: saved } = await hub(sb).from('push_keys').select('public_key, private_key').eq('id', 1).single();
  return saved!;
}

/** Send one payload to many addresses. Addresses the push service reports gone are deleted. */
async function deliver(sb: SupabaseClient, subs: Sub[], payload: { title: string; body: string; url: string; tag?: string }, opts: { ttl?: number; urgency?: 'normal' | 'high' } = {}) {
  if (!subs.length) return { delivered: 0, removed: 0 };
  const k = await keys(sb);
  webpush.setVapidDetails(`${SITE}/app`, k.public_key, k.private_key);
  const body = JSON.stringify({ ...payload, url: payload.url.startsWith('http') ? payload.url : SITE + payload.url });
  const ok: string[] = []; const gone: string[] = []; const failed: string[] = [];
  for (let i = 0; i < subs.length; i += 50) {
    const batch = subs.slice(i, i + 50);
    const results = await Promise.allSettled(batch.map((s) => webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: opts.ttl ?? 2 * 86400, urgency: opts.urgency ?? 'normal', timeout: 10000 })));
    results.forEach((r, j) => {
      const e = batch[j].endpoint;
      if (r.status === 'fulfilled') ok.push(e);
      else { const code = (r.reason as { statusCode?: number })?.statusCode; if (code === 404 || code === 410) gone.push(e); else { failed.push(e); console.error('push failed', code ?? String(r.reason).slice(0, 120)); } }
    });
  }
  if (ok.length) await hub(sb).from('push_subscriptions').update({ last_seen: new Date().toISOString(), failures: 0 }).in('endpoint', ok);
  if (gone.length) await hub(sb).from('push_subscriptions').delete().in('endpoint', gone);
  for (const e of failed) await hub(sb).rpc('push_failed', { p_endpoint: e }).then(() => undefined, () => undefined);
  return { delivered: ok.length, removed: gone.length };
}

async function getJson(url: string) {
  const r = await fetch(`${url}?t=${Date.now()}`, { headers: { 'User-Agent': 'CallowayHub-alerts' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${url} returned ${r.status}`);
  return r.json();
}
const day = (iso: string) => new Date(iso.length === 10 ? iso + 'T12:00:00-06:00' : iso);
const fmtDate = (iso: string) => day(iso).toLocaleDateString('en-US', { timeZone: 'America/Chicago', weekday: 'long', month: 'long', day: 'numeric' });
const fmtWhen = (iso: string) => day(iso).toLocaleString('en-US', { timeZone: 'America/Chicago', weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const bodyName = (kind: string) => (kind === 'fiscal_court' ? 'Fiscal Court' : kind.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));

/** Everything published that could be alerted, keyed so each is alerted once. */
async function published(sb: SupabaseClient): Promise<Alert[]> {
  const out: Alert[] = [];
  const now = Date.now();
  const [meetings, added] = await Promise.all([getJson(`${SITE}/data/meetings.json`), getJson(`${SITE}/data/calendar/added.json`)]);
  for (const m of meetings.meetings ?? []) {
    if (!m.minutes_url) continue;
    out.push({ key: `minutes:${m.id}`, topic: 'minutes', title: `Minutes posted: Fiscal Court, ${m.date_label}`, body: `The official minutes of the ${m.kind === 'special' ? 'special' : 'regular'} meeting are on the hub, with each motion and vote.`, url: `/decisions/meetings/${m.id}` });
  }
  for (const a of added.agendas ?? []) {
    if (!a.date || day(a.date).getTime() < now - 86400e3) continue;
    out.push({ key: `agenda:${a.date}:${a.kind}`, topic: 'meetings', title: `Agenda posted: ${bodyName(a.kind)}, ${fmtDate(a.date)}`, body: `The agenda for the ${fmtDate(a.date)} meeting is posted${a.source_label ? ` (source: ${a.source_label})` : ''}.`, url: '/decisions/calendar' });
  }
  for (const e of added.events ?? []) {
    if (e.kind !== 'public_meeting' || !e.start || day(e.start).getTime() < now) continue;
    if (!/special/i.test(`${e.title} ${e.description ?? ''}`)) continue;
    out.push({ key: `special:${e.id}`, topic: 'meetings', alsoTopics: ['calendar'], title: 'Special meeting called', body: `${e.title}: ${e.all_day ? fmtDate(e.start) : fmtWhen(e.start)}${e.location ? `, ${e.location}` : ''}.`, url: '/decisions/calendar' });
  }
  const { data: issues } = await hub(sb).from('brief_issues').select('id, subject, sent_at').eq('status', 'sent').gte('sent_at', new Date(now - 3 * 86400e3).toISOString());
  for (const i of issues ?? []) {
    out.push(briefAlert(i));
    if(Date.parse(i.sent_at)>=now-DAY){
      const {data:prior,error}=await hub(sb).from('push_log').select('url,delivered,created_at').eq('topic','brief').eq('ref',`brief:${i.id}`).order('created_at',{ascending:false}).limit(1).maybeSingle();
      if(!error&&prior){const correction=briefLinkCorrection(i,prior,now);if(correction)out.push(correction);}
    }
  }
  return out;
}

async function state(sb: SupabaseClient, k: string) { const { data } = await hub(sb).from('push_state').select('v').eq('k', k).maybeSingle(); return data?.v ?? null; }
async function setState(sb: SupabaseClient, k: string, v: string) { await hub(sb).from('push_state').upsert({ k, v }); }

/** Mark existing entries in batches without alerting them. Fail closed if the baseline cannot be saved. */
async function seedAlerts(sb: SupabaseClient, alerts: Alert[], flag: string) {
  for (let i = 0; i < alerts.length; i += 200) {
    const { error } = await hub(sb).from('push_seen').upsert(alerts.slice(i, i + 200).map((a) => ({ key: a.key })), { onConflict: 'key', ignoreDuplicates: true });
    if (error) throw error;
  }
  const { error } = await hub(sb).from('push_state').upsert({ k: flag, v: new Date().toISOString() });
  if (error) throw error;
}

async function newsAlerts(sb: SupabaseClient): Promise<Alert[]> {
  const initialized = await state(sb, 'news_baseline');
  const stories: Alert[] = [];
  for (let offset = 0; ; offset += 200) {
    let q = hub(sb).from('brief_stories').select('id,title,source,summary').eq('status', 'published').order('id');
    if (initialized) q = q.gte('reviewed_at', new Date(Date.now() - 3 * DAY).toISOString());
    const { data, error } = await q.range(offset, offset + 199);
    if (error) throw error;
    stories.push(...(data ?? []).map(storyAlert));
    if (!data || data.length < 200) break;
  }
  if (!initialized) { await seedAlerts(sb, stories, 'news_baseline'); return []; }
  return stories;
}

async function eventAlerts(sb: SupabaseClient): Promise<Alert[]> {
  const [county, added] = await Promise.all([getJson(`${SITE}/data/calendar/county.json`), getJson(`${SITE}/data/calendar/added.json`)]);
  if (!Array.isArray(county.events) || !county.events.length || !Array.isArray(added.events)) throw new Error('Calendar data unavailable');
  const { scheduled, reminders } = calendarAlerts(county.events, added.events, Date.now());
  // First run remembers existing schedule entries, but still allows upcoming reminders.
  if (!(await state(sb, 'calendar_baseline'))) { await seedAlerts(sb, scheduled, 'calendar_baseline'); return reminders; }
  return [...scheduled, ...reminders];
}

async function run(sb: SupabaseClient) {
  if (!(await underLimit(sb, 'push:run', 1, 60))) return { skipped: 'ran in the last minute' };
  const items = await published(sb);
  // A news or calendar feed failure must not stop existing Brief, minute or ticket notifications.
  for (const load of [newsAlerts, eventAlerts]) {
    try { items.push(...await load(sb)); }
    catch (e) { console.error('additional alerts unavailable', e instanceof Error ? e.message : String(e)); }
  }
  const { data: maxEv } = await hub(sb).from('ticket_events').select('id').order('id', { ascending: false }).limit(1).maybeSingle();
  // First run: remember what already exists, send nothing.
  if (!(await state(sb, 'baseline'))) {
    for (let i = 0; i < items.length; i += 200) await hub(sb).from('push_seen').upsert(items.slice(i, i + 200).map((x) => ({ key: x.key })), { ignoreDuplicates: true });
    await setState(sb, 'ticket_cursor', String(maxEv?.id ?? 0));
    await setState(sb, 'baseline', new Date().toISOString());
    return { baseline: items.length };
  }
  const report: Record<string, unknown>[] = [];
  // Look up only candidate keys, in bounded batches; unique inserts still protect concurrent runs.
  const known = new Set<string>();
  for (let i = 0; i < items.length; i += 100) {
    const { data, error } = await hub(sb).from('push_seen').select('key').in('key', items.slice(i, i + 100).map((a) => a.key));
    if (error) throw error;
    for (const row of data ?? []) known.add(row.key);
  }
  // Track topics of schedule notices sent this run to avoid a second immediate reminder to the same device.
  const justScheduled = new Map<string, string[]>();
  for (const a of items.filter((x) => !known.has(x.key))) {
    const { error } = await hub(sb).from('push_seen').insert({ key: a.key });
    if (error) continue; // another run claimed it
    const topics = [a.topic, ...(a.alsoTopics ?? [])];
    const { data: subs } = await hub(sb).from('push_subscriptions').select('endpoint, p256dh, auth, topics').overlaps('topics', topics);
    const previouslyNotified = a.scheduleKey ? justScheduled.get(a.scheduleKey) : undefined;
    const targets = (subs ?? []).filter((sub) => !previouslyNotified || !sub.topics.some((t: string) => previouslyNotified.includes(t)));
    const r = await deliver(sb, targets, { title: a.title, body: a.body, url: a.url, tag: a.tag ?? a.key });
    await hub(sb).from('push_log').insert({ topic: a.topic, ref: a.key, title: a.title, body: a.body, url: a.url, recipients: targets.length, ...r });
    report.push({ key: a.key, recipients: targets.length, ...r });
    if (a.topic === 'calendar' || a.key.startsWith('special:')) justScheduled.set(a.key, topics);
  }

  // Road reports: status changes and agency replies on tickets someone follows.
  const cursor = Number(await state(sb, 'ticket_cursor') ?? 0);
  const { data: evs } = await hub(sb).from('ticket_events').select('id, ticket_id, kind, from_status, to_status, published').gt('id', cursor).order('id').limit(500);
  for (const ev of evs ?? []) {
    let title = '', body = '';
    if (ev.kind === 'status_change' && ev.to_status) { title = `Road report ${ev.ticket_id}: ${STATUS[ev.to_status] ?? ev.to_status}`; body = ev.from_status ? `Status changed from ${STATUS[ev.from_status] ?? ev.from_status} to ${STATUS[ev.to_status] ?? ev.to_status}.` : `Status is now ${STATUS[ev.to_status] ?? ev.to_status}.`; }
    else if ((ev.kind === 'ai_agency_reply' || ev.kind === 'agency_reply') && ev.published !== false) { title = `Road report ${ev.ticket_id}: agency replied`; body = 'A summary of the reply is on the report page.'; }
    if (!title) continue;
    const { data: subs } = await hub(sb).from('push_subscriptions').select('endpoint, p256dh, auth').contains('tickets', [ev.ticket_id]);
    if (!subs?.length) continue;
    const r = await deliver(sb, subs, { title, body, url: `/roads/tickets/${ev.ticket_id}`, tag: `ticket:${ev.ticket_id}` });
    await hub(sb).from('push_log').insert({ topic: 'ticket', ref: `event:${ev.id}`, title, body, url: `/roads/tickets/${ev.ticket_id}`, recipients: subs.length, ...r });
    report.push({ event: ev.id, recipients: subs.length, ...r });
  }
  if (evs?.length) await setState(sb, 'ticket_cursor', String(evs[evs.length - 1].id));

  // Once a day: delete addresses that have neither been used nor reached an alert in 180 days.
  const lastClean = await state(sb, 'last_cleanup');
  if (!lastClean || Date.now() - Date.parse(lastClean) > 86400e3) {
    await hub(sb).from('push_subscriptions').delete().lt('last_seen', new Date(Date.now() - 180 * 86400e3).toISOString());
    await setState(sb, 'last_cleanup', new Date().toISOString());
  }
  return { sent: report };
}

// Same National Weather Service query as the Today page (supabase/functions/brief-weather), so the hub alerts what it shows.
const NWS_ALERTS = 'https://api.weather.gov/alerts/active?point=36.6103,-88.3148';
/** Weather alerts run on their own one-minute schedule so a warning is not held for the five-minute records check. */
async function runWeather(sb: SupabaseClient) {
  if (!(await underLimit(sb, 'push:weather', 1, 60))) return { skipped: 'ran in the last minute' };
  const r = await fetch(NWS_ALERTS, { headers: { 'User-Agent': Deno.env.get('NWS_USER_AGENT') ?? 'OpenCalloway/1.0 (weather@opencalloway.org)', Accept: 'application/geo+json' }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`NWS returned ${r.status}`);
  const features = (await r.json())?.features;
  if (!Array.isArray(features)) throw new Error('NWS alert list unavailable');
  const items = weatherAlerts(features.map((f: { properties?: unknown }) => f?.properties ?? {}), Date.now());
  if (!items.length) return { active: 0, sent: [] };
  const { data: seen, error } = await hub(sb).from('push_seen').select('key').in('key', items.map((a) => a.key));
  if (error) throw error;
  const known = new Set((seen ?? []).map((row) => row.key));
  const report: Record<string, unknown>[] = [];
  for (const a of items.filter((x) => !known.has(x.key))) {
    const { error: claimed } = await hub(sb).from('push_seen').insert({ key: a.key });
    if (claimed) continue; // another run claimed it
    const { data: subs } = await hub(sb).from('push_subscriptions').select('endpoint, p256dh, auth').contains('topics', ['weather']);
    const result = await deliver(sb, subs ?? [], { title: a.title, body: a.body, url: a.url, tag: a.key }, { ttl: a.ttl, urgency: a.urgency });
    await hub(sb).from('push_log').insert({ topic: a.topic, ref: a.key, title: a.title, body: a.body, url: a.url, recipients: subs?.length ?? 0, ...result });
    report.push({ key: a.key, recipients: subs?.length ?? 0, ...result });
  }
  return { active: items.length, sent: report };
}

function validSub(raw: unknown): Sub | null {
  const s = raw as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const endpoint = str(s?.endpoint, 1000); const p256dh = str(s?.keys?.p256dh, 200); const auth = str(s?.keys?.auth, 100);
  let host = '';
  try { const u = new URL(endpoint); if (u.protocol !== 'https:') return null; host = u.hostname; } catch { return null; }
  if (!PUSH_HOSTS.test(host) || !/^[A-Za-z0-9_-]{80,100}$/.test(p256dh) || !/^[A-Za-z0-9_-]{16,30}$/.test(auth)) return null;
  return { endpoint, p256dh, auth };
}

Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  if (req.method !== 'POST') return fail('method', 'POST only', 405);
  let b: Record<string, unknown>; try { b = await req.json(); } catch { return fail('bad_json', 'Body must be JSON'); }
  const sb = service(); const action = str(b.action, 20);
  try {
    // Public push actions remain unchanged. Only the allow-listed Hub owner can compose/send broadcasts.
    if (action.startsWith('admin_')) {
      const admin = await requireAdmin(req, sb);
      if (!admin || admin.role !== 'owner') return fail('forbidden', 'Only the Hub owner can manage notifications.', 403);
      if (action === 'admin_dashboard') {
        const days = [7, 30, 90].includes(Number(b.days)) ? Number(b.days) : 30;
        const [stats, history] = await Promise.all([
          hub(sb).rpc('admin_push_dashboard', { p_days: days }),
          hub(sb).from('push_custom').select('id,audience,title,body,url,recipients,delivered,removed,status,created_at,sent_at').neq('status','draft').order('created_at',{ascending:false}).limit(50),
        ]);
        if (stats.error || history.error) throw Error(stats.error?.message ?? history.error?.message);
        return json({ ...stats.data, history: history.data ?? [] });
      }
      if (action === 'admin_preview') {
        const payload = customPayload(b);
        if (!payload) return fail('validation','Choose a topic, enter a title (80 characters), a message (200 characters), and an optional public Hub link.');
        const { count, error } = await hub(sb).from('push_subscriptions').select('endpoint',{count:'exact',head:true}).contains('topics',[payload.audience]);
        if (error || count === null) throw Error(error?.message ?? 'Audience count unavailable');
        const { data, error: insertError } = await hub(sb).from('push_custom').insert({ ...payload, actor_email: admin.email, recipients: count }).select('id,audience,title,body,url,recipients').single();
        if (insertError) throw Error(insertError.message);
        return json(data);
      }
      if (action === 'admin_send') {
        if (!uuidValid(b.id) || b.confirm !== true) return fail('validation','Preview and explicitly confirm the notification first.');
        const { data: draft, error: readError } = await hub(sb).from('push_custom').select('*').eq('id',b.id).eq('actor_email',admin.email).maybeSingle();
        if (readError) throw Error(readError.message);
        if (!draft) return fail('not_found','Preview not found.',404);
        if (draft.status !== 'draft') return json({ status:draft.status, recipients:draft.recipients, delivered:draft.delivered, removed:draft.removed });
        if (Date.now()-Date.parse(draft.created_at)>15*60_000) return fail('expired','Preview expired. Create another preview.',409);
        if (draft.recipients < 1 || draft.recipients > 500) return fail('audience','No opted-in devices, or the audience exceeds the current 500-device send limit.',409);
        const { data: subs, count, error: subError } = await hub(sb).from('push_subscriptions').select('endpoint,p256dh,auth',{count:'exact'}).contains('topics',[draft.audience]).limit(501);
        if (subError) throw Error(subError.message);
        if (count !== draft.recipients || subs?.length !== count) return fail('audience_changed','Audience changed. Preview again before sending.',409);
        if (!(await underLimit(sb,'push:custom:'+await sha256(admin.email),10))) return fail('rate_limited','Ten custom sends per day. Try tomorrow.',429);
        // Claim atomically before contacting push providers. A repeat request cannot resend this preview.
        const { data: claim, error: claimError } = await hub(sb).from('push_custom').update({status:'sending'}).eq('id',draft.id).eq('status','draft').select('id').maybeSingle();
        if (claimError) throw Error(claimError.message);
        if (!claim) return fail('already_claimed','This preview was already submitted. Check send history.',409);
        try {
          const result = await deliver(sb,subs ?? [],{title:draft.title,body:draft.body,url:draft.url,tag:`custom:${draft.id}`});
          const { error: finishError } = await hub(sb).from('push_custom').update({...result,status:'sent',sent_at:new Date().toISOString()}).eq('id',draft.id);
          if (finishError) throw Error(finishError.message);
          await hub(sb).from('push_log').insert({topic:'custom',ref:`custom:${draft.id}`,title:draft.title,body:draft.body,url:draft.url,recipients:count,...result});
          return json({status:'sent',recipients:count,...result});
        } catch (e) {
          await hub(sb).from('push_custom').update({status:'uncertain'}).eq('id',draft.id).eq('status','sending');
          console.error('custom notification outcome uncertain',e instanceof Error?e.message:String(e));
          return fail('uncertain','Delivery outcome could not be confirmed. Check history; do not resend blindly.',502);
        }
      }
      return fail('action','Unknown administrator action');
    }

    if (action === 'key') return json({ key: (await keys(sb)).public_key });

    if (action === 'subscribe') {
      const sub = validSub(b.subscription); if (!sub) return fail('validation', 'This browser gave an alert address the hub does not recognize.');
      const ipHash = await sha256(ipOf(req));
      if (!(await underLimit(sb, `push:sub:${ipHash}`, 40))) return fail('rate_limited', 'Too many changes today. Try again tomorrow.', 429);
      const topics = (Array.isArray(b.topics) ? b.topics : []).filter((t): t is string => typeof t === 'string' && (TOPICS as readonly string[]).includes(t));
      const follow = (Array.isArray(b.follow) ? b.follow : []).slice(0, 25) as { ticket_id?: unknown; secret?: unknown }[];
      const tickets: string[] = [];
      if (follow.length) {
        const ids = follow.map((f) => str(f.ticket_id, 40)).filter(Boolean);
        const { data: rows } = await hub(sb).from('tickets').select('id, reporter_token_hash').in('id', ids);
        for (const f of follow) {
          const row = rows?.find((r) => r.id === str(f.ticket_id, 40)); const secret = str(f.secret, 80);
          if (row && secret && (await sha256(secret)) === row.reporter_token_hash) tickets.push(row.id);
        }
      }
      const platform = ['ios', 'android', 'other'].includes(str(b.platform, 10)) ? str(b.platform, 10) : 'other';
      const { error } = await hub(sb).from('push_subscriptions').upsert({ ...sub, topics, tickets, platform, installed: b.installed === true, last_seen: new Date().toISOString(), failures: 0 });
      if (error) return fail('db', error.message, 500);
      return json({ subscribed: true, topics, following: tickets });
    }

    if (action === 'status' || action === 'unsubscribe' || action === 'test') {
      const endpoint = str(b.endpoint, 1000); if (!endpoint) return fail('validation', 'Missing address');
      if (action === 'unsubscribe') { await hub(sb).from('push_subscriptions').delete().eq('endpoint', endpoint); return json({ ok: true }); }
      const { data: row } = await hub(sb).from('push_subscriptions').select('endpoint, p256dh, auth, topics, tickets').eq('endpoint', endpoint).maybeSingle();
      if (!row) return json({ subscribed: false, topics: [], following: [] });
      if (action === 'status') { await hub(sb).from('push_subscriptions').update({ last_seen: new Date().toISOString() }).eq('endpoint', endpoint); return json({ subscribed: true, topics: row.topics, following: row.tickets }); }
      if (!(await underLimit(sb, `push:test:${await sha256(endpoint)}`, 5))) return fail('rate_limited', 'Five test alerts a day. Try again tomorrow.', 429);
      const r = await deliver(sb, [row], { title: 'Alerts are working', body: 'This is a test from the Calloway County Transparency Hub. You can change your alerts at any time.', url: '/app', tag: 'test' });
      await hub(sb).from('push_log').insert({topic:'test',title:'Alerts are working',recipients:1,...r});
      if (!r.delivered) return fail('push', 'The alert could not be delivered. Turn alerts off and on again.', 502);
      return json({ ok: true });
    }

    if (action === 'run') return json(await run(sb));
    if (action === 'weather') return json(await runWeather(sb));
    return fail('action', 'Unknown action');
  } catch (e) {
    console.error('push error', e instanceof Error ? e.message : e);
    return fail('server', 'Something went wrong. Please try again.', 500);
  }
});

