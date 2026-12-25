type VerifiedDraft = { priceCents:number[]; variantCount:number; availableCount:number; provider:string; productionDays:number; checkedOn:string; buyerShippingCents?:number[] };
type Product = { name:string; kind:string; image:string; group:string; status:string; checkout:string; collection?:string; occasionDate?:string; verified?:VerifiedDraft };
const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const displayRange=(a:number[])=>a.length===0?'Not verified':a[0]===a[a.length-1]?usd.format(a[0]/100):usd.format(a[0]/100)+'–'+usd.format(a[a.length-1]/100);
const isLive=(item:Product)=>item.status==='Live'&&/^https:\/\/(?:shop\.opencalloway\.org|open-calloway\.printify\.me)\/product\/\d+$/.test(item.checkout);
const displayDate=(date:string)=>new Date(date+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'America/Chicago'});
export function mountShop(root:HTMLElement, products:Product[], asset:(name:string)=>string, review:boolean) {
  const el = <T extends keyof HTMLElementTagNameMap>(tag:T, text='', cls='') => {
    const e = document.createElement(tag);
    e.className=cls;
    e.textContent=text;
    return e;
  };
  const heading=el('header','','oc-intro');
  const copy=el('div');
  copy.append(el('span','MURRAY  •  CALLOWAY COUNTY  /  KY','oc-label'),el('h1','Open Calloway Shop'),
    el('p',review?'Collection review. Illustrations show approximate placement. Select a design to inspect the artwork.':'Local designs that help keep the Transparency Hub free. Shop published Printify merchandise or browse design concepts. Prices and availability are from the last verification; checkout confirms final details.'));
  if(!review){const shop=el('a','View the live Printify shop','oc-buy');shop.href='https://shop.opencalloway.org/';const backup=el('a','Alternate Printify store','oc-note');backup.href='https://open-calloway.printify.me/';copy.append(shop,backup);}
  const hero=el('img');
  hero.src=asset('Square-to-Lake');
  hero.alt='From the Square to the Lake';
  heading.append(copy,hero);
  const tools=el('div','','oc-tools'), search=el('input'), select=el('select'), collections=el('select');
  search.type='search';
  search.placeholder='Search designs';
  search.setAttribute('aria-label','Search designs');
  select.setAttribute('aria-label','Product type');
  for(const v of ['All products',...new Set(products.map(x=>x.kind))]) select.add(new Option(v,v));
  collections.setAttribute('aria-label','Seasonal collection');
  for(const v of ['All collections',...new Set(products.flatMap(x=>x.collection?[x.collection]:[]))]) collections.add(new Option(v,v));
  const tally=el('span','','oc-count');
  tally.setAttribute('aria-live','polite');
  tools.append(search,select,collections,tally);
  const filters=el('div','','oc-filters'), grid=el('div','','oc-grid');
  const detail=el('dialog','','oc-detail');
  detail.setAttribute('aria-label','Product details');
  root.append(heading,filters,tools,grid,detail);
  let active=review?'All':'Live';
  for(const name of ['All','Apparel',...new Set(products.map(x=>x.group)),'Live','Concept',...(review&&products.some(x=>x.status==='Draft')?['Draft']:[])]) {
    const b=el('button',name);
    b.onclick=()=>{active=name;if(name!=='Seasonal')collections.selectedIndex=0;render()};
    filters.append(b);
  }
  function productStage(item:Product){
      const stage=el('div','','oc-stage'), img=el('img');
      const k=item.kind;
      const shape=k.includes('tee')?'tee':k==='Hoodie'?'hood':k.includes('quarter-zip')?'quarter':k.includes('cap')?'cap':k.includes('tote')?'bag':k.includes('keychain')?'key':k.includes('mug')?'cup':k.includes('tumbler')?'flask':/flag|banner/i.test(k)?'flag':'print';
      const object=el('div','','oc-object oc-'+shape);
      const garment = shape==='tee'?'Blank-Tee':shape==='hood'?'Blank-Hood':shape==='quarter'?'Blank-Quarter':shape==='cap'?(k.includes('dad')?'Blank-Dad':k.includes('Rope')?'Blank-Rope':'Blank-Cap'):null;
      const surface=el('div','','oc-surface');
      if(garment) {
        object.classList.add('oc-photo');
        const photo=el('img','','oc-garment');
        photo.src=asset(garment);
        photo.alt='';
        photo.loading='lazy';
        surface.append(photo);
      }
      img.src=asset(item.image); img.loading='lazy'; img.alt=''; img.className='oc-art';
      object.append(surface,img);stage.append(object);
      return stage;
  }
  function show(item:Product) {
    const close=el('button','Close ×','oc-close');
    close.onclick=()=>detail.close();
    const img=el('img','','oc-full');
    img.src=asset(item.image);
    img.alt=item.name;
    const info=el('div','','oc-body');
    info.append(el('span',item.kind,'oc-label'),el('h2',item.name));
    if(item.collection)info.append(el('p',item.collection+(item.occasionDate?' · '+displayDate(item.occasionDate):''),'oc-note'));
    if(item.verified){
      const v=item.verified;
      info.append(el('strong',displayRange(v.priceCents),'oc-price'),el('p',isLive(item)?'Verified Printify retail range (USD) at last check.':'Verified Printify draft price (USD); not yet on sale.'),
        el('p',v.availableCount+' / '+v.variantCount+' variants available when checked '+displayDate(v.checkedOn)+'. '+v.provider+'.','oc-note'),
        el('p','Typical US delivery planning: 4–12 business days after production submission with standard shipping; 6–15 with economy if offered. Supplier’s average production time at check: '+v.productionDays+' business days. Not a delivery guarantee.','oc-note'));
      if(v.buyerShippingCents)info.append(el('p','Observed US buyer shipping: '+displayRange(v.buyerShippingCents)+'; actual checkout quote may differ.','oc-note'));
      else info.append(el('p','Shipping cost, taxes, estimated delivery and final price are confirmed at checkout.','oc-note'));
    }else info.append(el('p','Concept only — price, supplier, availability and delivery not verified.','oc-note'));
    if(!review && isLive(item)){
      const buy=el('a','Choose options on Printify','oc-buy');
      buy.href=item.checkout;
      const backup=el('a','Alternate Printify product link','oc-note');backup.href=item.checkout.replace('https://shop.opencalloway.org/','https://open-calloway.printify.me/');
      info.append(buy,backup);
    } else {
      info.append(el('p',isLive(item)?'Live on Printify; ordering is disabled in this artwork-review preview.':item.status==='Concept'?'Concept only: supplier proof and options are pending.':'Unpublished Printify draft.'));
    }
    if(item.kind.includes('quarter-zip')&&isLive(item))info.append(el('p','DTF printed (not embroidery). Digital mockups only; physical sample has not been reviewed.','oc-note'));
    if(item.kind==='Acrylic keychain'&&isLive(item))info.append(el('p','Illustrative artwork; the Printify product image may be temporarily unavailable.','oc-note'));
    if(!review){
      const link=el('a','Get the Calloway Brief');
      link.href=import.meta.env.BASE_URL+'brief/newsletter/';
      info.append(link);
    }
    if(/tee|hoodie|cap|quarter-zip/i.test(item.kind)){
      const stage=productStage(item);
      stage.classList.add('oc-detail-stage');
      info.append(el('p','Illustrative garment preview', 'oc-note'));
      const toggle=el('details');
      toggle.append(el('summary','See artwork'),img);
      info.append(toggle);
      detail.replaceChildren(close,stage,info);
    } else detail.replaceChildren(close,img,info);
    detail.showModal();
  }
  function render(){
    for(const b of Array.from(filters.querySelectorAll('button'))) b.setAttribute('aria-pressed',String(b.textContent===active));
    const list=products.filter(p=>(active==='All'||(active==='Apparel'&&/tee|hoodie|cap|quarter-zip/i.test(p.kind))||active===p.group||active===p.status)
      && (select.selectedIndex===0||p.kind===select.value)
      && (collections.selectedIndex===0||p.collection===collections.value)
      && [p.name,p.kind,p.group,p.collection??''].join(' ').toLowerCase().includes(search.value.trim().toLowerCase()));
    tally.textContent=list.length+(list.length===1?' item':' items');
    grid.replaceChildren();
    if(!list.length){
      const clear=el('button','No matches. Clear filters','oc-reset');
      clear.onclick=()=>{active='All';select.selectedIndex=0;collections.selectedIndex=0;search.value='';render()};
      grid.append(clear);
    }
    for(const item of list) {
      const card=el('button','','oc-item');
      const stage=productStage(item);
      const body=el('div','','oc-body');
      const k=item.kind;
      body.append(el('span',k,'oc-label'),el('strong',item.name));
      if(item.collection)body.append(el('span',item.collection,'oc-note'));
      if(item.verified)body.append(el('span',displayRange(item.verified.priceCents),'oc-price'),el('span',(isLive(item)?'Live on Printify · ':'Verified draft · ')+item.verified.variantCount+' variant'+(item.verified.variantCount===1?'':'s'),'oc-note'));
      else body.append(el('span','Concept · price pending','oc-note'));
      card.append(stage,body);card.onclick=()=>show(item);grid.append(card);
    }
  }
  select.onchange=render;collections.onchange=()=>{if(collections.selectedIndex!==0)active='Seasonal';render()};search.oninput=render;render();
}
