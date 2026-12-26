import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Section } from '../../components/ui';

type Payment = { charge_id:string; received_at:string; kind:'one_time'|'monthly'|'owner'; contributor_name:string|null; contributor_email:string|null; amount_cents:number; fee_cents:number|null; refund_cents:number; net_cents:number|null; payment_status:string; receipt_status:string; ack_status:string; owner_notified_at:string|null; verified_at:string };
type Preference = {email:string; impact_opt_in:boolean};
type Expense = {id:string; occurred_on:string; category:string; amount_cents:number; reference:string; note:string|null};
type CostSource={reference:string;vendor:string;category:string;description:string;record_kind:'bill'|'watch'|'usage';billed_on:string|null;amount_cents:number|null;monthly_base_cents:number|null;next_review_on:string|null;attribution:string;source:string;note:string|null};
const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const money=(n:number|null)=>n===null?'Not verified':usd.format(n/100);
const ctDay=(s:string)=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(s));return ['year','month','day'].map(k=>p.find(x=>x.type===k)?.value).join('-')};
const sum=(v:(number|null)[])=>v.every((n):n is number=>n!==null)?v.reduce((a,b)=>a+b,0):null;
const adjusted=(p:Payment)=>p.payment_status==='disputed'?null:p.net_cents===null?null:p.net_cents-p.refund_cents;
const readable=(s:string)=>s.replace(/_/g,' ');
const today=()=>ctDay(new Date().toISOString());
function csvCell(value:unknown){let s=String(value??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
function downloadCsv(name:string,rows:unknown[][]){const blob=new Blob([rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}

export default function AdminContributors(){
 const [payments,setPayments]=useState<Payment[]>([]),[preferences,setPreferences]=useState<Preference[]>([]),[expenses,setExpenses]=useState<Expense[]>([]),[costSources,setCostSources]=useState<CostSource[]>([]);
 const [period,setPeriod]=useState('year'),[from,setFrom]=useState(today),[to,setTo]=useState(today);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[checked,setChecked]=useState('');
 const refresh=useCallback(async()=>{
  setLoading(true);setError('');
  try{
   const db=supabase().schema('hub');
   // Paginate all three private ledgers rather than silently capping reports.
   const list=async <T,>(table:string,columns:string,sort:string,id:string):Promise<T[]>=>{
    const rows:T[]=[];for(let offset=0;;offset+=500){
     const {data,error}=await db.from(table).select(columns).order(sort,{ascending:false}).order(id,{ascending:true}).range(offset,offset+499);
     if(error)throw Error(error.message);const page=(data??[]) as unknown as T[];rows.push(...page);if(page.length<500)return rows;
    }
   };
   const [p,c,e,b]=await Promise.all([
    list<Payment>('contributor_payments','charge_id,received_at,kind,contributor_name,contributor_email,amount_cents,fee_cents,refund_cents,net_cents,payment_status,receipt_status,ack_status,owner_notified_at,verified_at','received_at','charge_id'),
    list<Preference>('contributor_preferences','email,impact_opt_in','email','email'),
    list<Expense>('contributor_expenses','id,occurred_on,category,amount_cents,reference,note','occurred_on','id'),
    list<CostSource>('contributor_cost_sources','reference,vendor,category,description,record_kind,billed_on,amount_cents,monthly_base_cents,next_review_on,attribution,source,note','record_kind','reference')
   ]);
   setPayments(p);setPreferences(c);setExpenses(e);setCostSources(b);setChecked(new Date().toISOString());
  }catch(e){setError(e instanceof Error?e.message:'Private ledger unavailable');setPayments([]);setPreferences([]);setExpenses([]);setCostSources([])}finally{setLoading(false)}
 },[]);
 useEffect(()=>{void refresh()},[refresh]);
 const now=today();
 const inPeriod=(d:string)=>period==='all'||(period==='today'?d===now:period==='month'?d.slice(0,7)===now.slice(0,7):period==='year'?d.slice(0,4)===now.slice(0,4):d>=from&&d<=to);
 const rows=payments.filter(p=>inPeriod(ctDay(p.received_at)));
 const gifts=rows.filter(p=>p.kind!=='owner'), owners=rows.filter(p=>p.kind==='owner');
 const spent=expenses.filter(e=>inPeriod(e.occurred_on)), optIn=useMemo(()=>new Set(preferences.filter(p=>p.impact_opt_in).map(p=>p.email)),[preferences]);
 const bills=costSources.filter(x=>x.record_kind==='bill'&&x.billed_on&&inPeriod(x.billed_on)).sort((a,b)=>(b.billed_on??'').localeCompare(a.billed_on??''));
 const watch=costSources.filter(x=>x.record_kind!=='bill');
 const gross=sum(gifts.map(p=>p.amount_cents)), fees=sum(gifts.map(p=>p.fee_cents)), refunds=sum(gifts.map(p=>p.refund_cents)), net=sum(gifts.map(adjusted));
 const distinct=new Set(gifts.map(p=>p.contributor_email?.toLowerCase()).filter(Boolean)).size;
 const stats=[['External contributions',money(gross)],['Verified processing fees',money(fees)],['Recorded refunds',money(refunds)],['Net after recorded fees and refunds',money(net)],['External payments',String(gifts.length)],['Identified contributors',String(distinct)],['Monthly payments',String(gifts.filter(p=>p.kind==='monthly').length)],['Owner funding (gross)',money(sum(owners.map(p=>p.amount_cents)))]];
 function exportReport(){downloadCsv('Open-Calloway-private-contribution-report-'+now+'.csv',[
  ['Private contribution report','Central Time',period],['Gross external',money(gross)],['Processing fees',money(fees)],['Refunds',money(refunds)],['Net after recorded fees/refunds',money(net)],['Owner funding gross',money(sum(owners.map(p=>p.amount_cents)))],['Recorded operating expenses',spent.length?money(sum(spent.map(e=>e.amount_cents))):'No verified entries; not established as zero'],[],
  ['Date CT','Contributor','Type','Gross USD','Fee USD','Refund USD','Net USD','Payment status','Receipt','Acknowledgment','Owner notification','Impact opt-in'],
  ...rows.map(p=>[ctDay(p.received_at),p.contributor_name??'Name unavailable',readable(p.kind),money(p.amount_cents),money(p.fee_cents),money(p.refund_cents),money(adjusted(p)),readable(p.payment_status),readable(p.receipt_status),readable(p.ack_status),p.owner_notified_at?'Recorded':'Pending',p.contributor_email&&optIn.has(p.contributor_email.toLowerCase())?'Yes':'No']),[],
  ['Expense date','Category','Amount','Verified reference'],...spent.map(e=>[e.occurred_on,e.category,money(e.amount_cents),e.reference]),[],['Expense evidence and watchlist — not counted unless attributed'],['Vendor','Category','Description','Type','Billed date','Evidence amount','Monthly amount (not incurred)','Next review','Attribution','Source','Note'],...[...bills,...watch].map(e=>[e.vendor,e.category,e.description,e.record_kind,e.billed_on??'',money(e.amount_cents),money(e.monthly_base_cents),e.next_review_on??'',readable(e.attribution),e.source,e.note??''])]);}
 return <>
  <div className="card brand"><h2>Contributor operations</h2><p>Private giving ledger and stewardship workflow. Steward checks verified Stripe support payments hourly, records acknowledgments and receipt evidence, and tracks opt-in impact updates. Merchandise is reported separately.</p></div>
  <Section title="Contribution reports" action={<button className="btn small" disabled={loading} onClick={refresh}>{loading?'Refreshing…':'Refresh ledger'}</button>}/>
  <div className="card">
   <div className="row wrap"><label className="field"><span>Period (Central Time)</span><select className="input" value={period} onChange={e=>setPeriod(e.target.value)}>{[['today','Today'],['month','Month to date'],['year','Year to date'],['all','All contributions'],['custom','Custom dates']].map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>{period==='custom'&&<><label className="field"><span>From</span><input type="date" className="input" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="field"><span>To</span><input type="date" className="input" value={to} onChange={e=>setTo(e.target.value)}/></label></>}<button className="btn small" onClick={exportReport} disabled={loading||!!error||!checked||(period==='custom'&&from>to)}>Export private CSV</button></div>
   {error?<p role="alert">Unable to load the private ledger: {error}</p>:loading&&!checked?<p>Loading verified contribution records…</p>:<>
    <div className="grid cols-4">{stats.map(([label,value])=><div className="stat" key={label}><div className="label">{label}</div><div className="value">{value}</div></div>)}</div>
    <p className="small muted">Figures reflect recorded Stripe payments, not bank payouts or profit. Net is before Hub operating expenses; disputed amounts and missing fee/net data are marked unverified. Refund adjustments depend on verified Stripe records.</p>
    <p className="small muted">Last ledger read {checked?new Date(checked).toLocaleString('en-US',{timeZone:'America/Chicago'})+' CT':'—'}. {gifts.filter(p=>p.receipt_status!=='confirmed').length} receipt deliveries unconfirmed; {gifts.filter(p=>['pending','sending','review'].includes(p.ack_status)).length} acknowledgment records need follow-up.</p>
   </>}
  </div>
  <Section title="Private contributor ledger"/>
  <div className="card">{error?<p>Ledger unavailable.</p>:!rows.length?<p>{loading?'Loading…':'No recorded payments in this period.'}</p>:<div className="table-wrap"><table className="data"><thead><tr>{['Date (CT)','Contributor','Type','Gross','Fee','Refund','Net','Payment','Receipt','Thank-you','Owner notice','Impact opt-in'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(p=><tr key={p.charge_id}><td>{ctDay(p.received_at)}</td><td>{p.contributor_name??'Name unavailable'}</td><td>{readable(p.kind)}</td><td>{money(p.amount_cents)}</td><td>{money(p.fee_cents)}</td><td>{money(p.refund_cents)}</td><td>{money(adjusted(p))}</td><td>{readable(p.payment_status)}</td><td>{readable(p.receipt_status)}</td><td>{readable(p.ack_status)}</td><td>{p.owner_notified_at?'Recorded':'Pending'}</td><td>{p.contributor_email&&optIn.has(p.contributor_email.toLowerCase())?'Yes':'No'}</td></tr>)}</tbody></table></div>}<p className="small muted">Contributor names are private. A Stripe-hosted receipt does not establish email delivery. No marketing opt-in is inferred from payment.</p></div>
  <Section title="Verified Hub operating expenses"/>
  <div className="card">{error?<p>Expense ledger unavailable.</p>:spent.length?<><h3>{money(sum(spent.map(e=>e.amount_cents)))} recorded expenses</h3><div className="table-wrap"><table className="data"><thead><tr><th>Date</th><th>Category</th><th>Amount</th><th>Reference</th></tr></thead><tbody>{spent.map(e=><tr key={e.id}><td>{e.occurred_on}</td><td>{e.category}</td><td>{money(e.amount_cents)}</td><td>{e.reference}</td></tr>)}</tbody></table></div></>:<p>No verified expenses recorded in this period. This does not establish that costs are zero.</p>}<p className="small muted">Steward reconciles source-backed expenses and prepares annual public aggregate giving reports. Private donor details are never included.</p></div>
  <Section title="Expense evidence and allocation"/>
  <div className="card"><p className="small muted">Verified vendor bills are not automatically Hub expenses. Shared subscriptions and incomplete attribution stay pending until a documented project allocation is available; potential renewals are not actual spending. Bills follow the report period.</p>
   {error?<p>Expense evidence unavailable.</p>:!bills.length?<p>No receipts in this reporting period.</p>:<div className="table-wrap"><table className="data"><thead><tr>{['Bill date','Vendor / service','Receipt amount','Monthly renewal basis','Next review','Attribution','Evidence / notes'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{bills.map(b=><tr key={b.reference}><td>{b.billed_on}</td><td><strong>{b.vendor}</strong><br/>{b.description}</td><td>{money(b.amount_cents)}</td><td>{b.monthly_base_cents===null?'—':money(b.monthly_base_cents)}</td><td>{b.next_review_on??'—'}</td><td>{readable(b.attribution)}</td><td>{b.source}{b.note&&<p className="small muted">{b.note}</p>}</td></tr>)}</tbody></table></div>}
  </div>
  <Section title="Usage and growth cost watchlist"/>
  <div className="card"><p className="small muted">Steward monitors project usage, future renewals, and operating-cost gaps. Usage counters and forecasts are not invoices and are not included in verified expense totals.</p>
   {error?<p>Watchlist unavailable.</p>:!watch.length?<p>No watch items recorded.</p>:<div className="table-wrap"><table className="data"><thead><tr>{['Service or resource','Category','Status','Evidence and monitoring notes'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{watch.map(w=><tr key={w.reference}><td><strong>{w.vendor}</strong><br/>{w.description}</td><td>{w.category}</td><td>{readable(w.attribution)}</td><td>{w.source}{w.note&&<p className="small muted">{w.note}</p>}</td></tr>)}</tbody></table></div>}
  </div>
 </>;
}
