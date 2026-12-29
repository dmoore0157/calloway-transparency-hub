import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { palette, tooltipStyle } from '../../lib/palette';
import { Link, NavLink, Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { Meta } from '../../components/Meta';
import { supabase, backendReady, callFn, publicPhotoUrl } from '../../lib/supabase';
import { Empty, Section, StatusBadge, Stat } from '../../components/ui';
import { useAsync } from '../../lib/useAsync';
import { members, meetings, memberById } from '../../lib/data';
import { relTime, dateShort } from '../../lib/format';
import { bookmarklet, countyFormLink, type CountyPacket } from '../../lib/county';

const hub = () => supabase().schema('hub');

export function AdminLayout() {
  const [session, setSession] = useState<Session | null>(null); const [ready, setReady] = useState(false); const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  useEffect(() => {
    if (!backendReady) { setReady(true); return; }
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  useEffect(() => { if (!session) { setIsAdmin(null); return; } (async () => { try { const { data } = await supabase().rpc('is_admin'); setIsAdmin(Boolean(data)); } catch { setIsAdmin(false); } })(); }, [session]);
  if (!backendReady) return <Empty>Admin needs the backend configured.</Empty>;
  if (!ready) return <p className="muted">Loading…</p>;
  if (!session) return <Login />;
  if (isAdmin === false) return <Empty>Signed in as {session.user.email}, but this address is not on the editor list. <button className="btn small" onClick={() => supabase().auth.signOut()}>Sign out</button></Empty>;
  return (<>
    <Meta title="Admin" />
    <div className="row between"><div><div className="eyebrow">Admin</div><h1 style={{ marginTop: 4 }}>Review queues</h1></div><div className="small muted">{session.user.email} · <button className="btn small" onClick={() => supabase().auth.signOut()}>Sign out</button></div></div>
    <nav className="subnav wrap" aria-label="Admin sections">{[['/admin', 'Overview'], ['/admin/photos', 'Photos'], ['/admin/tickets', 'Tickets'], ['/admin/ideas', 'Ideas'], ['/admin/flags', 'Flags'], ['/admin/commitments', 'Commitments'], ['/admin/brief', 'News & Newsletter'], ['/admin/traffic', 'Traffic'], ['/admin/notifications', 'Notifications & Usage'], ['/admin/merch', 'Merchandise'], ['/admin/contributors', 'Contributors']].map(([to, l]) => <NavLink key={to} to={to} end={to === '/admin'} className={({ isActive }) => (isActive ? 'active' : '')}>{l}</NavLink>)}</nav>
    <Outlet />
  </>);
}

function Login() {
  const [email, setEmail] = useState(''); const [sent, setSent] = useState(false); const [err, setErr] = useState('');
  const send = async () => { setErr(''); const { error } = await supabase().auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: window.location.origin + import.meta.env.BASE_URL + 'admin' } }); if (error) setErr(error.message); else setSent(true); };
  return (<div className="card" style={{ maxWidth: 420, margin: '24px auto' }}><h2>Editor sign-in</h2>{sent ? <p>Check your email for a sign-in link.</p> : <><label className="field"><span>Email</span><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>{err && <p className="small" style={{ color: 'var(--bad)' }}>{err}</p>}<button className="btn primary" onClick={send} disabled={!email}>Send sign-in link</button></>}<p className="tiny muted" style={{ marginTop: 10 }}>Only allow-listed editor addresses can act. Everything an editor does is logged.</p></div>);
}

export function AdminOverview() {
  const { data } = useAsync(async () => {
    const [p, i, f, t, c] = await Promise.all([hub().from('ticket_photos').select('id', { count: 'exact', head: true }).eq('status', 'pending'), hub().from('ideas').select('id', { count: 'exact', head: true }).eq('published', false), hub().from('data_flags').select('id', { count: 'exact', head: true }).eq('status', 'open'), hub().from('tickets').select('id', { count: 'exact', head: true }).in('status', ['reported', 'submitted_to_county']), hub().from('commitment_ratings').select('id', { count: 'exact', head: true }).eq('state', 'proposed')]);
    return { photos: p.count ?? 0, ideas: i.count ?? 0, flags: f.count ?? 0, tickets: t.count ?? 0, ratings: c.count ?? 0 };
  }, [], { photos: 0, ideas: 0, flags: 0, tickets: 0, ratings: 0 });
  const { data: traffic } = useAsync(async () => { const { data } = await supabase().rpc('analytics_summary', { p_days: 7 }); return (data ?? null) as Pick<Summary, 'today' | 'totals'> | null; }, [], null);
  return (<>
    <Section title="Waiting on you" />
    <div className="grid cols-4">{[['Photos awaiting review', data.photos, '/admin/photos'], ['Ideas held for review', data.ideas, '/admin/ideas'], ['Open flags', data.flags, '/admin/flags'], ['Open tickets', data.tickets, '/admin/tickets'], ['Proposed ratings', data.ratings, '/admin/commitments']].map(([l, n, to]) => <Link key={String(l)} to={String(to)} className="stat" style={{ textDecoration: 'none' }}><div className="label">{l}</div><div className="value">{n}</div></Link>)}</div>
    <Section title="Notifications & tools" action={<Link to="/admin/notifications" className="small">Usage board ›</Link>} />
    <Link className="card" to="/admin/notifications">View notification delivery, send custom alerts and track Hub tool adoption ›</Link>
    <Section title="Traffic" action={<Link to="/admin/traffic" className="small">Full report ›</Link>} />
    <div className="grid cols-4">
      <Link to="/admin/traffic" className="stat" style={{ textDecoration: 'none' }}><div className="label">Visitors today</div><div className="value">{traffic ? traffic.today.visitors.toLocaleString() : '…'}</div><div className="sub">{traffic ? `${traffic.today.views.toLocaleString()} page views` : ''}</div></Link>
      <Link to="/admin/traffic" className="stat" style={{ textDecoration: 'none' }}><div className="label">Visitors, last 7 days</div><div className="value">{traffic ? traffic.totals.visitors.toLocaleString() : '…'}</div><div className="sub">{traffic ? `${traffic.totals.views.toLocaleString()} page views · ${traffic.totals.visits.toLocaleString()} visits` : ''}</div></Link>
    </div>
  </>);
}

export function AdminPhotos() {
  const { data, loading, reload } = useAsync(async () => {
    const { data: rows, error } = await hub().from('ticket_photos').select('id,ticket_id,private_path,created_at').eq('status', 'pending').order('created_at');
    if (error) throw error;
    return rows ?? [];
  }, [], [] as Record<string, unknown>[]);
  const { data: approved, reload: reloadApproved } = useAsync(async () => {
    const { data: rows } = await hub().from('ticket_photos').select('id,ticket_id,public_path,created_at').eq('status', 'approved').order('created_at', { ascending: false }).limit(12);
    return rows ?? [];
  }, [], [] as Record<string, unknown>[]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [previewErrors, setPreviewErrors] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [busyPhoto, setBusyPhoto] = useState('');
  const [actionError, setActionError] = useState('');
  useEffect(() => {
    let active = true;
    data.forEach(async (p) => {
      try {
        const { url } = await callFn<{ url: string }>('admin-action', { action: 'photo_preview', photo_id: p.id });
        if (active) setUrls((u) => ({ ...u, [String(p.id)]: url }));
      } catch (e) { if (active) setPreviewErrors((errors) => ({ ...errors, [String(p.id)]: (e as Error).message })); }
    });
    return () => { active = false; };
  }, [data]);
  const act = async (id: string, action: 'approve' | 'reject', reason?: string) => {
    setBusyPhoto(id); setActionError('');
    try { await callFn('admin-action', { action: action === 'approve' ? 'approve_photo' : 'reject_photo', photo_id: id, reason }); reload(); reloadApproved(); }
    catch (e) { setActionError((e as Error).message); }
    finally { setBusyPhoto(''); }
  };
  if (loading) return <p className="muted">Loading…</p>;
  return (<>
    <Section title={`Awaiting review (${data.length})`} />
    {actionError && <div className="notice bad" role="alert">Could not review photo: {actionError}</div>}
    {!data.length ? <Empty>No photos waiting.</Empty> : <div className="grid cols-3">{data.map((p) => {
      const id = String(p.id); const url = urls[id];
      return <div key={id} className="card">
        {url ? <img src={url} alt={`Photo awaiting review for ticket ${String(p.ticket_id ?? 'unattached')}`} onLoad={() => setLoaded((v) => ({ ...v, [id]: true }))} onError={() => setPreviewErrors((v) => ({ ...v, [id]: 'The photo could not be displayed.' }))} style={{ width: '100%', borderRadius: 8 }} /> : <p className="small muted">Loading private preview…</p>}
        {previewErrors[id] && <p className="small" role="alert">Preview unavailable: {previewErrors[id]}</p>}
        <p className="small muted">Ticket <Link to={`/roads/tickets/${p.ticket_id}`}>{String(p.ticket_id ?? 'unattached')}</Link> · {relTime(String(p.created_at))}</p>
        <label className="small" style={{ display: 'block', marginBottom: 8 }}><input type="checkbox" checked={Boolean(checked[id])} onChange={(e) => setChecked((v) => ({ ...v, [id]: e.target.checked }))} disabled={!loaded[id] || Boolean(previewErrors[id])} /> I checked for visible people, plates, and home or mailbox numbers.</label>
        <div className="row"><button className="btn primary small" disabled={!loaded[id] || !checked[id] || Boolean(previewErrors[id]) || Boolean(busyPhoto)} onClick={() => act(id, 'approve')}>Approve</button>{['Identifiable person, plate, or address', 'Not a road issue', 'Offensive', 'Duplicate', 'Unreadable'].map((r) => <button key={r} className="btn small" disabled={Boolean(busyPhoto)} onClick={() => act(id, 'reject', r)}>{r}</button>)}</div>
      </div>;
    })}</div>}
    <Section title="Recently approved" />
    {!approved.length ? <p className="small muted">No approved photos yet.</p> : <div className="grid cols-3">{approved.map((p) => <div key={String(p.id)} className="card"><a href={publicPhotoUrl(String(p.public_path))} target="_blank" rel="noopener noreferrer"><img src={publicPhotoUrl(String(p.public_path))} alt={`Approved photo for ticket ${String(p.ticket_id)}`} style={{ width: '100%', borderRadius: 8 }} /></a><p className="small muted">Ticket <Link to={`/roads/tickets/${p.ticket_id}`}>{String(p.ticket_id ?? 'unattached')}</Link> · {relTime(String(p.created_at))}</p></div>)}</div>}
  </>);
}

export function AdminTickets() {
  const { data, loading, reload } = useAsync(async () => (await hub().from('tickets').select('id,status,category,severity,location_text,road_name,maintainer,district_id,submitted_to_county_at,county_reference,created_at').order('created_at', { ascending: false }).limit(200)).data ?? [], [], [] as Record<string, unknown>[]);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: ReactNode } | null>(null);
  const [packet, setPacket] = useState<CountyPacket | null>(null);
  const [emailing, setEmailing] = useState('');
  const [preparing, setPreparing] = useState('');
  const [copiedField, setCopiedField] = useState('');
  const packetPanel = useRef<HTMLDivElement>(null);
  const [params, setParams] = useSearchParams(); const sent = params.get('sent');
  const set = async (id: string, to_status: string) => {
    setMsg(null);
    try { await callFn('admin-action', { action: 'ticket_status', ticket_id: id, to_status, note: note || undefined }); setNote(''); setMsg({ ok: true, text: `${id} set to ${to_status.replace(/_/g, ' ')}.` }); }
    catch (e) { setMsg({ ok: false, text: `Couldn't change ${id}: ${(e as Error).message}` }); }
    reload();
  };
  // Prepare the county's fields here first. A separate bookmark helper is needed to type into their site.
  const sendToCounty = async (id: string) => {
    setMsg(null); setPacket(null); setCopiedField(''); setPreparing(id);
    try {
      const p = await callFn<CountyPacket>('admin-action', { action: 'county_packet', ticket_id: id });
      setPacket(p); window.setTimeout(() => packetPanel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
    } catch (e) { setMsg({ ok: false, text: `Couldn't prepare ${id}: ${(e as Error).message}` }); }
    finally { setPreparing(''); }
  };
  const copyField = async (key: string, value: string) => {
    try { await navigator.clipboard.writeText(value); setCopiedField(key); }
    catch { setMsg({ ok: false, text: 'Clipboard access failed. Select and copy the value in the field instead.' }); }
  };
  if (loading) return <p className="muted">Loading…</p>;
  const unsent = data.filter((t) => t.maintainer === 'county' && !t.submitted_to_county_at && !String(t.status).startsWith('closed')).length;
  return (<>
    {sent && <CountySent id={sent} onDone={() => { setParams((q) => { const n = new URLSearchParams(q); n.delete('sent'); return n; }, { replace: true }); reload(); }} />}
    <AgencyReplyIntake tickets={data} onDone={reload} />
    <InboundReview />
    <CountySetup unsent={unsent} />
    {emailing && <CountyEmail key={emailing} id={emailing} onClose={() => setEmailing('')} onSent={reload} />}
    {packet && <div ref={packetPanel} className="card" style={{ borderLeft: '4px solid var(--amber)', marginBottom: 12 }} role="region" aria-label={`Prepare county form for ${packet.id}`}>
      <div className="row between"><h2 style={{ margin: 0 }}>County form for {packet.id}</h2><button className="btn small" onClick={() => setPacket(null)}>Close</button></div>
      <p className="small"><strong>1.</strong> Open the county form below. On a phone, use the copy buttons to paste each field. On a computer, the optional autofill link carries the fields to the <strong>Fill county form</strong> bookmark described above. <strong>2.</strong> Check the entries and press the county’s <em>Submit Concern</em> button yourself.</p>
      <p className="small muted">The county asks for the <strong>reporter’s street address</strong>, separately from the <strong>exact location of the issue</strong>. The reporter’s address may be nowhere near the road problem.</p>
      {!packet.shared && <p className="notice warn small">The resident did not authorize sharing contact details. The contact fields below are blank; use the hub team’s own details if the county requires them.</p>}
      {packet.already_submitted && <p className="notice warn small">This ticket was already marked sent on {dateShort(packet.already_submitted.slice(0, 10))}. Check before submitting it again.</p>}
      <div className="row"><a className="btn primary" href={packet.form_url} target="_blank" rel="noopener noreferrer">Open county form ↗</a><a className="btn small" href={countyFormLink(packet)} target="_blank" rel="noopener noreferrer">Open for desktop autofill ↗</a></div>
      <h3>Fields to check or copy</h3>
      <div className="grid cols-2">{([['first', 'Reporter first name'], ['last', 'Reporter last name'], ['address', 'Reporter street address (not the issue location)'], ['phone', 'Reporter phone'], ['email', 'Reporter email'], ['magistrate', 'Magistrate'], ['location', 'Exact location of the issue'], ['description', 'Description of the concern'], ['severity', 'Severity']] as const).map(([key, label]) => <div key={key} className="field"><span>{label}</span><div className="row"><textarea className="input" readOnly rows={key === 'location' || key === 'description' ? 3 : 1} value={packet.fields[key] ?? ''} style={{ flex: 1, resize: 'vertical' }} /><button className="btn small" disabled={!packet.fields[key]} onClick={() => copyField(key, packet.fields[key])}>{copiedField === key ? 'Copied' : 'Copy'}</button></div></div>)}</div>
      <p className="small">After the county confirms submission, return here and <button className="btn small" onClick={() => setParams((q) => { const n = new URLSearchParams(q); n.set('sent', packet.id); return n; })}>Record that I submitted {packet.id}</button>. This updates the hub’s public tracking status; it does not send the form.</p>
    </div>}
    <label className="field"><span>Note to attach to the next status change (public)</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></label>
    {msg && <div className={`notice ${msg.ok ? 'ok' : 'bad'}`} role="status" style={{ marginBottom: 12 }}>{msg.text}</div>}
    <div className="table-wrap"><table className="data"><thead><tr><th>Ticket</th><th>Where</th><th>Status</th><th>County form</th><th>Set status</th></tr></thead><tbody>{data.map((t) => <tr key={String(t.id)}><td><Link to={`/roads/tickets/${t.id}`}>{String(t.id)}</Link><div className="tiny muted">{String(t.category)} · {String(t.severity)} · {dateShort(String(t.created_at).slice(0, 10))}</div></td><td className="small">{String(t.road_name ?? '')} {String(t.location_text)}</td><td><StatusBadge status={String(t.status)} /></td>
      <td className="small">{t.maintainer !== 'county' ? <span className="muted">{String(t.maintainer).replace('_', ' ')} · not County</span> : t.submitted_to_county_at ? <>Sent {dateShort(String(t.submitted_to_county_at).slice(0, 10))}{t.county_reference ? <span className="muted"> · ref {String(t.county_reference)}</span> : null}<div><button className="btn small" style={{ marginTop: 4 }} disabled={Boolean(preparing)} onClick={() => sendToCounty(String(t.id))}>Prepare again</button></div></> : String(t.status).startsWith('closed') ? <span className="muted">Closed</span> : <div className="row"><button className="btn small primary" onClick={() => setEmailing(String(t.id))}>Send to county</button><button className="btn small" disabled={Boolean(preparing)} onClick={() => sendToCounty(String(t.id))}>{preparing === String(t.id) ? 'Preparing…' : 'Prepare county form'}</button></div>}</td>
      <td><select className="input" value={String(t.status)} onChange={(e) => set(String(t.id), e.target.value)}>{['reported', 'submitted_to_county', 'acknowledged', 'in_progress', 'fixed', 'closed_not_county', 'closed_duplicate', 'closed_invalid'].map((s) => <option key={s} value={s}>{s}</option>)}</select></td></tr>)}</tbody></table></div>
  </>);
}

type Inbound = { provider_email_id: string; ticket_id: string; agency: string; sender: string; sender_authenticated: boolean; subject: string; body: string; summary: string | null; received_at: string };
type FailedDispatch = { ticket_id: string; agency: string; recipient: string; error_code: string; created_at: string };
function InboundReview() {
  const [replies, setReplies] = useState<Inbound[]>([]);
  const [failed, setFailed] = useState<FailedDispatch[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const refresh = async () => { try { const r = await callFn<{ replies: Inbound[]; failed: FailedDispatch[] }>('admin-action', { action: 'inbound_queue' }); setReplies(r.replies); setFailed(r.failed); } catch (e) { setMessage((e as Error).message); } };
  useEffect(() => { refresh(); }, []);
  const act = async (id: string, action: 'inbound_notify' | 'inbound_ignore') => {
    setBusy(id); setMessage('');
    try { await callFn('admin-action', { action, email_id: id, summary: drafts[id] }); setMessage(action === 'inbound_notify' ? 'Update sent to the reporter.' : 'Reply removed from the review queue.'); await refresh(); }
    catch (e) { setMessage((e as Error).message); }
    finally { setBusy(''); }
  };
  return <details className="card" style={{ marginBottom: 12 }} open={replies.length + failed.length > 0}>
    <summary><strong>Agency replies needing review ({replies.length})</strong></summary>
    <p className="small">Only the reporter receives a reviewed update. Original correspondence stays private. Check the ticket and sender before sending.</p>
    {failed.length > 0 && <div className="notice warn small"><strong>Agency emails that failed ({failed.length})</strong><p>These reports remain on the hub, but the agency email was not sent. Check the provider before contacting the agency or retrying.</p>{failed.map((item) => <div key={`${item.ticket_id}-${item.agency}`}><Link to={`/roads/tickets/${item.ticket_id}`}>{item.ticket_id}</Link> · {item.agency === 'city_murray' ? 'City' : 'County'} · {item.error_code} · {dateShort(item.created_at.slice(0, 10))}</div>)}</div>}
    {replies.map((reply) => <div key={reply.provider_email_id} className="card" style={{ marginBottom: 12 }}>
      <h3><Link to={`/roads/tickets/${reply.ticket_id}`}>{reply.ticket_id}</Link> · {reply.agency === 'city_murray' ? 'City' : 'County'}</h3>
      <p className="small muted">From {reply.sender} · {dateShort(reply.received_at.slice(0, 10))} · {reply.subject}</p>
      {!reply.sender_authenticated && <p className="notice warn small">Sender authentication was not verified. Confirm this reply with the agency before forwarding the agent's draft.</p>}
      <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 250, overflow: 'auto' }}>{reply.body}</pre>
      <label className="field"><span>Private update to the reporter</span><textarea className="input" value={drafts[reply.provider_email_id] ?? reply.summary ?? ''} onChange={(e) => setDrafts({ ...drafts, [reply.provider_email_id]: e.target.value })} /></label>
      <div className="row"><button className="btn primary" disabled={busy === reply.provider_email_id || (drafts[reply.provider_email_id] ?? reply.summary ?? '').length < 20} onClick={() => act(reply.provider_email_id, 'inbound_notify')}>Send reviewed update</button><button className="btn" disabled={busy === reply.provider_email_id} onClick={() => act(reply.provider_email_id, 'inbound_ignore')}>Not relevant</button></div>
    </div>)}
    {message && <p role="status" className="small">{message}</p>}
  </details>;
}

function AgencyReplyIntake({ tickets, onDone }: { tickets: Record<string, unknown>[]; onDone: () => void }) {
  const [ticketId, setTicketId] = useState('');
  const [sender, setSender] = useState('');
  const [receivedOn, setReceivedOn] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }));
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const submit = async () => {
    setBusy(true); setMessage('');
    try {
      const result = await callFn<{ duplicate?: boolean; status?: string }>('admin-action', { action: 'agency_reply', ticket_id: ticketId, sender, received_on: receivedOn, source_text: source });
      setMessage(result.duplicate ? 'This exact reply is already on that ticket.' : `AI summary published on ${ticketId}; status: ${result.status?.replace(/_/g, ' ') ?? 'unchanged'}.`);
      if (!result.duplicate) { setSource(''); onDone(); }
    } catch (e) { setMessage(`Nothing was published: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };
  return <details className="card" style={{ marginBottom: 12 }}>
    <summary><strong>Record an agency reply with AI</strong></summary>
    <p className="small">Paste a reply or the text of a forwarded email. AI publishes a neutral summary and updates the ticket status based on what the reply explicitly confirms. The original correspondence stays private. County tracking and a county reference remain unconfirmed unless the reply provides them.</p>
    <div className="grid cols-2">
      <label className="field"><span>Hub ticket</span><select className="input" value={ticketId} onChange={(e) => setTicketId(e.target.value)}><option value="">Choose ticket</option>{tickets.filter((t) => !String(t.status).startsWith('closed')).map((t) => <option key={String(t.id)} value={String(t.id)}>{String(t.id)} · {String(t.road_name ?? t.location_text)}</option>)}</select></label>
      <label className="field"><span>Agency / sender as shown in the reply</span><input className="input" value={sender} onChange={(e) => setSender(e.target.value)} maxLength={120} placeholder="Calloway County Road Department" /></label>
      <label className="field"><span>Date received</span><input className="input" type="date" value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} /></label>
    </div>
    <label className="field"><span>Reply text (email body or forwarded message)</span><textarea className="input" rows={7} value={source} onChange={(e) => setSource(e.target.value)} maxLength={16000} placeholder="Paste the county's reply here…" /></label>
    <button className="btn primary" disabled={busy || !ticketId || !sender.trim() || source.trim().length < 25} onClick={submit}>{busy ? 'Summarizing…' : 'Summarize and publish update'}</button>
    {message && <p className="small" role="status">{message}</p>}
  </details>;
}

/** Email one report to the Road Department from the ticket's own reply address. Shows where it goes before sending. */
type CountyEmailCheck = { missing: string[]; blocked: string | null; recipient: string | null; reply_address: string | null; reporter_notice: boolean };
function CountyEmail({ id, onClose, onSent }: { id: string; onClose: () => void; onSent: () => void }) {
  const [check, setCheck] = useState<CountyEmailCheck | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [done, setDone] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    panel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    callFn<CountyEmailCheck>('county-send', { action: 'county_email_check', ticket_id: id }).then(setCheck).catch((e) => setErr((e as Error).message));
  }, [id]);
  const send = async () => {
    setBusy(true); setErr('');
    try {
      const r = await callFn<{ reporter: string; warning: string | null }>('county-send', { action: 'county_email', ticket_id: id });
      setDone(`${id} was emailed to the Road Department. ${r.reporter === 'notified' ? 'The reporter was told by email.' : r.reporter === 'failed' ? 'The email to the reporter did not go out.' : 'The reporter did not ask for email updates.'}${r.warning ? ` ${r.warning}.` : ''}`); onSent();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const ready = check && !check.blocked && !check.missing.length;
  return (<div ref={panel} className="card" style={{ borderLeft: '4px solid var(--mint)', marginBottom: 12 }} role="region" aria-label={`Send ${id} to the county`}>
    <div className="row between"><h2 style={{ margin: 0 }}>Send {id} to the county</h2><button className="btn small" onClick={onClose}>Close</button></div>
    {!check && !err && <p className="muted">Checking…</p>}
    {check && !done && <>
      <p className="small" style={{ overflowWrap: 'anywhere' }}><strong>To:</strong> {check.recipient ?? 'not set'}<br /><strong>Replies come back to:</strong> {check.reply_address ?? 'not set'}<br /><strong>Reporter:</strong> {check.reporter_notice ? 'gets an email that it was sent, and a summary when the county replies' : 'did not ask for email updates'}</p>
      {check.blocked && <p className="notice warn small">{check.blocked}.</p>}
      {check.missing.length > 0 && <p className="notice warn small">Not set up yet: {check.missing.join(', ')}. Add these in Supabase, under Edge Functions → Secrets.</p>}
      {ready && <p className="small">The email includes the resident's name, address, phone and email, which they agreed to share.</p>}
      <button className="btn primary" disabled={!ready || busy} onClick={send}>{busy ? 'Sending…' : 'Send email now'}</button>
    </>}
    {done && <p className="notice ok" role="status">{done}</p>}
    {err && <p className="notice bad small" role="alert">{err}</p>}
  </div>);
}

/** Back from the county's form: record the hand-off on the ticket (public timeline, "Sent to county" date). */
function CountySent({ id, onDone }: { id: string; onDone: () => void }) {
  const [ref, setRef] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const mark = async () => { setBusy(true); setErr(''); try { await callFn('admin-action', { action: 'county_submitted', ticket_id: id, county_reference: ref || undefined }); onDone(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  return (<div className="card" style={{ borderLeft: '4px solid var(--mint)', marginBottom: 12 }} role="region" aria-label="Record the county submission">
    <h3 style={{ marginTop: 0 }}>Did {id} go through on the county's form?</h3>
    <p className="small">Marking it sets the public status to "submitted to county" with today's date, so the resident and everyone else can see it reached the Road Department.</p>
    <div className="row"><label className="small" style={{ flex: 1 }}>County confirmation number, if the thank-you showed one<input className="input" value={ref} onChange={(e) => setRef(e.target.value)} maxLength={80} /></label><button className="btn primary" disabled={busy} onClick={mark}>Yes, mark {id} as submitted</button><button className="btn" disabled={busy} onClick={onDone}>Not yet</button></div>
    {err && <p className="small" style={{ color: 'var(--bad)' }}>{err}</p>}
  </div>);
}

/** One-time setup per device: the "Fill county form" bookmark. React refuses javascript: hrefs, so the link is set by hand. */
function CountySetup({ unsent }: { unsent: number }) {
  const a = useRef<HTMLAnchorElement>(null);
  useEffect(() => { a.current?.setAttribute('href', bookmarklet()); }, []);
  return (<details className="card" style={{ marginBottom: 12 }}>
    <summary style={{ cursor: 'pointer' }}><strong>Optional desktop autofill setup</strong> <span className="small muted">· {unsent} not yet sent · the "Fill county form" bookmark</span></summary>
    <div className="small" style={{ marginTop: 10 }}>
      <p>The Road Department's form runs Google reCAPTCHA, so a person must submit it. <strong>Prepare county form</strong> shows every field on this page. On a computer, the optional bookmark can then fill the county's form; on a phone, use the copy buttons in the prepared packet. Read the county form and press <em>Submit Concern</em>, then return to mark the ticket sent.</p>
      <p style={{ margin: '10px 0' }}><strong>On a computer:</strong> drag this link to your bookmarks bar → <a ref={a} className="btn small brand" onClick={(e) => e.preventDefault()} title="Drag me to the bookmarks bar">Fill county form</a> <span className="muted">(clicking it here does nothing)</span></p>
      <p style={{ margin: '10px 0' }}><strong>On a phone:</strong> no setup is needed. Use the copy buttons in the prepared packet to paste the county's required fields.</p>
      <p className="muted">The bookmark loads the helper from this site, so updates do not require re-saving it. The desktop autofill link includes the authorized contact details in its URL fragment; the ordinary county-form link does not.</p>
    </div>
  </details>);
}

export function AdminIdeas() {
  const { data, loading, reload } = useAsync(async () => (await hub().from('ideas').select('*').order('created_at', { ascending: false }).limit(200)).data ?? [], [], [] as Record<string, unknown>[]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const update = async (id: number, patch: Record<string, unknown>) => { await callFn('admin-action', { action: 'idea_update', idea_id: id, ...patch }); reload(); };
  if (loading) return <p className="muted">Loading…</p>;
  return (<div className="grid">{data.map((i) => <div key={String(i.id)} className="card"><div className="row between"><strong>{String(i.title)}</strong><span className="row"><StatusBadge status={String(i.status)} />{!i.published && <span className="badge warn">unpublished</span>}<span className="small muted">{String(i.vote_count)} votes</span></span></div><p className="small">{String(i.body)}</p><div className="row"><select className="input" style={{ width: 'auto' }} value={String(i.status)} onChange={(e) => update(Number(i.id), { status: e.target.value })}>{['new', 'under_review', 'planned', 'in_progress', 'shipped', 'declined'].map((s) => <option key={s}>{s}</option>)}</select><input className="input" style={{ flex: 1 }} placeholder="Public status note (why planned / declined / shipped)" value={notes[String(i.id)] ?? String(i.status_note ?? '')} onChange={(e) => setNotes({ ...notes, [String(i.id)]: e.target.value })} /><button className="btn small" onClick={() => update(Number(i.id), { status_note: notes[String(i.id)] ?? '' })}>Save note</button><button className="btn small" onClick={() => update(Number(i.id), { published: !i.published })}>{i.published ? 'Unpublish' : 'Publish'}</button></div></div>)}</div>);
}

export function AdminFlags() {
  const { data, loading, reload } = useAsync(async () => (await hub().from('data_flags').select('*').eq('status', 'open').order('created_at')).data ?? [], [], [] as Record<string, unknown>[]);
  const [res, setRes] = useState<Record<string, string>>({});
  const resolve = async (id: number, status: string) => { await callFn('admin-action', { action: 'resolve_flag', flag_id: id, status, resolution: res[String(id)] ?? '' }); reload(); };
  if (loading) return <p className="muted">Loading…</p>;
  if (!data.length) return <Empty>No open flags.</Empty>;
  return (<div className="grid">{data.map((f) => <div key={String(f.id)} className="card"><div className="small muted">{String(f.record_table)} · {String(f.record_id)} · {relTime(String(f.created_at))}{f.reporter_email ? ` · ${f.reporter_email}` : ''}</div><p>{String(f.message)}</p><input className="input" placeholder="Public resolution note (what changed, or why not)" value={res[String(f.id)] ?? ''} onChange={(e) => setRes({ ...res, [String(f.id)]: e.target.value })} /><div className="row" style={{ marginTop: 8 }}><button className="btn primary small" onClick={() => resolve(Number(f.id), 'confirmed_corrected')}>Confirmed and corrected</button><button className="btn small" onClick={() => resolve(Number(f.id), 'rejected')}>Not an error</button></div></div>)}</div>);
}

export function AdminCommitments() {
  const nav = useNavigate();
  const { data, loading, reload } = useAsync(async () => (await hub().from('commitments').select('*, commitment_ratings(*), commitment_sources(*)').order('created_at', { ascending: false })).data ?? [], [], [] as Record<string, unknown>[]);
  const [form, setForm] = useState({ member_id: members[0].id, origin: 'campaign', election_id: '2026-general', meeting_id: '', made_on: '', quote: '', summary: '', scoreable: true, wording_type: 'outcome', measure: '', deadline: '', within_authority: true, authority_note: '', source_kind: 'website', source_url: '', archive_url: '', media_timestamp: '', published: false });
  const [rating, setRating] = useState<Record<string, { rating: string; reason: string }>>({});
  const [err, setErr] = useState('');
  const create = async () => { setErr(''); try { await callFn('admin-action', { action: 'commitment_create', ...form, meeting_id: form.meeting_id || null, election_id: form.origin === 'campaign' ? form.election_id : null, deadline: form.deadline || null, measure: form.measure || null }); setForm({ ...form, quote: '', summary: '', measure: '', source_url: '', archive_url: '' }); reload(); } catch (e) { setErr((e as Error).message); } };
  const propose = async (id: number) => { const r = rating[String(id)]; if (!r?.reason) return; await callFn('admin-action', { action: 'rating_propose', commitment_id: id, rating: r.rating, reason: r.reason }); reload(); };
  const second = async (ratingId: number) => { await callFn('admin-action', { action: 'rating_second', rating_id: ratingId }); reload(); };
  const publish = async (id: number, published: boolean) => { await callFn('admin-action', { action: 'commitment_publish', commitment_id: id, published }); reload(); };
  return (<>
    <Section title="Log a commitment" />
    <div className="card">
      <div className="grid cols-3">
        <label className="field"><span>Official</span><select className="input" value={form.member_id} onChange={(e) => setForm({ ...form, member_id: e.target.value })}>{members.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}</select></label>
        <label className="field"><span>Origin</span><select className="input" value={form.origin} onChange={(e) => setForm({ ...form, origin: e.target.value })}><option value="campaign">Campaign promise</option><option value="in_office">In office</option></select></label>
        {form.origin === 'campaign' ? <label className="field"><span>Election</span><select className="input" value={form.election_id} onChange={(e) => setForm({ ...form, election_id: e.target.value })}><option value="2026-general">2026 general</option><option value="2026-primary">2026 primary</option></select></label> : <label className="field"><span>Meeting</span><select className="input" value={form.meeting_id} onChange={(e) => setForm({ ...form, meeting_id: e.target.value })}><option value="">—</option>{meetings.map((m) => <option key={m.id} value={m.id}>{m.date_label}</option>)}</select></label>}
        <label className="field"><span>Date made</span><input className="input" type="date" value={form.made_on} onChange={(e) => setForm({ ...form, made_on: e.target.value })} /></label>
        <label className="field"><span>Wording</span><select className="input" value={form.wording_type} onChange={(e) => setForm({ ...form, wording_type: e.target.value })}><option value="outcome">Outcome ("X will happen")</option><option value="effort">Effort ("I will push for X")</option></select></label>
        <label className="field"><span>Deadline (optional)</span><input className="input" type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} /></label>
      </div>
      <label className="field"><span>Verbatim quote</span><textarea className="input" value={form.quote} onChange={(e) => setForm({ ...form, quote: e.target.value })} /></label>
      <label className="field"><span>Plain summary (no adjectives)</span><input className="input" value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} /></label>
      <div className="row" style={{ marginBottom: 10 }}><label className="small"><input type="checkbox" checked={form.scoreable} onChange={(e) => setForm({ ...form, scoreable: e.target.checked })} /> Specific and checkable (scored)</label><label className="small"><input type="checkbox" checked={form.within_authority} onChange={(e) => setForm({ ...form, within_authority: e.target.checked })} /> Within this office's authority</label></div>
      {form.scoreable && <label className="field"><span>Measure: what decides it (required before any rating)</span><input className="input" value={form.measure} onChange={(e) => setForm({ ...form, measure: e.target.value })} /></label>}
      {!form.within_authority && <label className="field"><span>Authority note</span><input className="input" value={form.authority_note} onChange={(e) => setForm({ ...form, authority_note: e.target.value })} /></label>}
      <div className="grid cols-4">
        <label className="field"><span>Source kind</span><select className="input" value={form.source_kind} onChange={(e) => setForm({ ...form, source_kind: e.target.value })}>{['website', 'mailer', 'forum_video', 'debate', 'social_post', 'news', 'questionnaire', 'minutes'].map((k) => <option key={k}>{k}</option>)}</select></label>
        <label className="field"><span>Source URL</span><input className="input" value={form.source_url} onChange={(e) => setForm({ ...form, source_url: e.target.value })} /></label>
        <label className="field"><span>Archive URL (Wayback)</span><input className="input" value={form.archive_url} onChange={(e) => setForm({ ...form, archive_url: e.target.value })} /></label>
        <label className="field"><span>Timestamp in recording</span><input className="input" value={form.media_timestamp} onChange={(e) => setForm({ ...form, media_timestamp: e.target.value })} placeholder="00:41:12" /></label>
      </div>
      {err && <p className="small" style={{ color: 'var(--bad)' }}>{err}</p>}
      <button className="btn primary" onClick={create} disabled={!form.quote || !form.summary || !form.made_on || (form.scoreable && !form.measure)}>Save as draft</button>
    </div>
    <Section title={`All commitments (${data.length})`} />
    {loading ? <p className="muted">Loading…</p> : data.length === 0 ? <Empty>None yet.</Empty> : <div className="grid">{data.map((c) => { const ratings = (c.commitment_ratings as Record<string, unknown>[]) ?? []; const r = rating[String(c.id)] ?? { rating: 'in_the_works', reason: '' }; return (
      <div key={String(c.id)} className="card"><div className="row between"><strong>{memberById[String(c.member_id)]?.full_name}: {String(c.summary)}</strong><span className="row">{!c.published ? <span className="badge warn">draft</span> : <span className="badge ok">published</span>}<button className="btn small" onClick={() => publish(Number(c.id), !c.published)}>{c.published ? 'Unpublish' : 'Publish'}</button><button className="btn small" onClick={() => nav(`/leaders/commitments/${c.id}`)}>View</button></span></div>
        <p className="small muted">"{String(c.quote)}" · {String(c.origin)} · {String(c.made_on)} · measure: {String(c.measure ?? '—')}</p>
        <ul className="list-reset small">{ratings.map((x) => <li key={String(x.id)} className="row"><StatusBadge status={String(x.rating)} /> {String(x.state)} · {String(x.reason)}{x.state === 'proposed' && !x.second_reviewer && <button className="btn small" onClick={() => second(Number(x.id))}>Second-review</button>}</li>)}</ul>
        {c.scoreable && <div className="row" style={{ marginTop: 6 }}><select className="input" style={{ width: 'auto' }} value={r.rating} onChange={(e) => setRating({ ...rating, [String(c.id)]: { ...r, rating: e.target.value } })}>{['not_rated', 'in_the_works', 'stalled', 'kept', 'compromise', 'broken'].map((s) => <option key={s}>{s}</option>)}</select><input className="input" style={{ flex: 1 }} placeholder="Reason, with evidence (public)" value={r.reason} onChange={(e) => setRating({ ...rating, [String(c.id)]: { ...r, reason: e.target.value } })} /><button className="btn small" onClick={() => propose(Number(c.id))} disabled={!r.reason}>Propose rating (7-day review)</button></div>}
      </div>); })}</div>}
  </>);
}

type Summary = {
  since: string; totals: { views: number; visitors: number; visits: number }; today: { views: number; visitors: number };
  excluded?: { views: number; visitors: number };
  daily: { day: string; views: number; visitors: number }[]; pages: { path: string; views: number; visitors: number }[];
  sections: { section: string; views: number; visitors: number }[]; referrers: { referrer: string; visits: number }[];
  devices: { device: string; visitors: number }[]; searches: { term: string; times: number; results: number }[];
  no_result_searches: { term: string; times: number }[]; questions: { question: string; status: string; created_at: string }[];
};

/** Cookieless traffic counts from public.analytics_summary (editors only). */
export function AdminTraffic() {
  const [days, setDays] = useState(30);
  const { data: res, loading } = useAsync(async () => { const { data, error } = await supabase().rpc('analytics_summary', { p_days: days }); return error ? { error: error.message } : { summary: data as Summary }; }, [days], null as null | { error?: string; summary?: Summary });
  const data = res?.summary ?? null; const error = res?.error;
  const p = palette();
  const n = (v: number) => v.toLocaleString();
  const label = (path: string) => (path === '/' ? 'Home' : path);
  return (<>
    <div className="row" style={{ marginBottom: 12 }}>{[[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '12 months']].map(([d, l]) => <button key={d} className={`chip ${days === d ? 'active' : ''}`} aria-pressed={days === d} onClick={() => setDays(d as number)}>{l}</button>)}</div>
    {error ? <Empty>Couldn't load traffic: {error}</Empty> : loading || !data ? <p className="muted">Loading…</p> : (<>
      <div className="grid cols-4">
        <Stat label="Visitors today" value={n(data.today.visitors)} sub={`${n(data.today.views)} page views today`} />
        <Stat label={`Daily visitors, ${days} days`} value={n(data.totals.visitors)} sub="each person counted once per day" />
        <Stat label="Visits" value={n(data.totals.visits)} sub="a new visit after 30 minutes away" />
        <Stat label="Page views" value={n(data.totals.views)} sub={data.totals.visits ? `${(data.totals.views / data.totals.visits).toFixed(1)} pages per visit` : '—'} />
      </div>
      {data.daily.length > 1 && <div className="card" style={{ marginTop: 12 }}>
        <h3>Visitors and page views by day</h3>
        <div style={{ width: '100%', height: 240 }}><ResponsiveContainer><LineChart data={data.daily} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          <CartesianGrid stroke={p.line} vertical={false} /><XAxis dataKey="day" tick={{ fontSize: 11, fill: p.muted }} tickFormatter={(d: string) => d.slice(5)} /><YAxis tick={{ fontSize: 11, fill: p.muted }} allowDecimals={false} />
          <Tooltip {...tooltipStyle()} /><Legend wrapperStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey="visitors" name="Visitors" stroke={p.series[0]} strokeWidth={2.5} dot={false} /><Line type="monotone" dataKey="views" name="Page views" stroke={p.series[2]} strokeWidth={2} dot={false} />
        </LineChart></ResponsiveContainer></div>
      </div>}
      <div className="grid cols-2" style={{ marginTop: 12 }}>
        <TrafficTable title="Most viewed pages" head={['Page', 'Views', 'Visitors']} rows={data.pages.map((r) => [<a key="l" href={import.meta.env.BASE_URL.replace(/\/$/, '') + r.path} target="_blank" rel="noopener noreferrer">{label(r.path)}</a>, n(r.views), n(r.visitors)])} empty="No page views yet." />
        <div className="grid" style={{ alignContent: 'start' }}>
          <TrafficTable title="Sections" head={['Section', 'Views', 'Visitors']} rows={data.sections.map((r) => [r.section, n(r.views), n(r.visitors)])} empty="No page views yet." />
          <TrafficTable title="Where visits came from" head={['Site', 'Visits']} rows={data.referrers.map((r) => [r.referrer, n(r.visits)])} empty="No referring sites yet. Visits typed in directly or from apps that hide the referrer aren't listed." />
          <TrafficTable title="Devices" head={['Device', 'Visitors']} rows={data.devices.map((r) => [r.device, n(r.visitors)])} empty="No visitors yet." />
        </div>
        <TrafficTable title="What people searched for" head={['Search', 'Times', 'Results']} rows={data.searches.map((r) => [r.term, n(r.times), r.results === 0 ? <span key="z" className="badge warn">none</span> : n(r.results)])} empty="No searches yet." />
        <TrafficTable title="Searches with no results" head={['Search', 'Times']} rows={data.no_result_searches.map((r) => [r.term, n(r.times)])} empty="Every search found something." note="These show what residents look for that the hub doesn't cover yet." />
      </div>
      <TrafficTable title="Questions asked through Ask the records" head={['Question', 'Outcome', 'When']} rows={data.questions.map((r) => [r.question, r.status.replace(/_/g, ' '), relTime(r.created_at)])} empty="No questions asked yet." />
      {data.excluded && data.excluded.views > 0 && <p className="small muted" style={{ marginTop: 10 }}>Left out of these counts: {n(data.excluded.views)} page views, including {n(data.excluded.visitors)} visitor-days that read like automated crawlers (15 or more pages in a day, almost none repeated, or nearly every page opened directly instead of by following a link), plus files and editor screens.</p>}
      <p className="tiny muted" style={{ marginTop: 10 }}>Counted without cookies. Visitors are a daily one-way code, so the same person on two days counts twice. Bots, crawlers, automated browsers, link previews, signed-in editors and readers with Do Not Track are not counted, and neither is a page closed within a second. Page counts are kept 400 days, searches 90 days, questions 30 days.</p>
    </>)}
  </>);
}

function TrafficTable({ title, head, rows, empty, note }: { title: string; head: string[]; rows: ReactNode[][]; empty: string; note?: string }) {
  return <div className="card" style={{ margin: 0 }}>
    <h3 style={{ marginBottom: 6 }}>{title}</h3>{note && <p className="small muted" style={{ marginTop: -2 }}>{note}</p>}
    {rows.length === 0 ? <p className="small muted" style={{ margin: 0 }}>{empty}</p> : <div className="table-wrap"><table className="data"><thead><tr>{head.map((h, i) => <th key={h} className={i ? 'num' : ''}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j ? 'num' : ''} style={j ? undefined : { wordBreak: 'break-word' }}>{c}</td>)}</tr>)}</tbody></table></div>}
  </div>;
}
