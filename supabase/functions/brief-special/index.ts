import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const sb=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
const db=sb.schema('hub');
const SITE='https://opencalloway.org';
const json=(obj:unknown,status=200)=>new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
const keys=['hero','family','parade_start','firetruck','daughter'];
function checked<T>(res:{data:T,error:{message:string}|null}):T {if(res.error)throw Error(res.error.message);return res.data;}
Deno.serve(async req=>{
  if(req.method!=='POST')return json({error:'POST required'},405);
  const token=req.headers.get('x-special-cron')??'';
  if(token.length<64||token.length>100)return json({error:'Forbidden'},403);
  const valid=await db.rpc('brief_special_authorize',{p_token:token});
  if(valid.error||valid.data!==true)return json({error:'Forbidden'},403);
  const body=await req.json().catch(()=>({}));
  const id=String(body.id??'');
  if(!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id))return json({error:'Invalid issue'},400);
  const config={key:Deno.env.get('RESEND_API_KEY'),from:Deno.env.get('EMAIL_FROM'),postal:Deno.env.get('BRIEF_POSTAL_ADDRESS')};
  if(!config.key||!config.from||!config.postal)return json({error:'Provider configuration missing'},503);
  try {
    const [job]=checked(await db.rpc('brief_special_claim',{p_id:id}))??[];
    if(!job)return json({note:'Not due, not approved, already sent, or another invocation owns the lease'});
    const issue=checked(await db.from('brief_issues').select('*').eq('id',id).eq('frequency','special').single());
    if(!issue||!['approved','sending'].includes(issue.status))return json({error:'Not approved'},409);
    let images:Record<string,string>=issue.images??{};
    if(!issue.sent_at){
      const assets=checked(await db.from('brief_special_assets').select('key,content_base64').eq('issue_id',id));
      if(!keys.every(k=>assets.some(a=>a.key===k))||assets.length!==keys.length)throw Error('Approved photos missing');
      images={};
      for(const k of keys){
        const a=assets.find(a=>a.key===k)!;
        const bytes=Uint8Array.from(atob(a.content_base64),c=>c.charCodeAt(0));
        if(bytes.length<4||bytes.length>5*1024*1024||bytes[0]!==0xff||bytes[1]!==0xd8)throw Error('Invalid JPEG');
        const path=`issues/${id}/${k}.jpg`;
        const upload=await sb.storage.from('brief-images').upload(path,bytes,{contentType:'image/jpeg',upsert:true});
        if(upload.error)throw Error(upload.error.message);
        images[k]=sb.storage.from('brief-images').getPublicUrl(path).data.publicUrl;
      }
      const updated=checked(await db.from('brief_issues').update({images,status:'sending',sent_at:new Date().toISOString()}).eq('id',id).eq('frequency','special').in('status',['approved','sending']).is('sent_at',null).select('id'));
      if(!updated.length)throw Error('Issue changed during publication');
    }
    if(!keys.every(k=>typeof images[k]==='string'&&images[k].startsWith('https://')))throw Error('Published photographs missing');
    let html=String(job.html_template);
    for(const key of keys)html=html.replaceAll(`{{ASSET_${key}}}`,escape(images[key]));
    if(html.includes('{{ASSET_')||html.includes('PRIVATE REVIEW')||html.includes('data:image/'))throw Error('Invalid approved HTML template');
    const recipients=checked(await db.from('brief_subscribers').select('id,email,unsubscribe_token').eq('status','active').not('confirmed_at','is',null).order('created_at').limit(1000));
    if(recipients.length>=1000)throw Error('Recipient pagination requires review');
    const prior=checked(await db.from('brief_deliveries').select('subscriber_id,sent_at').eq('issue_id',id));
    const delivered=new Set(prior.filter(x=>x.sent_at).map(x=>x.subscriber_id));
    let sent=0,failed=0,remaining=0;
    // Same issue/subscriber idempotency key on an ambiguous provider response.
    for(const p of recipients){
      if(delivered.has(p.id))continue;
      if(sent+failed>=60){remaining++;continue;}
      const unsubscribe=`${SITE}/brief/newsletter/?unsubscribe=${encodeURIComponent(p.unsubscribe_token)}`;
      const footer=`<div style="max-width:600px;margin:0 auto;padding:16px 20px;text-align:center;font:12px/1.6 Arial,sans-serif;color:#58635b">Calloway County Transparency Hub · Independent and nonpartisan<br>${escape(config.postal)}<br><a href="${SITE}/brief/issues/?issue=${id}">Read this issue online</a> · <a href="${escape(unsubscribe)}">Unsubscribe</a></div>`;
      const text=String(issue.body).replace(/\[photo:[a-z_]+\]\n?/g,'').trim()+`\n\nRead this issue online: ${SITE}/brief/issues/?issue=${id}\n\nCalloway County Transparency Hub · Independent and nonpartisan\n${config.postal}\nUnsubscribe: ${unsubscribe}`;
      const fullHtml=html.replace('</body>',footer+'</body>');
      try{
        const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${config.key}`,'Content-Type':'application/json','Idempotency-Key':`brief-special/${id}/${p.id}`},body:JSON.stringify({from:config.from,to:p.email,subject:issue.subject,text,html:fullHtml,headers:{'List-Unsubscribe':`<${unsubscribe}>`}}),signal:AbortSignal.timeout(15000)});
        const payload=await r.json().catch(()=>({}));
        if(r.ok){
          checked(await db.from('brief_deliveries').upsert({issue_id:id,subscriber_id:p.id,sent_at:new Date().toISOString(),provider_id:payload.id??null,error:null}));
          sent++;
        }else{
          checked(await db.from('brief_deliveries').upsert({issue_id:id,subscriber_id:p.id,error:String(r.status)}));failed++;
        }
      }catch{
        failed++;
        // If acceptance is ambiguous, leave ledger untouched and retry with identical idempotency key.
      }
    }
    if(!failed&&!remaining){
      checked(await db.from('brief_issues').update({status:'sent'}).eq('id',id).eq('frequency','special').eq('status','sending'));
      checked(await db.from('brief_special_assets').delete().eq('issue_id',id)); // public copies already verified
    }
    checked(await db.from('brief_special_jobs').update({lease_until:null}).eq('issue_id',id));
    return json({sent,failed,remaining,alreadyDelivered:delivered.size,published:true});
  }catch(e){
    console.error('Special edition delivery failed:',(e as Error).message);
    return json({error:'Special edition delivery failed; retry will use the existing ledger'},500);
  }
});
