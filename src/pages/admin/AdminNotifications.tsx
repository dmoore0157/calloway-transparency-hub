import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Send, RefreshCw } from 'lucide-react';
import { TOPICS, type Topic } from '../../lib/pwa';
import { callFn } from '../../lib/supabase';
import { Section, Stat } from '../../components/ui';
type Preview = { id: string; audience: Topic; title: string; body: string; url: string; recipients: number };
type Receipt = { status: string; recipients: number; delivered: number | null; removed: number | null };
type Dashboard = {
  since: string; subscriptions: number; installed: number; topics: Record<string,number>; road_followers: number; platforms: Record<string,number>;
  delivery: { topic:string; notices:number; recipients:number; delivered:number; removed:number }[];
  recent: { id:number; created_at:string; topic:string; title:string; recipients:number; delivered:number; removed:number }[];
  history: (Preview & Receipt & { created_at:string; sent_at:string|null })[];
  features: { tool:string; views:number; visitor_days:number }[];
  actions: Record<string,number>;
};
const label = (v:string) => TOPICS.find(t=>t.id===v)?.label ?? ({ticket:'Road report updates',custom:'Custom notifications',test:'Test alerts'}[v] ?? v);
const time = (value:string) => new Date(value).toLocaleString('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const n = (v:number|undefined|null) => v == null ? '—' : v.toLocaleString();
export default function AdminNotifications() {
  const [days,setDays]=useState(30), [data,setData]=useState<Dashboard|null>(null);
  const [form,setForm]=useState({audience:'announcements' as Topic,title:'',body:'',url:''});
  const [preview,setPreview]=useState<Preview|null>(null), [confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false), [loading,setLoading]=useState(false), [message,setMessage]=useState(''), [error,setError]=useState('');
  const reload=async()=>{setLoading(true);setError('');try{setData(await callFn<Dashboard>('push',{action:'admin_dashboard',days}));}catch(e){setData(null);setError((e as Error).message);}finally{setLoading(false);}};
  useEffect(()=>{void reload();},[days]); // eslint-disable-line react-hooks/exhaustive-deps
  const edit=(key:keyof typeof form,value:string)=>{setForm(f=>({...f,[key]:value}));setPreview(null);setConfirmed(false);setMessage('');};
  async function makePreview(){setBusy(true);setMessage('');setPreview(null);setConfirmed(false);
    try{setPreview(await callFn<Preview>('push',{action:'admin_preview',...form}));}
    catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}
  async function send(){
    if(!preview||!confirmed||busy)return;
    setBusy(true);setMessage('');
    try{const r=await callFn<Receipt>('push',{action:'admin_send',id:preview.id,confirm:true});
      setMessage(r.status==='sent'?`Accepted by push services: ${n(r.delivered)} of ${n(r.recipients)} devices. ${n(r.removed)} expired addresses removed.`:`Send state: ${r.status}. Check history before attempting another message.`);
      setPreview(null);setConfirmed(false);setForm({audience:'announcements',title:'',body:'',url:''});
    }catch(e){setMessage((e as Error).message+' Check custom send history before trying again.');setPreview(null);setConfirmed(false);}
    finally{setBusy(false);await reload();}
  }
  return <>
    <Section title="Notifications & tool usage" />
    <p className="small muted">Owner only. Aggregate activity, never recipient names or delivery addresses. <Link to="/admin/traffic">Full traffic report ›</Link></p>
    <div className="row" style={{marginBottom:12}}>{[7,30,90].map(d=><button key={d} className={`chip ${days===d?'active':''}`} aria-pressed={days===d} onClick={()=>setDays(d)}>{d} days</button>)}<button className="btn small" disabled={loading} onClick={reload}><RefreshCw size={14}/> Refresh</button></div>
    {error&&<p role="alert">{error}</p>}
    {!data? <p className="muted">{loading?'Loading…':'Dashboard unavailable.'}</p>:<>
      <div className="grid cols-4">
        <Stat label="Registered devices" value={n(data.subscriptions)} sub="Current opt-ins"/>
        <Stat label="Installed app subscribers" value={n(data.installed)} sub={Object.entries(data.platforms).map(([k,v])=>`${k}: ${v}`).join(' · ')}/>
        <Stat label="Pushes accepted" value={n(data.delivery.reduce((a,r)=>a+r.delivered,0))} sub={`Last ${days} days; not confirmed phone displays`}/>
        <Stat label="Road-report followers" value={n(data.road_followers)} sub="Current subscribed devices"/>
      </div>
      <div className="grid cols-2" style={{marginTop:12}}>
        <div className="card"><h3>Opt-in by topic</h3><p className="small muted">A device can subscribe to more than one topic.</p><table className="data"><thead><tr><th>Topic</th><th className="num">Devices</th></tr></thead><tbody>{TOPICS.map(t=><tr key={t.id}><td>{t.label}</td><td className="num">{n(data.topics[t.id]??0)}</td></tr>)}</tbody></table></div>
        <div className="card"><h3>Delivery by type</h3><p className="small muted">Accepted means the push provider accepted delivery, not that a person viewed it.</p><div className="table-wrap"><table className="data"><thead><tr><th>Topic</th><th className="num">Notices</th><th className="num">Devices targeted</th><th className="num">Accepted</th><th className="num">Not accepted</th></tr></thead><tbody>{data.delivery.map(r=><tr key={r.topic}><td>{label(r.topic)}</td><td className="num">{n(r.notices)}</td><td className="num">{n(r.recipients)}</td><td className="num">{n(r.delivered)}</td><td className="num">{n(r.recipients-r.delivered)}</td></tr>)}</tbody></table>{!data.delivery.length&&<p className="small muted">No alerts attempted in this period.</p>}</div></div>
      </div>
      <Section title="Send a custom notification" />
      <div className="card">
        <p className="small muted">Send a factual, nonpartisan public update to devices with the selected topic enabled. Keep personal information out of notifications, including lock-screen previews.</p>
        <label className="field"><span>Audience</span><select className="input" disabled={busy} value={form.audience} onChange={e=>edit('audience',e.target.value)}>{TOPICS.map(t=><option key={t.id} value={t.id}>{t.label} ({n(data.topics[t.id]??0)} devices)</option>)}</select></label>
        <label className="field"><span>Title ({form.title.length}/80)</span><input className="input" disabled={busy} maxLength={80} value={form.title} onChange={e=>edit('title',e.target.value)} placeholder="Important local update"/></label>
        <label className="field"><span>Message ({form.body.length}/200)</span><textarea className="input" disabled={busy} maxLength={200} rows={3} value={form.body} onChange={e=>edit('body',e.target.value)}/></label>
        <label className="field"><span>Public Hub link (optional)</span><input className="input" disabled={busy} maxLength={300} value={form.url} onChange={e=>edit('url',e.target.value)} placeholder="https://opencalloway.org/decisions/calendar/"/></label>
        <button className="btn primary" disabled={busy||!form.title.trim()||!form.body.trim()} onClick={makePreview}><Bell size={16}/> Preview notification</button>
        {preview&&<div className="card" style={{marginTop:12,borderLeft:'4px solid var(--accent)'}}>
          <p className="small muted">Notification preview · {label(preview.audience)} · {n(preview.recipients)} opted-in devices</p><strong>{preview.title}</strong><p>{preview.body}</p><p className="small"><Link to={preview.url}>Open destination ›</Link></p>
          {preview.recipients>0&&preview.recipients<=500?<><label className="row"><input type="checkbox" disabled={busy} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I reviewed the message and authorize sending it now.</label><button className="btn primary" style={{marginTop:8}} disabled={busy||!confirmed} onClick={send}><Send size={16}/> Send to {n(preview.recipients)} devices</button></>:<p className="small muted">{preview.recipients===0?'No devices are opted in to this topic.':'This audience exceeds the current 500-device send limit.'}</p>}
        </div>}
        {message&&<p role="status">{message}</p>}
      </div>
      <Section title="Custom send history" />
      <div className="card table-wrap"><table className="data"><thead><tr><th>Time / message</th><th>Audience</th><th>State</th><th className="num">Targeted</th><th className="num">Accepted</th></tr></thead><tbody>{data.history.map(r=><tr key={r.id}><td><strong>{r.title}</strong><br/><span className="small muted">{time(r.created_at)}</span></td><td>{label(r.audience)}</td><td>{r.status==='sending'||r.status==='uncertain'?'Check outcome (do not resend)':r.status}</td><td className="num">{n(r.recipients)}</td><td className="num">{n(r.delivered)}</td></tr>)}</tbody></table>{!data.history.length&&<p className="small muted">No custom notifications sent yet.</p>}</div>
      <Section title="Recent notification activity" />
      <div className="card table-wrap"><table className="data"><thead><tr><th>Time / message</th><th>Topic</th><th className="num">Targeted</th><th className="num">Accepted</th></tr></thead><tbody>{data.recent.map(r=><tr key={r.id}><td>{r.title}<br/><span className="small muted">{time(r.created_at)}</span></td><td>{label(r.topic)}</td><td className="num">{n(r.recipients)}</td><td className="num">{n(r.delivered)}</td></tr>)}</tbody></table>{!data.recent.length&&<p className="small muted">No activity yet.</p>}</div>
      <Section title="Hub tool adoption" />
      <div className="grid cols-4">
        {[['Installed app opens','app_opens'],['Site searches','searches'],['Ask requests','questions'],['Road reports submitted','road_reports'],['Ideas submitted','ideas'],['Shares / copied links','shares'],['Calendar export clicks','calendar_exports'],['Calendar subscription clicks','calendar_subscribe_clicks'],['Data downloads started','data_downloads'],['Stories saved','story_saves'],['New confirmed newsletter subscribers','newsletter_new'],['Active newsletter subscribers (all time)','newsletter_active']].map(([name,key])=><Stat key={key} label={name} value={n(data.actions[key])} sub={key==='newsletter_active'?'Current total':`Last ${days} days`}/>)}
      </div>
      <div className="card" style={{marginTop:12}}><h3>Views by public tool</h3><p className="small muted">Cookieless views after existing crawler exclusions; visitor-days count a device once per day per tool. Views show interest, not necessarily feature completion. New feature actions count from rollout and are deduplicated per device per minute. Calendar subscription and download clicks do not guarantee completion. Notification opens are not measured.</p><div className="table-wrap"><table className="data"><thead><tr><th>Tool</th><th className="num">Page views</th><th className="num">Visitor-days</th></tr></thead><tbody>{data.features.map(r=><tr key={r.tool}><td>{r.tool}</td><td className="num">{n(r.views)}</td><td className="num">{n(r.visitor_days)}</td></tr>)}</tbody></table></div></div>
    </>}
  </>;
}
