// Service-only readback verifier for the completed unpublished pilot. No supplier mutations.
const SHOP=30243107, ID="6b2df38e27c5adb0f804f36b", TITLE="Open Calloway Civic Badge | Sport-Tek Performance Quarter-Zip";
const PATH="shops/"+SHOP+"/products/"+ID+".json";
const headers={"Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
function serviceAuthorized(req:Request){
 const auth=req.headers.get("Authorization")??"",key=req.headers.get("apikey")??"",bearer=auth.startsWith("Bearer ")?auth.slice(7):"",legacy=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(legacy&&(legacy===key||legacy===bearer))return true;
 try{return Object.values(JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")??"{}")).some(v=>typeof v==="string"&&v.startsWith("sb_secret_")&&(v===key||v===bearer))}catch{return false}
}
async function pf(path:string,token:string,body?:never){
 const r=await fetch("https://api.printify.com/v1/"+path,{method:"GET",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json","User-Agent":"OpenCallowayDraftPilot/1.1",Accept:"application/json"},signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error("Supplier HTTP "+r.status);return await r.json();
}
const ids=[84661,84666,84669,84674,84677,84682,84685,84690,84693,84698,84701,84706,84709,84714,84717,84722];
function valid(p:any){return p?.id===ID&&p.title===TITLE&&p.visible===false&&p.blueprint_id===1106&&p.print_provider_id===99&&Array.isArray(p.variants)&&p.variants.filter((v:any)=>v.is_enabled).length===16&&p.variants.filter((v:any)=>v.is_enabled).every((v:any)=>ids.includes(v.id))}
function summary(p:any,ship:any){return {id:p.id,title:p.title,visible:p.visible,variants:p.variants.filter((v:any)=>v.is_enabled).map((v:any)=>{
 const s=ship.profiles?.find((h:any)=>h.countries?.includes("US")&&h.variant_ids?.includes(v.id))?.first_item;
 const shipping=s?.currency==="USD"&&Number.isSafeInteger(s.cost)?s.cost:null;
 const recommended=shipping!==null&&Number.isSafeInteger(v.cost)?Math.ceil(((v.cost+shipping*.029+30)/.621+1)/100)*100-1:null;
 const net=shipping!==null?v.price-v.cost-Math.round((v.price+shipping)*.029+30)-Math.round(v.price*.05):null;
 return {id:v.id,title:v.title,price:v.price,cost:v.cost,available:v.is_available,shipping,recommended,estimated_contribution:net};
 })};}
Deno.serve(async req=>{
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 if(!serviceAuthorized(req))return reply({error:"Service authorization required"},403);
 try{
 const token=Deno.env.get("PRINTIFY_CATALOG_TOKEN");if(!token)return reply({error:"Catalog token missing"},503);
 const b=await req.json().catch(()=>({})),p=await pf(PATH,token);
 if(!valid(p))return reply({error:"Draft identity, count or visibility changed; no update allowed"},409);
 const ship=await pf("catalog/blueprints/1106/print_providers/99/shipping.json",token),info=summary(p,ship);
 if(b.action==="inspect")return reply({status:"verified",product:info,checkout_enabled:false});
 return reply({error:"Pilot write operation retired; use inspect only"},400);
 }catch(e){return reply({error:e instanceof Error&&/^Supplier HTTP \d+$/.test(e.message)?e.message:"Pilot inspection failed"},502)}
});
