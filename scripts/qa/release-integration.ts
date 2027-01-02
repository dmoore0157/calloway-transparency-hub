// Actual app handlers + Supabase REST/Auth/Storage on an isolated real Postgres/PostGIS.
// All dependency calls except loopback Supabase are intercepted, including Resend, AI,
// and copied forms. The Deno process is also restricted to loopback network permission.
import assert from "node:assert/strict";
import {createClient} from "npm:@supabase/supabase-js@2.49.4";
import {Webhook} from "npm:svix@1";
import {PDFDocument} from "npm:pdf-lib@1.17.1";
import {districtForFeatures} from "../../src/lib/roadDistrict.ts";
import {issueShareLinks} from "../../supabase/functions/_shared/brief-links.mjs";
import {jpeg} from "./photo-fixture.ts";

const local = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
assert.equal(local,"http://127.0.0.1:54321");
assert.equal(Deno.env.get("SITE_URL"),"https://qa.invalid");
assert.equal(Deno.env.get("RESEND_API_KEY"),"synthetic-resend-key");
assert.equal(Deno.env.get("OPENAI_API_KEY"),"synthetic-ai-key");
assert.ok(serviceKey && anonKey);
const nativeFetch=globalThis.fetch.bind(globalThis);
type Mail={to:string|string[];subject:string;text:string;html?:string;attachments?:{filename:string;content:string}[];key:string;reply_to?:string};
const mail:Mail[]=[];
let mode="ok";
let incoming:Record<string,unknown>={};
let inject: {path:string; method:string}|null=null;
const attempts:string[]=[];
globalThis.fetch=async (input,init)=>{
  const r=new Request(input,init),u=new URL(r.url);
  if(u.origin===local) {
    if(inject && u.pathname.endsWith(inject.path) && r.method===inject.method){
      inject=null;return Response.json({code:"XX000",message:"Synthetic persistence failure"}, {status:500});
    }
    return nativeFetch(r);
  }
  // No request to any external party is ever forwarded, including recognized URLs.
  if(u.href==="https://api.resend.com/emails" && r.method==="POST"){
    const m=await r.json();const to=Array.isArray(m.to)?m.to:[m.to];
    assert.ok(to.every((x:string)=>x.endsWith("@example.invalid")||x==="qa@callowaycountyky.gov"||x==="Fortis_StreetComplaint@murrayky.gov"),"Non-fixture recipient");
    const key=r.headers.get("Idempotency-Key")??"";
    mail.push({...m,key});attempts.push(key);
    if(key.startsWith("road-") && !key.startsWith("road-reply-")){
      if(mode==="timeout")throw new Error("Synthetic response loss after acceptance");
      if(mode==="422")return Response.json({message:"Synthetic rejection"},{status:422});
      if(mode==="500")return Response.json({message:"Synthetic server error"},{status:500});
      if(mode==="missing")return Response.json({});
    }
    return Response.json({id:"synthetic-"+mail.length});
  }
  if(u.origin==="https://api.resend.com" && u.pathname.startsWith("/emails/receiving/"))return Response.json(incoming);
  if(u.href==="https://api.openai.com/v1/responses")return Response.json({output:[{content:[{type:"output_text",text:JSON.stringify({matches_ticket:true,safe:true,summary:"The department reports that it will inspect the road concern."})}]}]});
  if(u.href==="https://qa.invalid/forms/murray-street-complaint.pdf")return new Response(await Deno.readFile("public/forms/murray-street-complaint.pdf"),{headers:{"Content-Type":"application/pdf"}});
  if(r.method==="HEAD" && u.href==="https://opencalloway.org/qa-synthetic-image.png")return new Response(null,{headers:{"Content-Type":"image/png"}});
  throw Error("Blocked unexpected external request: "+u.origin+u.pathname);
};

// Capture Deno.serve registrations without opening public listener or modifying deployment source.
type Handler=(req:Request)=>Response|Promise<Response>;
let captured:Handler|undefined;
const realServe=Deno.serve;
Object.defineProperty(Deno,"serve",{configurable:true,value:(h:Handler)=>{assert.equal(typeof h,"function");captured=h;}});
async function load(name:string,fn:()=>Promise<unknown>){captured=undefined;await fn();assert.ok(captured,"Handler missing: "+name);return captured as Handler;}
const submit=await load("submit-ticket",()=>import("../../supabase/functions/submit-ticket/index.ts"));
const send=await load("county-send",()=>import("../../supabase/functions/county-send/index.ts"));
const upload=await load("upload-photo",()=>import("../../supabase/functions/upload-photo/index.ts"));
const replies=await load("road-replies",()=>import("../../supabase/functions/road-replies/index.ts"));
const signup=await load("brief-subscribe",()=>import("../../supabase/functions/brief-subscribe/index.ts"));
const brief=await load("brief-admin",()=>import("../../supabase/functions/brief-admin/index.ts"));
Object.defineProperty(Deno,"serve",{configurable:true,value:realServe});
const client=(key:string)=>createClient(local!,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const sb=client(serviceKey),pub=client(anonKey),db=sb.schema("hub");
function ok<T>(result:{data:T;error:unknown},label:string):T{
  if(result.error)throw Error(label+": "+JSON.stringify(result.error));
  return result.data;
}
const row=async(table:string,field:string,value:string)=>ok(await db.from(table).select("*").eq(field,value).single(),table);
let requestNo=0;
async function call(h:Handler,body:unknown,expected=200,token?:string,headers:Record<string,string>={}){
  const f=body instanceof FormData;
  const res=await h(new Request(local+"/functions/v1/qa",{method:"POST",body:f?body:JSON.stringify(body),headers:{...(!f?{"content-type":"application/json"}:{}),"x-forwarded-for":"192.0.2."+(++requestNo%250+1),...(token?{Authorization:"Bearer "+token}:{}),...headers}}));
  const raw=await res.text();
  assert.equal(res.status,expected,"Unexpected handler response: "+raw.slice(0,400));
  return JSON.parse(raw);
}
const readiness=async()=>{for(let i=0;i<30;i++){const r=await db.from("districts").select("id");if(!r.error&&r.data?.length===4)return;await new Promise(r=>setTimeout(r,1000));}throw Error("Local API or migration schema unavailable");};
await readiness();
console.log("Local API and district schema ready");
const adminEmail="qa-admin@example.invalid",password="Synthetic-QA-Password-2027!";
ok(await sb.auth.admin.createUser({email:adminEmail,password,email_confirm:true}),"create synthetic admin");
ok(await db.from("admins").insert({email:adminEmail,role:"owner"}),"grant test admin");
const auth=client(anonKey),signed=ok(await auth.auth.signInWithPassword({email:adminEmail,password}),"sign in synthetic admin"),admin=signed.session!.access_token;
assert.ok(admin);
assert.equal((await pub.schema("hub").from("ticket_contacts").select("email")).error!==null,true,"private contact table must deny anon");
assert.equal((await pub.schema("hub").from("brief_subscribers").select("email")).error!==null,true,"subscriber table must deny anon");
assert.ok((await pub.schema("hub").rpc("set_ticket_status",{p_ticket:"CT-2027-9999",p_status:"fixed",p_actor:"system",p_note:null})).error,"public status RPC must be denied");

const coords=(x:number,y:number)=>`SRID=4326;POINT(${x} ${y})`;
const polygon=(rings:number[][][])=>`SRID=4326;MULTIPOLYGON((${rings.map(r=>"("+r.map(p=>p.join(" ")).join(",")+")").join(",")}))`;
const insertTicket=async(x:number,y:number,hint:number|null=null)=>ok(await db.from("tickets").insert({category:"other",severity:"routine",description:"Synthetic QA geometric test",location:coords(x,y),location_text:"Synthetic geometry",reporter_token_hash:"fixture",district_id:hint}).select("id,district_id").single(),"insert geography");
// Seed real published boundary geometry into the disposable database; compare frontend and PostGIS.
const map=JSON.parse(await Deno.readTextFile("data/districts.json"));
for(const f of map.features){
  ok(await db.from("districts").update({boundary:polygon(f.geometry.coordinates)}).eq("id",f.properties.district),"seed published polygon");
  const ring=f.geometry.coordinates[0],xs=ring.map((p:number[])=>p[0]),ys=ring.map((p:number[])=>p[1]);
  let point:number[]|undefined;
  for(let a=1;a<20&&!point;a++)for(let b=1;b<20&&!point;b++){
    const p=[Math.min(...xs)+(Math.max(...xs)-Math.min(...xs))*a/20,Math.min(...ys)+(Math.max(...ys)-Math.min(...ys))*b/20];
    if(districtForFeatures(p,map.features)===f.properties.district)point=p;
  }
  assert.ok(point,"No interior sample");
  assert.equal((await insertTicket(point[0],point[1],null)).district_id,f.properties.district);
}
console.log("Published map: all four interior samples agree with PostGIS");
// Synthetic adjacent rectangles, exact boundary and outside; no resident records.
const rect=(a:number,b:number,c:number,d:number)=>[[[a,b],[c,b],[c,d],[a,d],[a,b]]];
for(const [id,rings] of [[1,rect(-88.4,36.5,-88.3,36.7)],[2,rect(-88.3,36.5,-88.2,36.7)]] as const)
  ok(await db.from("districts").update({boundary:polygon(rings)}).eq("id",id),"fixture polygon");
ok(await db.from("districts").update({boundary:null}).in("id",[3,4]),"clear other fixture boundaries");
assert.equal((await insertTicket(-88.35,36.6,2)).district_id,1);
assert.equal((await insertTicket(-88.3,36.6,null)).district_id,null);
assert.equal((await insertTicket(-88.3,36.6,2)).district_id,2);
assert.equal((await insertTicket(-88.15,36.6,null)).district_id,null);
console.log("District: verified override, exact edge and fallback, outside pass");

const roads=[["county",-88.35],["city_murray",-88.25],["state",-88.20],["private",-88.18]] as const;
for(const [maintainer,x] of roads){
 ok(await db.from("roads").insert({name:"QA "+maintainer,slug:"qa-"+maintainer,maintainer,geom:`SRID=4326;MULTILINESTRING((${x} 36.51,${x} 36.69))`,source:"synthetic"}),"seed road");
}
const contact={first_name:"Test",last_name:"Fixture",phone:"555-0100",email:"reporter@example.invalid",home_address:"Synthetic private address",email_opt_in:false,share_with_county:true};
function report(x=-88.35,y=36.55,over:Record<string,unknown>={}){
 return {category:"pothole",severity:"routine",description:"Synthetic QA road report",location:{lat:y,lng:x},location_text:"Synthetic problem location",maintainer:"unknown",district_hint:2,device_token:crypto.randomUUID(),contact,...over};
}
const agencyMails=()=>mail.filter(m=>m.key.startsWith("road-")&&!m.key.startsWith("road-reply-"));
await call(submit,{...report(),description:"bad"},400);
await call(submit,{...report(),contact:{...contact,email:"bad"}},400);
await call(submit,{...report(),location:{lat:0,lng:0}},400);
assert.equal(agencyMails().length,0);
const png=new FormData();png.append("file",new Blob([new Uint8Array([137,80,78,71])],{type:"image/png"}),"qa.png");
await call(upload,png,400);
const photo=new FormData();photo.append("file",new Blob([jpeg],{type:"image/jpeg"}),"qa.jpg");
const ph=await call(upload,photo),stored=await row("ticket_photos","id",ph.photo_id);
assert.equal(stored.status,"pending");assert.equal(stored.width,16);assert.equal(stored.height,10);
const image=ok(await sb.storage.from("ticket-photos-private").download(stored.private_path),"download private QA image");
assert.ok(!new TextDecoder().decode(await image!.arrayBuffer()).includes("SYNTHETIC QA METADATA"));
assert.ok((await pub.storage.from("ticket-photos-private").download(stored.private_path)).error,"anon must not download private photo");
const county=await call(submit,report(-88.35,36.55,{photo_ids:[ph.photo_id],contact:{...contact,email_opt_in:true}}));
assert.equal(county.status,"submitted_to_county");assert.equal(county.handoff.sent_to_agency,true);assert.equal(county.district.id,1);
const countyRow=await row("tickets","id",county.id);assert.equal(countyRow.status,"submitted_to_county");assert.ok(countyRow.submitted_to_county_at);
const ledger=await row("road_agency_dispatches","ticket_id",county.id);assert.equal(ledger.state,"sent");assert.equal(agencyMails().at(-1)!.key,`road-${county.id}-county`);
assert.equal((await row("ticket_photos","id",ph.photo_id)).ticket_id,county.id);
const publicly=ok(await pub.from("tickets_public").select("*").eq("id",county.id).single(),"public ticket");
assert.ok(!JSON.stringify(publicly).includes(contact.email)&&!JSON.stringify(publicly).includes(contact.home_address)&&!JSON.stringify(publicly).includes("reporter_token_hash"));
assert.equal(publicly.photo_count,0);
assert.equal(ok(await pub.from("ticket_photos_public").select("id").eq("id",ph.photo_id),"unmoderated photo view").length,0);
const dup=await call(submit,report(),409);assert.ok(dup.possible_duplicates.some((x:{id:string})=>x.id===county.id));
await call(send,{action:"county_email",ticket_id:county.id},400,admin);
assert.equal(agencyMails().length,1);
console.log("Road: validation, report, private attachment, district, duplicate prompt, successful county delivery, repeat refusal");
const city=await call(submit,report(-88.25,36.56));
assert.equal(city.handoff.sent_to_agency,true);assert.equal(city.handoff.agency,"city_murray");
const cityMail=agencyMails().at(-1)!;assert.equal(cityMail.to,"Fortis_StreetComplaint@murrayky.gov");assert.equal(cityMail.attachments?.length,1);
const pdf=await PDFDocument.load(Uint8Array.from(atob(cityMail.attachments![0].content),c=>c.charCodeAt(0)));
assert.equal(pdf.getForm().getTextField("C_Name").getText(),"Test Fixture");
const beforeNoSend=agencyMails().length;
for(const [x,y,over] of [[-88.20,36.57,{}],[-88.18,36.57,{}],[-88.15,36.57,{}],[-88.35,36.58,{contact:{...contact,share_with_county:false}}],[-88.20,36.59,{maintainer:"county"}]] as [number,number,Record<string,unknown>][]) {
 const out=await call(submit,report(x,y,over));assert.equal(out.handoff.sent_to_agency,false);
}
assert.equal(agencyMails().length,beforeNoSend);
console.log("Road: city PDF, state/private/unknown, lack of consent and ownership disagreement");

for(const [i,outcome] of ["422","500","timeout","missing"].entries()){
 mode=outcome;
 const out=await call(submit,report(-88.35,36.60+i*0.003));
 const d=await row("road_agency_dispatches","ticket_id",out.id);
 assert.equal(d.state,outcome==="422"?"failed":"pending");
 assert.equal(out.handoff.sent_to_agency,false);assert.equal(out.status,"reported");
 assert.equal(out.handoff.delivery_uncertain,outcome!=="422");
 const n=agencyMails().length;await call(send,{action:"county_email",ticket_id:out.id},400,admin);assert.equal(agencyMails().length,n);
}
mode="ok";
inject={path:"/ticket_contacts",method:"POST"};
const failed=await call(submit,report(-88.35,36.62));assert.equal(failed.handoff.sent_to_agency,false);assert.ok(failed.handoff.delivery_warning);
inject={path:"/ticket_events",method:"POST"};
const eventFailure=await call(submit,report(-88.35,36.623));assert.equal(eventFailure.handoff.sent_to_agency,false);assert.ok(eventFailure.handoff.delivery_warning);
inject={path:"/road_agency_dispatches",method:"PATCH"};
const ledgerFailure=await call(submit,report(-88.35,36.626));assert.equal(ledgerFailure.handoff.sent_to_agency,true);assert.ok(ledgerFailure.handoff.delivery_warning);assert.equal((await row("road_agency_dispatches","ticket_id",ledgerFailure.id)).state,"pending");
const n=agencyMails().length;await call(send,{action:"county_email",ticket_id:ledgerFailure.id},400,admin);assert.equal(agencyMails().length,n);
inject={path:"/rpc/nearest_road",method:"POST"};
const lookupFailure=await call(submit,report(-88.35,36.629));assert.equal(lookupFailure.handoff.sent_to_agency,false);assert.ok(lookupFailure.handoff.delivery_warning);
const manualTicket=await insertTicket(-88.35,36.64,1);
ok(await db.from("ticket_contacts").insert({ticket_id:manualTicket.id,...contact}),"manual fixture contact");
const concurrentBefore=agencyMails().length;
const manualRequests=await Promise.all([1,2].map(()=>send(new Request(local+"/qa",{method:"POST",headers:{"content-type":"application/json",Authorization:"Bearer "+admin},body:JSON.stringify({action:"county_email",ticket_id:manualTicket.id})}))));
assert.equal(manualRequests.filter(x=>x.status===200).length,1);assert.ok(manualRequests.every(x=>[200,400,409].includes(x.status)));
assert.equal(agencyMails().length,concurrentBefore+1);assert.equal((await row("tickets","id",manualTicket.id)).status,"submitted_to_county");
console.log("Road: provider failures, no repeat, DB failures, and concurrent admin dispatch");

const webhookSecret=Deno.env.get("RESEND_WEBHOOK_SECRET")!,wh=new Webhook(webhookSecret);
async function hook(event:unknown,id:string,valid=true){
 const payload=JSON.stringify(event),ts=new Date(),signature=wh.sign(id,ts,payload);
 return replies(new Request(local+"/qa",{method:"POST",body:payload,headers:{"svix-id":id,"svix-timestamp":String(Math.floor(ts.getTime()/1000)),"svix-signature":valid?signature:"v1,bad"}}));
}
const received={type:"email.received",data:{email_id:"synthetic-inbound-approved"}};
incoming={from:"qa@callowaycountyky.gov",to:[ledger.reply_address],subject:"Synthetic reply",text:"The department will inspect. PRIVATE QA SOURCE",authentication:{spf:"pass",dmarc:"pass"}};
assert.equal((await hook(received,"qa-hook-invalid",false)).status,401);
const replyBefore=mail.length;assert.equal((await hook(received,"qa-hook-first")).status,200);assert.equal(mail.length,replyBefore+1);
assert.equal((await row("road_agency_inbound","provider_email_id","synthetic-inbound-approved")).state,"notified");
assert.equal((await hook(received,"qa-hook-replay")).status,200);assert.equal(mail.length,replyBefore+1);
incoming={...incoming,authentication:{spf:"fail",dmarc:"fail"}};
assert.equal((await hook({type:"email.received",data:{email_id:"synthetic-untrusted"}},"qa-hook-untrusted")).status,200);
assert.equal((await row("road_agency_inbound","provider_email_id","synthetic-untrusted")).state,"review");
assert.equal(mail.length,replyBefore+1);
const events=ok(await pub.from("ticket_events_public").select("*").eq("ticket_id",county.id),"public events");
assert.ok(!JSON.stringify(events).includes("PRIVATE QA SOURCE"));
console.log("Road: signed inbound, replay suppression, untrusted sender held for review");

// Call real signup/confirmation/unsubscribe handlers with captured synthetic mail.
const activeEmail="weekly@example.invalid",pendingEmail="pending@example.invalid",removedEmail="removed@example.invalid";
async function subscribe(email:string,confirm:boolean){
 const n=mail.length;await call(signup,{email,frequency:"weekly",topics:["County","Roads"]});
 assert.equal((await row("brief_subscribers","email",email)).status,"pending");
 const confirmation=mail.slice(n).find(m=>m.to===email&&m.subject.startsWith("Confirm"))!;
 assert.ok(confirmation?.html?.includes("Confirm my subscription"));
 const url=confirmation.text.match(/https?:\/\/[^\s]+action=confirm&token=[^\s]+/)?.[0];assert.ok(url);
 if(confirm){
   let r=await signup(new Request(url));assert.equal(r.status,303);assert.ok(r.headers.get("location")?.includes("result=confirmed"));
   assert.equal((await row("brief_subscribers","email",email)).status,"active");
   const m=mail.length;r=await signup(new Request(url));assert.equal(r.status,303);assert.equal(mail.length,m);
 }
}
await call(signup,{email:"invalid"},400);
await subscribe(activeEmail,true);await subscribe(pendingEmail,false);await subscribe(removedEmail,true);
const removed=await row("brief_subscribers","email",removedEmail);
await call(signup,{action:"unsubscribe",token:removed.unsubscribe_token});
assert.equal((await row("brief_subscribers","email",removedEmail)).status,"unsubscribed");
const count=mail.length;await call(signup,{email:activeEmail,frequency:"weekly"});assert.equal(mail.length,count);
const body="RECENT REPORTING\n\nSynthetic release fixture.\nShare this issue:\nhttps://opencalloway.org/brief/newsletter/\n\nSign up:\nhttps://opencalloway.org/brief/newsletter/";
const imageURL="https://opencalloway.org/qa-synthetic-image.png";
const issue=ok(await db.from("brief_issues").insert({subject:"QA Weekly 2027-01-02",body,frequency:"weekly",images:{layout_version:2,required:["hero"],hero:imageURL,funding_image:imageURL,funding:{gifts:100,merch:50,total:150,annual:100000,goal:5000,allocated:0,pending:0,goalName:"Synthetic goal",year:2027,asOf:"2027-01-02"}}}).select("id").single(),"seed draft issue");
await call(brief,{action:"send",id:issue.id},403);
await call(brief,{action:"send",id:issue.id},409,admin);
assert.equal(ok(await pub.rpc("brief_issue_by_id",{p_id:issue.id}),"draft not public").length,0);
await call(brief,{action:"approve",id:issue.id},200,admin);
const sent=await call(brief,{action:"send",id:issue.id},200,admin);
assert.equal(sent.sent,1);assert.equal(sent.failed,0);assert.equal(sent.eligible,1);
const delivery=mail.find(m=>m.key.startsWith(`brief-regular/${issue.id}/`))!;
assert.equal(delivery.to,activeEmail);
assert.ok(delivery.text.includes(`Share this issue:\nhttps://qa.invalid/brief/issues/?issue=${issue.id}`));
assert.ok(delivery.text.includes("Sign up:\nhttps://opencalloway.org/brief/newsletter/"));
assert.ok(delivery.html?.includes(`https://qa.invalid/brief/issues/?issue=${issue.id}`));
assert.equal((await row("brief_issues","id",issue.id)).status,"sent");
const archive=ok(await pub.rpc("brief_issue_by_id",{p_id:issue.id}),"sent issue public");
assert.equal(archive.length,1);
assert.ok(issueShareLinks(archive[0].body,`https://qa.invalid/brief/issues/?issue=${issue.id}`).includes(`Share this issue:\nhttps://qa.invalid/brief/issues/?issue=${issue.id}`));
const beforeReplay=mail.length;await call(brief,{action:"send",id:issue.id},409,admin);assert.equal(mail.length,beforeReplay);
console.log("Newsletter: signup, confirmation, repeat signup, unsubscribe, draft/approval, confirmed-only delivery, permalink and replay");
console.log("PASS isolated acceptance: PostGIS, real REST/Auth/Storage, actual handler execution, mock providers only");
