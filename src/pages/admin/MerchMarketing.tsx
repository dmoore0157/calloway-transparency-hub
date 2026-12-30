import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clipboard, ExternalLink, Plus, RefreshCw, CheckCircle2, BarChart3, Archive, Image as ImageIcon } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import './merchMarketing.css';

const CHANNELS = ['Facebook Page','Facebook Group','Personal Facebook','Instagram','Stories','Short video','Calloway Brief','Website banner','Push','Email','Other','Planning'] as const;
const STATUS = { draft:'Draft', approved:'Approved for review', scheduled:'Scheduled internally', published:'Publication recorded', archived:'Archived' } as const;
type Status = keyof typeof STATUS;
type Edit = { campaign:string; title:string; channel:string; planned_date:string; planned_time:string|null; copy:string; destination:string; asset_url:string; asset_label:string; preview_file:string; notes:string };
type Campaign = Edit & { id:string; source_key:string; status:Status; revision:number; version:number; approved_revision:number|null; approved_at:string|null; published_at:string|null; publication_ref:string; updated_at:string };
type Metric = { id:string; campaign_id:string; observed_on:string; source:string; impressions:number|null; clicks:number|null; attributed_orders:number|null; attributed_revenue_cents:number|null; spend_cents:number|null; notes:string };
type Summary = { since:string; shop_views:number; recorded_revenue_cents:number; recorded_expenses_cents:number; recorded_units:number };
const hub = () => supabase().schema('hub');
const today = () => {
  const p = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts();
  return ['year','month','day'].map(t=>p.find(x=>x.type===t)?.value).join('-');
};
const ctStamp = () => new Date().toISOString();
const dollars=(c:number|null|undefined)=>c==null?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
const count=(n:number|null|undefined)=>n==null?'—':n.toLocaleString();
const errText=(e:unknown)=>e instanceof Error?e.message:String((e as {message?:string})?.message??'The request could not be completed.');
const dateLabel=(d:string)=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'});
const timeLabel=(s:string|null)=>s?new Date('2000-01-01T'+s.slice(0,5)+':00Z').toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:'UTC'})+' CT':'Time TBD';
const monthStart=(d:string)=>d.slice(0,7)+'-01';
const monthStep=(m:string, n:number)=>{const d=new Date(m+'T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,10)};
const monthTitle=(m:string)=>new Date(m+'T12:00:00Z').toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
const calendarDates=(m:string)=>{
  const d=new Date(m+'T12:00:00Z'), offset=d.getUTCDay();
  return Array.from({length:42},(_,i)=>{const c=new Date(d);c.setUTCDate(1-offset+i);return c.toISOString().slice(0,10)});
};
const assetHref=(s:string)=>/^https:\/\/chatgpt\.com\/library\?file_id=libfile[_-][a-zA-Z0-9-]+&account_id=personal$/.test(s)?s:'';
const shopHref=(s:string)=>/^https:\/\/(opencalloway\.org|shop\.opencalloway\.org|open-calloway\.printify\.me)(\/|$)/.test(s)?s:'';
const previewHref=(s:string)=>/^[a-zA-Z0-9][a-zA-Z0-9-]*\.webp$/.test(s)?import.meta.env.BASE_URL+'shop-art/'+s:'';
const PREVIEWS = [['','No preview'],['open-calloway-shop-launch.webp','Launch graphic'],['Square-to-Lake.webp','Square to the Lake'],['Murray.webp','Murray'],['Lake.webp','Kentucky Lake'],['04-I-Read-the.webp','Meeting minutes'],['03-Democracy.webp','Democracy Requires Receipts'],['Official-Hub-Mark.webp','Official Hub mark'],['Official-Hub-Dark.webp','Official Hub dark'],['Square-Valentine.webp','Valentine square'],['Motion-Valentine.webp','Valentine sticker'],['2027-03-17.webp','St. Patrick’s'],['2027-03-28.webp','Easter'],['2027-04-22.webp','Earth Day'],['2027-05-09.webp','Mother’s Day'],['2027-06-20.webp','Father’s Day'],['2027-07-04.webp','Independence Day']];
const blankEdit=():Edit=>({campaign:'',title:'',channel:'Facebook Page',planned_date:today(),planned_time:null,copy:'',destination:'',asset_url:'',asset_label:'',preview_file:'',notes:''});
function editFrom(c:Campaign):Edit { const {campaign,title,channel,planned_date,planned_time,copy,destination,asset_url,asset_label,preview_file,notes}=c; return {campaign,title,channel,planned_date,planned_time,copy,destination,asset_url,asset_label,preview_file,notes} }
function Badge({status}:{status:Status}){return <span className={'badge '+(status==='published'?'ok':status==='scheduled'?'accent':status==='draft'?'warn':'')}>{STATUS[status]}</span>}
function Stat({label,value,sub}:{label:string;value:string;sub?:string}){return <div className="stat"><div className="label">{label}</div><div className="value">{value}</div>{sub&&<div className="sub">{sub}</div>}</div>}

export default function MerchMarketing(){
 const [rows,setRows]=useState<Campaign[]>([]),[metrics,setMetrics]=useState<Metric[]>([]),[summary,setSummary]=useState<Summary|null>(null);
 const [loadError,setLoadError]=useState(''),[summaryError,setSummaryError]=useState(''),[metricError,setMetricError]=useState(''),[message,setMessage]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(true),[working,setWorking]=useState(false);
 const [month,setMonth]=useState(()=>monthStart(today())),[view,setView]=useState<'calendar'|'queue'|'performance'>('calendar'),[status,setStatus]=useState<'all'|Status>('all'),[channel,setChannel]=useState('all'),[search,setSearch]=useState(''),[selectedDay,setSelectedDay]=useState(''),[selected,setSelected]=useState<string|null>(null);
 const [editing,setEditing]=useState<{existing:Campaign|null;values:Edit}|null>(null),[publishRef,setPublishRef]=useState(''),[days,setDays]=useState(30);
 const [metric,setMetric]=useState({observed_on:today(),source:'',impressions:'',clicks:'',attributed_orders:'',attributed_revenue_cents:'',spend_cents:'',notes:''});
 const [recordTime,setRecordTime]=useState(false);
 const refresh=useCallback(async()=>{
   setLoading(true);setLoadError('');
   try{const {data,error}=await hub().from('merch_campaigns').select('id,source_key,campaign,title,channel,planned_date,planned_time,copy,destination,asset_url,asset_label,preview_file,notes,status,revision,version,approved_revision,approved_at,published_at,publication_ref,updated_at').order('planned_date').order('planned_time',{nullsFirst:false}).limit(1000);
     if(error)throw error;setRows((data??[]) as Campaign[]);
   }catch(e){setLoadError(errText(e));}finally{setLoading(false)}
 },[]);
 const refreshMetrics=useCallback(async()=>{
   setMetricError('');
   try{const {data,error}=await hub().from('merch_campaign_metrics').select('id,campaign_id,observed_on,source,impressions,clicks,attributed_orders,attributed_revenue_cents,spend_cents,notes').order('observed_on',{ascending:false}).order('created_at',{ascending:false}).limit(1000);if(error)throw error;setMetrics((data??[]) as Metric[])}
   catch(e){setMetricError(errText(e))}
 },[]);
 const refreshSummary=useCallback(async()=>{
   setSummaryError('');setSummary(null);
   try{const {data,error}=await hub().rpc('merch_campaign_summary',{p_days:days});if(error)throw error;setSummary(data as Summary)}
   catch(e){setSummaryError(errText(e))}
 },[days]);
 useEffect(()=>{void refresh();void refreshMetrics()},[refresh,refreshMetrics]);
 useEffect(()=>{void refreshSummary()},[refreshSummary]);
 const current=rows.find(c=>c.id===selected)??null;
 const filtered=useMemo(()=>rows.filter(c=>!c.source_key.startsWith('asset:')&&(status==='all'?c.status!=='archived':c.status===status)&&(channel==='all'||c.channel===channel)&&(!search||[c.title,c.campaign,c.channel,c.copy].join(' ').toLowerCase().includes(search.toLowerCase()))),[rows,status,channel,search]);
 const active=rows.filter(c=>c.status!=='archived'&&!c.source_key.startsWith('asset:'));
 const upcoming=active.filter(c=>c.planned_date>=today()&&c.status!=='published');
 const queue=filtered.filter(c=>c.status==='draft'&&c.channel!=='Planning');
 const visible=filtered.filter(c=>view==='queue'?c.status==='draft'&&c.channel!=='Planning':selectedDay?c.planned_date===selectedDay:c.planned_date.slice(0,7)===month.slice(0,7));
 const currentMetrics=metrics.filter(m=>m.campaign_id===selected);
 const show=(c:Campaign)=>{setSelected(c.id);setEditing(null);setPublishRef('');setRecordTime(false);setError('');setMessage('')};
 const startNew=()=>{setEditing({existing:null,values:{...blankEdit(),planned_date:selectedDay||today()}});setSelected(null);setError('');setMessage('')};
 const startEdit=(c:Campaign)=>{setEditing({existing:c,values:editFrom(c)});setError('');setMessage('')};
 const setValue=(k:keyof Edit,v:string|null)=>setEditing(prev=>prev?{...prev,values:{...prev.values,[k]:v}}:prev);
 const clear=()=>{setEditing(null);setError('')};
 async function save(e:FormEvent){
   e.preventDefault();if(!editing||working)return;setWorking(true);setError('');setMessage('');
   try{
     const values={...editing.values,campaign:editing.values.campaign.trim(),title:editing.values.title.trim(),copy:editing.values.copy.trim(),destination:editing.values.destination.trim(),asset_url:editing.values.asset_url.trim(),asset_label:editing.values.asset_label.trim(),notes:editing.values.notes.trim(),planned_time:editing.values.planned_time||null};
     if(!values.campaign||!values.title||!values.planned_date)throw new Error('Campaign, title, and date are required.');
     if(values.destination&&!shopHref(values.destination))throw new Error('Use an approved Open Calloway shop URL.');
     if(values.asset_url&&!assetHref(values.asset_url))throw new Error('Use a private ChatGPT Library file link including account_id=personal.');
     if(values.preview_file&&!previewHref(values.preview_file))throw new Error('Invalid creative preview.');
     let result;
     if(editing.existing){
       result=await hub().from('merch_campaigns').update({...values,status:'draft'}).eq('id',editing.existing.id).eq('version',editing.existing.version).select('id').maybeSingle();
     }else{
       result=await hub().from('merch_campaigns').insert({...values,source_key:'manual:'+crypto.randomUUID()}).select('id').single();
     }
     if(result.error)throw result.error;if(!result.data)throw new Error('This draft changed in another session. Refresh and reopen it before editing.');
     setSelected(result.data.id);setMonth(monthStart(values.planned_date));setSelectedDay('');setStatus('all');setEditing(null);setMessage('Saved as an internal draft. Changed content requires a new approval.');await refresh();
   }catch(e){setError(errText(e))}finally{setWorking(false)}
 }
 async function transition(c:Campaign,next:Status){
   if(working)return;setWorking(true);setError('');setMessage('');
   try{
     const fields:Record<string,unknown>={status:next};
     if(next==='published'){if(!recordTime||!publishRef.trim())throw new Error('Confirm the actual publication and enter a source reference.');fields.published_at=ctStamp();fields.publication_ref=publishRef.trim()}
     const {data,error}=await hub().from('merch_campaigns').update(fields).eq('id',c.id).eq('version',c.version).select('id').maybeSingle();
     if(error)throw error;if(!data)throw new Error('This record has changed. Refresh before approving or updating it.');
     setMessage(next==='scheduled'?'Scheduled in the internal calendar only. Nothing will send automatically.':next==='published'?'Manual publication recorded. No message was sent by this application.':'Status updated.');setPublishRef('');setRecordTime(false);await refresh();
   }catch(e){setError(errText(e))}finally{setWorking(false)}
 }
 async function copyText(text:string){try{await navigator.clipboard.writeText(text);setMessage('Copied to clipboard. Nothing published.')}catch{setError('Clipboard is not available. Select the copy manually.')}}
 async function saveMetric(e:FormEvent){
   e.preventDefault();if(!current||working)return;setWorking(true);setError('');setMessage('');
   try{
    const parse=(s:string,scale=1)=>{if(!s.trim())return null;const n=Number(s)*scale;if(!Number.isFinite(n)||n<0||n>2147483647||Math.abs(n-Math.round(n))>1e-6)throw new Error('Enter nonnegative whole counts or amounts with up to two decimal places.');return Math.round(n)};
    const data={campaign_id:current.id,observed_on:metric.observed_on,source:metric.source.trim(),impressions:parse(metric.impressions),clicks:parse(metric.clicks),attributed_orders:parse(metric.attributed_orders),attributed_revenue_cents:parse(metric.attributed_revenue_cents,100),spend_cents:parse(metric.spend_cents,100),notes:metric.notes.trim()};
    if(!data.source||!data.observed_on||Object.values(data).slice(3,8).every(v=>v===null))throw new Error('A date, evidence source, and at least one observed metric are required.');
    const {error}=await hub().from('merch_campaign_metrics').insert(data);if(error)throw error;
    setMetric({observed_on:today(),source:'',impressions:'',clicks:'',attributed_orders:'',attributed_revenue_cents:'',spend_cents:'',notes:''});setMessage('Evidence-backed snapshot recorded.');await refreshMetrics();
   }catch(e){setError(errText(e))}finally{setWorking(false)}
 }
 const changeMonth=(n:number)=>{setMonth(m=>monthStep(m,n));setSelectedDay('')};
 const details=editing?.values;
 const openKey=editing?('edit:'+(editing.existing?.id??'new')):selected;
 useEffect(()=>{if(openKey)document.getElementById('mm-campaign-detail')?.scrollIntoView({block:'start',behavior:'smooth'})},[openKey]);
 const resources=rows.filter(c=>c.source_key.startsWith('asset:')&&assetHref(c.asset_url));
 return <section className="mm">
  <div className="mm-heading card brand"><div><div className="eyebrow">Open Calloway Shop</div><h2>Marketing Center</h2><p>Campaign calendar, creative drafts, approvals and results.</p></div><div className="mm-actions"><button className="btn small" onClick={()=>{void refresh();void refreshMetrics();void refreshSummary()}} disabled={loading}><RefreshCw size={15}/> Refresh</button><button className="btn primary" onClick={startNew}><Plus size={17}/> New draft</button></div></div>
  <div className="notice warn small"><strong>Manual publishing only.</strong> Approval and scheduling are internal planning controls. Send or publish through an authorized channel yourself; no external account, email, push, or payment action is connected.</div>
  {loadError&&<p role="alert" className="notice bad">Campaigns unavailable: {loadError}</p>}
  <div className="mm-stats">
   <Stat label="Upcoming plans" value={count(loadError?null:upcoming.length)} sub="Includes review milestones"/>
   <Stat label="Awaiting approval" value={count(loadError?null:active.filter(c=>c.status==='draft'&&c.channel!=='Planning').length)}/>
   <Stat label="Scheduled internally" value={count(loadError?null:active.filter(c=>c.status==='scheduled').length)}/>
   <Stat label="Manual publication records" value={count(loadError?null:active.filter(c=>c.status==='published').length)} sub="Not verified external totals"/>
  </div>
  <div className="mm-tabs" role="group" aria-label="Marketing views">
   <button className={'btn '+(view==='calendar'?'primary':'')} aria-pressed={view==='calendar'} onClick={()=>setView('calendar')}><CalendarDays size={16}/> Calendar</button>
   <button className={'btn '+(view==='queue'?'primary':'')} aria-pressed={view==='queue'} onClick={()=>{setView('queue');setStatus('all')}}><CheckCircle2 size={16}/> Approval queue</button>
   <button className={'btn '+(view==='performance'?'primary':'')} aria-pressed={view==='performance'} onClick={()=>setView('performance')}><BarChart3 size={16}/> Performance</button>
  </div>
  {view==='performance'?<div className="card">
   <div className="row between"><h3>Shop performance</h3><label className="field"><span>Reporting period</span><select className="input" value={days} onChange={e=>setDays(Number(e.target.value))}>{[7,30,90].map(d=><option value={d} key={d}>{d} days</option>)}</select></label></div>
   {summaryError&&<p className="notice bad" role="alert">Performance unavailable: {summaryError}</p>}
   <div className="mm-stats"><Stat label="Hub shop page views" value={count(summary?.shop_views)} sub="Existing bot-filtered analytics"/><Stat label="Recorded revenue" value={dollars(summary?.recorded_revenue_cents)}/><Stat label="Recorded net contribution" value={summary?dollars(summary.recorded_revenue_cents-summary.recorded_expenses_cents):'—'} sub="After recorded expenses only"/><Stat label="Recorded units sold" value={count(summary?.recorded_units)}/></div>
   <p className="small muted">Since {summary?.since??'—'} · source: Hub analytics and confirmed merchandise ledger. These are store totals; no conversion attribution to a campaign. Unrecorded overhead remains unknown.</p>
   <h3>Campaign evidence snapshots</h3>
   {metricError&&<p role="alert" className="notice bad">{metricError}</p>}
   {metrics.length===0?<p className="muted">No verified channel results recorded yet. After manually publishing, select the campaign and record documented metrics. Blank fields mean unknown, not zero.</p>:<div className="table-wrap"><table className="data"><thead><tr>{['Campaign','Snapshot date','Source','Impressions','Clicks','Attributed orders','Attributed revenue','Spend'].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{metrics.map(m=><tr key={m.id}><td><button className="btn small" onClick={()=>{const c=rows.find(r=>r.id===m.campaign_id);if(c)show(c)}}>{rows.find(r=>r.id===m.campaign_id)?.title??'Campaign'}</button></td><td>{m.observed_on}</td><td>{m.source}</td><td>{count(m.impressions)}</td><td>{count(m.clicks)}</td><td>{count(m.attributed_orders)}</td><td>{dollars(m.attributed_revenue_cents)}</td><td>{dollars(m.spend_cents)}</td></tr>)}</tbody></table></div>}
   <p className="tiny muted">Snapshots may overlap; never sum them as unique totals. The application does not infer revenue from clicks or payout transfers.</p>
  </div>:<>
  <div className="mm-filters"><label className="field"><span>Search campaigns</span><input className="input" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search title or copy"/></label><label className="field"><span>Channel</span><select className="input" value={channel} onChange={e=>setChannel(e.target.value)}><option value="all">All channels</option>{CHANNELS.map(c=><option key={c}>{c}</option>)}</select></label>{view==='calendar'&&<label className="field"><span>Status</span><select className="input" value={status} onChange={e=>setStatus(e.target.value as 'all'|Status)}><option value="all">Active records</option>{Object.entries(STATUS).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>}</div>
  {view==='calendar'&&<div className="card mm-calendar"><div className="row between"><h3>{monthTitle(month)}</h3><div className="row"><button className="btn small" aria-label="Previous month" onClick={()=>changeMonth(-1)}><ChevronLeft size={16}/></button><button className="btn small" onClick={()=>{setMonth(monthStart(today()));setSelectedDay('')}}>Today</button><button className="btn small" aria-label="Next month" onClick={()=>changeMonth(1)}><ChevronRight size={16}/></button></div></div>
   <div className="mm-calendar-grid">
    {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=><div className="mm-day-name" key={d}>{d}</div>)}
    {calendarDates(month).map(d=>{const items=filtered.filter(c=>c.planned_date===d);return <button type="button" key={d} aria-label={dateLabel(d)+', '+items.length+' campaign items'} aria-pressed={selectedDay===d} className={'mm-day '+(d.slice(0,7)!==month.slice(0,7)?'outside ':'')+(d===today()?'today ':'')+(selectedDay===d?'selected':'')} onClick={()=>setSelectedDay(selectedDay===d?'':d)}><span className="mm-date">{Number(d.slice(-2))}</span>{items.slice(0,2).map(c=><span key={c.id} className={'mm-event '+c.status} title={c.title}>{c.title}</span>)}{items.length>2&&<span className="mm-more">+{items.length-2} more</span>}{items.length>0&&<span className="mm-mobile-count">{items.length}</span>}</button>})}
   </div><p className="tiny muted">Dates are Central Time. Select a day to inspect its campaign items.</p>
  </div>}
  <div className="mm-agenda"><div className="row between"><h3>{view==='queue'?'Drafts awaiting review':selectedDay?dateLabel(selectedDay):monthTitle(month)+' agenda'}</h3>{selectedDay&&view==='calendar'&&<button className="btn small" onClick={()=>setSelectedDay('')}>Show whole month</button>}</div>
  {loading?<p className="muted">Loading campaign records…</p>:visible.length===0?<div className="card"><p className="muted">{view==='queue'?'No drafts match your filters.':'No campaign items match this date and filter.'}</p></div>:visible.map(c=><button type="button" key={c.id} className={'mm-agenda-item '+(selected===c.id?'selected':'')} onClick={()=>show(c)}>
   <div className="mm-agenda-date"><strong>{dateLabel(c.planned_date)}</strong><span>{timeLabel(c.planned_time)}</span></div>
   <div className="mm-agenda-copy"><strong>{c.title}</strong><span>{c.campaign} · {c.channel}</span></div>
   <div className="mm-agenda-status"><Badge status={c.status}/>{c.planned_date<today()&&['draft','approved','scheduled'].includes(c.status)&&c.channel!=='Planning'&&<span className="tiny muted">Date passed · verify before posting</span>}</div>
  </button>)}</div>
  {view==='queue'&&<p className="small muted">{queue.length} draft(s) matching filters. Edits invalidate prior approval; past-due drafts must not be sent blindly.</p>}
  </>}
  {(current||editing)&&<div className="card mm-detail" id="mm-campaign-detail" aria-label="Campaign detail">
   <div className="row between"><h3>{editing?(editing.existing?'Edit campaign draft':'Create campaign draft'):current?.title}</h3><button className="btn small" disabled={working} onClick={()=>{setSelected(null);clear()}}>Close</button></div>
   {error&&<p role="alert" className="notice bad">{error}</p>}{message&&<p role="status" className="notice ok">{message}</p>}
   {editing&&details?<form onSubmit={save}>
    <div className="mm-form-grid"><label className="field"><span>Campaign name</span><input className="input" required maxLength={120} value={details.campaign} onChange={e=>setValue('campaign',e.target.value)}/></label><label className="field"><span>Item title</span><input className="input" required maxLength={180} value={details.title} onChange={e=>setValue('title',e.target.value)}/></label><label className="field"><span>Channel</span><select className="input" value={details.channel} onChange={e=>setValue('channel',e.target.value)}>{CHANNELS.map(c=><option key={c}>{c}</option>)}</select></label><label className="field"><span>Date (CT)</span><input className="input" type="date" required value={details.planned_date} onChange={e=>setValue('planned_date',e.target.value)}/></label><label className="field"><span>Time (CT, optional)</span><input className="input" type="time" value={details.planned_time?.slice(0,5)??''} onChange={e=>setValue('planned_time',e.target.value||null)}/></label><label className="field"><span>Preview artwork</span><select className="input" value={details.preview_file} onChange={e=>setValue('preview_file',e.target.value)}>{PREVIEWS.map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></label></div>
    <label className="field"><span>Ready-to-review copy</span><textarea className="input" rows={7} maxLength={16000} value={details.copy} onChange={e=>setValue('copy',e.target.value)}/></label>
    <label className="field"><span>Destination shop URL</span><input className="input" type="url" maxLength={2000} value={details.destination} onChange={e=>setValue('destination',e.target.value)}/></label>
    <label className="field"><span>Original creative / file name</span><input className="input" maxLength={250} value={details.asset_label} onChange={e=>setValue('asset_label',e.target.value)}/></label>
    <label className="field"><span>Private Library link (optional)</span><input className="input" type="url" value={details.asset_url} onChange={e=>setValue('asset_url',e.target.value)} placeholder="https://chatgpt.com/library?file_id=…&account_id=personal"/></label>
    <label className="field"><span>Internal notes, audience consent, supplier checks</span><textarea className="input" rows={3} maxLength={4000} value={details.notes} onChange={e=>setValue('notes',e.target.value)}/></label>
    <p className="small muted">Saving changes resets approval to Draft. No customer information or account credentials.</p><div className="row wrap"><button className="btn primary" type="submit" disabled={working}>{working?'Saving…':'Save draft'}</button><button className="btn" type="button" onClick={clear} disabled={working}>Cancel</button></div>
   </form>:current&&<>
    <div className="row wrap"><Badge status={current.status}/><span className="small muted">{current.channel} · {dateLabel(current.planned_date)} · {timeLabel(current.planned_time)} · revision {current.revision}</span></div>
    <div className="mm-preview-grid">
      <div className="mm-preview">{previewHref(current.preview_file)?<img src={previewHref(current.preview_file)} alt="Representative campaign or product artwork" loading="lazy"/>:<div className="mm-empty-preview"><ImageIcon size={28}/> No artwork preview selected</div>}<p className="tiny muted">Representative public artwork. Use the original linked asset for final creative.</p>{assetHref(current.asset_url)&&<a className="btn small" href={assetHref(current.asset_url)} target="_blank" rel="noopener noreferrer"><ExternalLink size={14}/> Open {current.asset_label||'original creative'} in Library</a>}</div>
      <div><h4>Campaign copy</h4><div className="mm-copy">{current.copy||'No channel copy drafted yet.'}</div><div className="row wrap"><button className="btn small" onClick={()=>copyText(current.copy)} disabled={!current.copy}><Clipboard size={15}/> Copy text</button>{shopHref(current.destination)&&<a href={shopHref(current.destination)} target="_blank" rel="noopener noreferrer" className="btn small"><ExternalLink size={14}/> Shop destination</a>}</div></div>
    </div>
    {current.notes&&<div className="mm-notes"><strong>Internal notes</strong><p>{current.notes}</p></div>}
    {current.approved_at&&<p className="small muted">Approval recorded for revision {current.approved_revision}.</p>}
    {current.status==='published'?<p className="notice ok small">Publication manually recorded: {current.published_at?new Date(current.published_at).toLocaleString('en-US',{timeZone:'America/Chicago'}):'—'} CT. Evidence: {current.publication_ref}</p>:<div className="row wrap">
      <button className="btn" disabled={working} onClick={()=>startEdit(current)}>Edit draft</button>
      {current.status==='draft'&&current.channel!=='Planning'&&<button className="btn primary" disabled={working||!current.copy.trim()} onClick={()=>transition(current,'approved')}><CheckCircle2 size={16}/> Approve revision {current.revision}</button>}
      {current.status==='approved'&&<button className="btn primary" disabled={working||!current.planned_time} onClick={()=>transition(current,'scheduled')}><CalendarDays size={16}/> Add to internal schedule</button>}
      {current.status==='scheduled'&&<button className="btn" disabled={working} onClick={()=>transition(current,'draft')}>Return to draft</button>}
      {current.status==='approved'&&<button className="btn" disabled={working} onClick={()=>transition(current,'draft')}>Withdraw approval</button>}
      {current.status==='archived'?<button className="btn" disabled={working} onClick={()=>transition(current,'draft')}>Restore draft</button>:<button className="btn small" disabled={working} onClick={()=>transition(current,'archived')}><Archive size={15}/> Archive</button>}
    </div>}
    {['approved','scheduled'].includes(current.status)&&<div className="mm-notes"><h4>Record an externally published campaign</h4><p className="small muted">Only after you have posted through the real channel. This is not a publish button.</p><label className="field"><span>Post link or verifiable publication reference</span><input className="input" maxLength={1500} value={publishRef} onChange={e=>setPublishRef(e.target.value)} /></label><label className="row wrap small"><input type="checkbox" checked={recordTime} onChange={e=>setRecordTime(e.target.checked)}/> I confirm this exact revision has been published externally now.</label><button className="btn" disabled={working||!recordTime||!publishRef.trim()} onClick={()=>transition(current,'published')}>Record publication</button></div>}
    {current.status==='published'&&<form className="mm-notes" onSubmit={saveMetric}><h4>Record verified campaign results</h4><p className="small muted">Use actual platform reports only. Leave unknown values blank. Do not attribute sales without source evidence.</p><div className="mm-form-grid"><label className="field"><span>Observed on</span><input className="input" type="date" max={today()} required value={metric.observed_on} onChange={e=>setMetric(m=>({...m,observed_on:e.target.value}))}/></label><label className="field"><span>Report / evidence reference</span><input className="input" required maxLength={500} value={metric.source} onChange={e=>setMetric(m=>({...m,source:e.target.value}))}/></label>{([['impressions','Impressions'],['clicks','Clicks'],['attributed_orders','Attributed orders'],['attributed_revenue_cents','Attributed revenue ($)'],['spend_cents','Actual spend ($)']] as const).map(([k,l])=><label className="field" key={k}><span>{l}</span><input className="input" type="number" min="0" step={k.endsWith('_cents')?'0.01':'1'} value={metric[k]} onChange={e=>setMetric(m=>({...m,[k]:e.target.value}))}/></label>)}</div><label className="field"><span>Notes (no customer data)</span><input className="input" maxLength={1000} value={metric.notes} onChange={e=>setMetric(m=>({...m,notes:e.target.value}))}/></label><button className="btn primary" type="submit" disabled={working}>Record snapshot</button>{currentMetrics.length>0&&<p className="small muted">{currentMetrics.length} snapshot(s) recorded for this campaign.</p>}</form>}
   </>}
  </div>}
  {!current&&!editing&&(message||error)&&<p role="status" className={error?'notice bad':'notice ok'}>{error||message}</p>}
  <div className="card mm-resources"><h3>Campaign files &amp; workflow</h3><div className="mm-resource-grid">{resources.map(c=><a key={c.id} className="btn small" href={assetHref(c.asset_url)} target="_blank" rel="noopener noreferrer">{c.title}<ExternalLink size={14}/></a>)}</div><p className="small muted">Open original creative from each campaign record. Library links require your private Library session. Coordinate with the weekly holiday planning routine and Calloway Brief. Commemorations are not sales pushes. No delivery guarantees.</p></div>
 </section>
}
