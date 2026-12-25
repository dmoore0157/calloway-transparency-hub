import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { callFn, supabase } from '../../lib/supabase';
import { Section } from '../../components/ui';

type Variant={id:number;title:string;sku:string;price_cents:number|null;cost_cents:number|null;available:boolean;shipping_first_cents:number|null;shipping_additional_cents:number|null};
type Product={id:string;title:string;blueprint_id:number;print_provider_id:number;provider:string|null;production_days_average:number|null;shipping_handling_time:{value:number;unit:string}|null;image:string|null;variants:Variant[]};
type Catalog={summary:{total_products:number;total_variants:number;available_variants:number;checked_at:string;checkout_enabled:boolean;shop_id:number;source:'printify_popup'|'legacy_api'};products:Product[]};
type Ledger={id:string;occurred_on:string;event_type:string;reference:string;product:string;quantity:number;item_revenue_cents:number;shipping_revenue_cents:number;production_cost_cents:number;shipping_cost_cents:number;payment_fee_cents:number;refund_cents:number;other_expense_cents:number;note:string};
const currency=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const money=(n:number|null)=>n===null?'Not verified':currency.format(n/100);
const num=(n:number)=>Number.isFinite(n)?Math.max(0,n):0;
const costs=(r:Ledger)=>r.production_cost_cents+r.shipping_cost_cents+r.payment_fee_cents+r.refund_cents+r.other_expense_cents;
const revenue=(r:Ledger)=>r.item_revenue_cents+r.shipping_revenue_cents;
const asCents=(s:string)=>{const n=Number(s);if(!Number.isFinite(n)||n<0||n>1000000)throw new Error('Enter valid nonnegative dollar amounts.');return Math.round(n*100)};
const today=()=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts();return ['year','month','day'].map(t=>p.find(x=>x.type===t)?.value).join('-')};
const expenseFields=[['item_revenue_cents','Product revenue'],['shipping_revenue_cents','Shipping collected'],['production_cost_cents','Production cost'],['shipping_cost_cents','Supplier shipping'],['payment_fee_cents','Verified payment charges (if any)'],['refund_cents','Refunds'],['other_expense_cents','Other expenses']] as const;
type PriceSettings={feeRate:number;fixedFee:number;reserve:number;target:number;shippingCharged:boolean};
function estimate(v:Variant,s:PriceSettings){
 if(v.cost_cents===null||v.price_cents===null||v.shipping_first_cents===null)return null;
 const p=v.price_cents,ship=v.shipping_first_cents,collect=s.shippingCharged?ship:0;
 const fee=Math.round((p+collect)*s.feeRate/100+s.fixedFee);
 const reserve=Math.round(p*s.reserve/100);
 const net=p+collect-v.cost_cents-ship-fee-reserve;
 const divisor=1-(s.feeRate+s.reserve+s.target)/100;
 const proposed=divisor>0?Math.max(99,Math.ceil(((v.cost_cents+ship-collect+collect*s.feeRate/100+s.fixedFee)/divisor+1)/100)*100-1):null;
 return {net,fee,reserve,proposed,margin:p>0?net/p*100:0};
}
const defaultForm={occurred_on:today(),event_type:'sale',reference:'',product:'',quantity:'1',note:'',item_revenue_cents:'0',shipping_revenue_cents:'0',production_cost_cents:'0',shipping_cost_cents:'0',payment_fee_cents:'0',refund_cents:'0',other_expense_cents:'0'};
export default function AdminMerch(){
 const [catalog,setCatalog]=useState<Catalog|null>(null),[entries,setEntries]=useState<Ledger[]>([]),[busy,setBusy]=useState(false),[catalogError,setCatalogError]=useState(''),[ledgerError,setLedgerError]=useState(''),[saving,setSaving]=useState(false),[saved,setSaved]=useState(false),[form,setForm]=useState(defaultForm);
 const [query,setQuery]=useState(''),[settings,setSettings]=useState<PriceSettings>({feeRate:0,fixedFee:0,reserve:5,target:30,shippingCharged:true});
 async function refreshCatalog(){setBusy(true);setCatalogError('');try{setCatalog(await callFn<Catalog>('merch-catalog',{shipping:true}));}catch(e){setCatalogError((e instanceof Error?e.message:'Catalog not available'));}finally{setBusy(false)}}
 async function refreshLedger(){try{const {data,error}=await supabase().schema('hub').from('merch_ledger').select('id,occurred_on,event_type,reference,product,quantity,item_revenue_cents,shipping_revenue_cents,production_cost_cents,shipping_cost_cents,payment_fee_cents,refund_cents,other_expense_cents,note').order('occurred_on',{ascending:false}).order('created_at',{ascending:false}).limit(1000);if(error)throw error;setEntries((data??[]) as Ledger[]);setLedgerError('')}catch(e){setLedgerError(e instanceof Error?e.message:String((e as {message?:string})?.message??'Ledger unavailable'))}}
 useEffect(()=>{void refreshCatalog();void refreshLedger()},[]);
 const totals=useMemo(()=>entries.reduce((a,r)=>({revenue:a.revenue+revenue(r),expenses:a.expenses+costs(r),units:a.units+(r.event_type==='sale'?r.quantity:0)}),{revenue:0,expenses:0,units:0}),[entries]);
 const products=useMemo(()=>catalog?.products.filter(p=>[p.title,p.provider??''].join(' ').toLowerCase().includes(query.toLowerCase()))??[],[catalog,query]);
 function formSet(k:keyof typeof defaultForm,v:string){setForm(x=>({...x,[k]:v}));setSaved(false)}
 async function record(e:FormEvent<HTMLFormElement>){e.preventDefault();setSaving(true);setLedgerError('');setSaved(false);try{
 const quantity=Number(form.quantity);if(!Number.isSafeInteger(quantity)||quantity<0||quantity>10000)throw new Error('Quantity must be a whole number.');
 const amounts=Object.fromEntries(expenseFields.map(([key])=>[key,asCents(form[key])]));
 const entry={occurred_on:form.occurred_on,event_type:form.event_type,reference:form.reference.trim(),product:form.product.trim(),quantity,note:form.note.trim(),...amounts};
 if(!entry.reference)throw new Error('Reference is required.');
 if(Object.values(amounts).every(v=>v===0))throw new Error('Record at least one real revenue or expense amount.');
 const {error}=await supabase().schema('hub').from('merch_ledger').insert(entry);if(error)throw error;
 setForm({...defaultForm,occurred_on:today()});setSaved(true);await refreshLedger();
 }catch(e){setLedgerError(e instanceof Error?e.message:String((e as {message?:string})?.message??'Failed to record entry'));}finally{setSaving(false)}}
 const field=(name:keyof typeof defaultForm,label:string,type='text')=><label className="field" key={name}><span>{label}</span><input className="input" type={type} value={form[name]} onChange={e=>formSet(name,e.target.value)} required={name==='reference'||name==='occurred_on'} step={type==='number'?'0.01':undefined} min={type==='number'?'0':undefined} maxLength={type==='text'?200:undefined}/></label>;
 return <>
 <div className="card brand"><h2>Merchandise operations</h2><p>Printify Pop-Up Store catalog and actual business ledger. Printify manages buyer payments, production, shipping and support, then pays earnings via Stripe. Store verification and product launch are pending; this dashboard never creates transactions.</p></div>
 <Section title="Actual recorded performance" action={<button className="btn small" onClick={refreshLedger}>Refresh ledger</button>}/>
 {ledgerError&&<p role="alert" className="card">{ledgerError}</p>}
 <div className="grid cols-4">{[['Recorded revenue',money(totals.revenue)],['Recorded expenses',money(totals.expenses)],['Recorded net proceeds',money(totals.revenue-totals.expenses)],['Units sold',String(totals.units)]].map(([label,value])=><div className="stat" key={label}><div className="label">{label}</div><div className="value">{value}</div></div>)}</div>
 <p className="small muted">Actual ledger entries only, most recent 1,000; excludes sales tax collected/remitted. {entries.length===0?'No actual sales or expenses recorded.':'Reconcile against Printify Wallet → Pop-Up Transactions and payout statements. Do not count a payout as new revenue.'}</p>
 <Section title="Live catalog & margins" action={<button className="btn small" disabled={busy} onClick={refreshCatalog}>{busy?'Checking…':'Refresh Printify'}</button>}/>
 {catalogError&&<p role="alert" className="card">{catalogError}</p>}
 {catalog&&<div className="grid cols-3"><div className="stat"><div className="label">Printify products</div><div className="value">{catalog.summary.total_products}</div></div><div className="stat"><div className="label">Enabled variants</div><div className="value">{catalog.summary.total_variants}</div></div><div className="stat"><div className="label">Current available variants</div><div className="value">{catalog.summary.available_variants}</div></div></div>}
 <div className="card"><h3>Price planning</h3><p className="small">Draft prices and production costs are live. Shipping is the first-item standard U.S. supplier profile, not a destination-specific quote. Pop-Up Store does not use our own direct Stripe Checkout fee model. Production and shipping are deducted by Printify; applicable supplier taxes, refunds, seller taxes and other costs can reduce actual earnings. Extra deductions default to zero because no separate charge is verified, and the editable reserve is illustrative, not a tax rate. Estimated contribution is not a payout; reconcile with actual Printify transactions. No prices are changed here.</p>
 <div className="grid cols-4">
 {([['feeRate','Other deduction %',0,15,.1],['fixedFee','Other deduction (¢)',0,1000,1],['reserve','Tax / refund / overhead reserve %',0,30,.5],['target','Target contribution %',0,70,1]] as const).map(([key,label,min,max,step])=><label className="field" key={key}><span>{label}</span><input className="input" type="number" min={min} max={max} step={step} value={settings[key]} onChange={e=>setSettings(x=>({...x,[key]:Math.min(max,Math.max(min,num(Number(e.target.value))))}))}/></label>)}
 </div><label className="row"><input type="checkbox" checked={settings.shippingCharged} onChange={e=>setSettings(x=>({...x,shippingCharged:e.target.checked}))}/> Assume customer shipping collected equals supplier shipping</label>
 <label className="field"><span>Search product or print provider</span><input className="input" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search products"/></label>
 </div>
 {catalog&&<div className="card"><p className="small muted">Checked {new Date(catalog.summary.checked_at).toLocaleString('en-US',{timeZone:'America/Chicago'})} CT. Source: Printify Pop-Up Store {catalog.summary.shop_id}. Draft inventory, not confirmed public listings; review designs, pricing, taxes and delivery before publishing.</p>
 {products.length===0?<p>No matching catalog items.</p>:products.map(p=><details key={p.id} style={{borderTop:'1px solid var(--line)',padding:'12px 0'}}><summary className="row between" style={{cursor:'pointer'}}><strong>{p.title}</strong><span className="small muted">{p.variants.filter(v=>v.available).length}/{p.variants.length} available · {p.provider??'Provider pending'}</span></summary><p className="small muted">Supplier average production: {p.production_days_average===null?'Not verified':p.production_days_average+' business days'} · Shipping profile timeframe: {p.shipping_handling_time?p.shipping_handling_time.value+' '+p.shipping_handling_time.unit:'Not verified'} · not a guarantee.</p><div className="table-wrap"><table className="data"><thead><tr>{['Variant','Draft price','Production','Shipping','Estimated extra deduction','Estimated net','Target price'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{p.variants.map(v=>{const e=estimate(v,settings);return <tr key={v.id}><td>{v.title}{!v.available?' (out of stock)':''}</td><td>{money(v.price_cents)}</td><td>{money(v.cost_cents)}</td><td>{money(v.shipping_first_cents)}</td><td>{money(e?.fee??null)}</td><td style={{color:e&&e.net<0?'var(--bad)':undefined}}>{money(e?.net??null)}{e?' ('+e.margin.toFixed(0)+'%)':''}</td><td>{money(e?.proposed??null)}</td></tr>})}</tbody></table></div></details>)}</div>}
 <Section title="Record actual revenue or expense"/>
 <div className="card"><p className="small muted">Enter only confirmed transactions or documented expenses from Printify, with a unique source reference. Separate settlement transfers from actual sale revenue. Record applicable taxes as expenses where appropriate; never double-count deducted amounts. Do not include names, addresses, card information or other customer data. The ledger is append-only; use a correcting entry instead of editing a record.</p><form onSubmit={record}><div className="grid cols-3">{field('occurred_on','Date','date')}<label className="field"><span>Entry type</span><select className="input" value={form.event_type} onChange={e=>formSet('event_type',e.target.value)}>{['sale','refund','expense','adjustment'].map(t=><option key={t}>{t}</option>)}</select></label>{field('reference','Unique order / invoice reference')}{field('product','Product (optional)')}{field('quantity','Units','number')}{expenseFields.map(([key,label])=>field(key,label+' ($)','number'))}{field('note','Note (no personal information)')}</div><button className="btn primary" disabled={saving} type="submit">{saving?'Recording…':'Record confirmed entry'}</button>{saved&&<span role="status" className="small"> Recorded.</span>}</form></div>
 <Section title="Actual transaction ledger"/>
 <div className="card">{entries.length===0?<p>Nothing recorded yet.</p>:<div className="table-wrap"><table className="data"><thead><tr>{['Date','Reference','Type','Product','Units','Revenue','Expenses / refunds','Net'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{entries.map(r=><tr key={r.id}><td>{r.occurred_on}</td><td>{r.reference}</td><td>{r.event_type}</td><td>{r.product||'—'}</td><td>{r.quantity}</td><td>{money(revenue(r))}</td><td>{money(costs(r))}</td><td>{money(revenue(r)-costs(r))}</td></tr>)}</tbody></table></div>}</div>
 </>;
}
