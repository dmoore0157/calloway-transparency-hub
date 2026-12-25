// Open Calloway catalog-only integration. No order or payment permissions.
const POPUP_SHOP_ID=30246945;
const LEGACY_SHOP_ID=30243107;
const ORIGIN="https://opencalloway.org";
const headers={"Content-Type":"application/json","Cache-Control":"no-store","Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
const integer=(n:unknown):number|null=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0?n:null;
async function authorized(req:Request){
 const auth=req.headers.get("Authorization")??"";
 const jwt=auth.startsWith("Bearer ")?auth.slice(7):"";
 const apikey=req.headers.get("apikey")??"";
 const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(service&&(jwt===service||apikey===service))return true;
 // Supabase's new opaque secret keys are explicitly checked against the server-only map.
 let trusted:unknown[]=[];
 try{trusted=Object.values(JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")??"{}"));}catch{/* legacy only */}
 if(trusted.some(k=>typeof k==="string"&&k.startsWith("sb_secret_")&&(k===apikey||k===jwt)))return true;
 if(!jwt)return false;
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY");
 if(!url||!anon)return false;
 const h={Authorization:auth,apikey:anon,"Content-Type":"application/json"};
 const user=await fetch(url+"/auth/v1/user",{headers:h});
 if(!user.ok)return false;
 const admin=await fetch(url+"/rest/v1/rpc/is_admin",{method:"POST",headers:h,body:"{}"});
 return admin.ok&&await admin.json()===true;
}
async function pf(path:string,token:string){
 const res=await fetch("https://api.printify.com/v1/"+path,{headers:{Authorization:"Bearer "+token,"User-Agent":"OpenCallowayCatalog/1.0",Accept:"application/json"},signal:AbortSignal.timeout(10000)});
 if(!res.ok)throw new Error("Printify HTTP "+res.status);
 return await res.json();
}
async function getProducts(token:string,shopId:number){
 const all:any[]=[];
 for(let page=1;page<=20;page++){
   const r=await pf("shops/"+shopId+"/products.json?page="+page+"&limit=50",token);
   if(!Array.isArray(r.data))throw new Error("Unexpected product response");
   all.push(...r.data);
   if(page>=Number(r.last_page??page)||r.data.length===0)return all;
 }
 throw new Error("Catalog page limit exceeded");
}
Deno.serve(async (req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 try{
 if(!await authorized(req))return reply({error:"Admin authorization required"},403);
 const token=Deno.env.get("PRINTIFY_CATALOG_TOKEN");
 if(!token)return reply({error:"Catalog token not configured"},503);
 const body=await req.json().catch(()=>({}));
 const legacy=body.source==='legacy';
 const shopId=legacy?LEGACY_SHOP_ID:POPUP_SHOP_ID;
 const raw=await getProducts(token,shopId);
 const kept=raw.filter(p=>typeof p.title==="string"&&!/opossum|possum|Open Calloway Text Snapback Trucker Cap/i.test(p.title));
 const pairs=[...new Set<string>(kept.map(p=>String(p.blueprint_id)+"/"+String(p.print_provider_id)).filter(s=>/^\d+\/\d+$/.test(s)))];
 const shipping=new Map<string,any>();
 if(body.shipping!==false){
   for(let i=0;i<pairs.length;i+=4){
     await Promise.all(pairs.slice(i,i+4).map(async k=>{
       const [b,v]=k.split("/");
       const base="catalog/blueprints/"+b+"/print_providers/"+v;
       const [ship,provider]=await Promise.all([pf(base+"/shipping.json",token).catch(()=>null),pf(base+".json",token).catch(()=>null)]);
       shipping.set(k,{ship,provider});
     }));
   }
 }
 const products=kept.map(p=>{
   const pair=shipping.get(p.blueprint_id+"/"+p.print_provider_id);
   const vs=(p.variants??[]).filter((v:any)=>v.is_enabled===true).map((v:any)=>{
      const profile=pair?.ship?.profiles?.find((h:any)=>Array.isArray(h.countries)&&h.countries.includes("US")&&Array.isArray(h.variant_ids)&&h.variant_ids.includes(v.id)&&h.first_item?.currency==="USD");
      return {id:v.id,title:String(v.title??""),sku:String(v.sku??""),price_cents:integer(v.price),cost_cents:integer(v.cost),available:v.is_available===true,shipping_first_cents:integer(profile?.first_item?.cost),shipping_additional_cents:integer(profile?.additional_items?.cost)};
   });
   const image=(p.images??[]).find((i:any)=>i.is_default===true)??p.images?.[0];
   const imageUrl=typeof image?.src==="string"&&/^https:\/\/images\.printify\.com\//.test(image.src)?image.src:null;
   return {id:String(p.id),title:p.title,visible:p.visible===true,blueprint_id:p.blueprint_id,print_provider_id:p.print_provider_id,provider:pair?.provider?.title??null,production_days_average:pair?.provider?.production_time?.unit==="business_days"?pair.provider.production_time.average:null,shipping_handling_time:pair?.ship?.handling_time??null,image:imageUrl,variants:vs};
 });
 const totalVariants=products.reduce((n,p)=>n+p.variants.length,0);
 const availableVariants=products.reduce((n,p)=>n+p.variants.filter((v:any)=>v.available).length,0);
 const summary={total_products:products.length,total_variants:totalVariants,available_variants:availableVariants,visible_products:products.filter(p=>p.visible).length,excluded_products:raw.length-kept.length,shipping_pairs_checked:shipping.size,shop_id:shopId,source:legacy?'legacy_api':'printify_popup',checked_at:new Date().toISOString(),checkout_enabled:false};
 if(body.summary===true)return reply({summary});
 return reply({summary,products});
 }catch(e){return reply({error:e instanceof Error&&/^Printify HTTP \d+$/.test(e.message)?e.message:"Catalog sync failed. Check function logs and permissions."},502);}
});