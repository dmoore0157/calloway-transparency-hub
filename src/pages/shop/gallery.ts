type VerifiedDraft = { priceCents:number[]; variantCount:number; availableCount:number; provider:string; productionDays?:number; checkedOn:string; buyerShippingCents?:number[] };
type Product = { name:string; kind:string; image:string; group:string; status:string; checkout:string; mockup?:string; colors?:string[]; colorMockups?:Partial<Record<string,string>>; collection?:string; occasionDate?:string; verified?:VerifiedDraft };
const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const displayRange=(a:number[])=>a.length===0?'Not verified':a[0]===a[a.length-1]?usd.format(a[0]/100):usd.format(a[0]/100)+'–'+usd.format(a[a.length-1]/100);
const isLive=(item:Product)=>item.status==='Live'&&/^https:\/\/(?:shop\.opencalloway\.org|open-calloway\.printify\.me)\/product\/\d+$/.test(item.checkout);
const categoryOf=(p:Product)=>/cap/i.test(p.kind)?'Hats':/tee|hoodie|quarter-zip|polo/i.test(p.kind)?'Clothing':/mug|tumbler/i.test(p.kind)?'Drinkware':/sticker|magnet/i.test(p.kind)?'Stickers & decals':'Accessories';
const themeOf=(p:Product)=>p.group==='Official Hub'?'Official Hub':p.group==='Seasonal'?'Seasonal':p.group==='Civic humor'?'Civic humor':/lake/i.test(p.name)?'Lake life':'Local pride';
const displayDate=(date:string)=>new Date(date+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'America/Chicago'});
export function mountShop(root:HTMLElement, products:Product[], asset:(name:string)=>string, review:boolean) {
  const el = <T extends keyof HTMLElementTagNameMap>(tag:T, text='', cls='') => {
    const e = document.createElement(tag);
    e.className=cls;
    e.textContent=text;
    return e;
  };
  const heading=el('header','','oc-intro'), copy=el('div');
  copy.append(el('h1','Open Calloway Shop'),
    el('p',review?'Collection review. Select a design to inspect its artwork.':'Wear your hometown pride. Every purchase helps keep the Calloway County Transparency Hub free.'));
  const actions=el('div','','oc-shop-links');
  const browseLogo=el('button','Official Hub collection','oc-primary');
  actions.append(browseLogo);
  if(!review){const shop=el('a','Go to Printify store','oc-secondary');shop.href='https://shop.opencalloway.org/';actions.append(shop);}
  copy.append(actions);
  const hero=el('img'); hero.src=asset('Official-Hub-Dark');hero.alt='Calloway County Transparency Hub';
  heading.append(copy,hero);
  const tools=el('div','','oc-tools'), search=el('input'), collections=el('select'), upcoming=el('input');
  search.type='search'; search.placeholder='Search merchandise';search.setAttribute('aria-label','Search merchandise');
  collections.setAttribute('aria-label','Design collection');
  for(const v of ['All collections','Official Hub','Local pride','Lake life','Civic humor','Seasonal']) collections.add(new Option(v,v));
  for(const v of new Set(products.flatMap(x=>x.collection?[x.collection]:[])))collections.add(new Option(v,v));
  upcoming.type='checkbox';upcoming.checked=review;upcoming.id='oc-upcoming';
  const upcomingLabel=el('label','','oc-upcoming');upcomingLabel.append(upcoming,document.createTextNode(' Include upcoming designs'));
  tools.append(search,collections); if(review||products.some(p=>!isLive(p)))tools.append(upcomingLabel);
  const tally=el('span','','oc-count');tally.setAttribute('aria-live','polite');
  const filters=el('nav','','oc-filters');filters.setAttribute('aria-label','Shop categories');
  const grid=el('div','','oc-grid');
  const detail=el('dialog','','oc-detail');detail.setAttribute('aria-label','Product details');
  const resultsBar=el('div','','oc-results');resultsBar.append(tally);
  root.append(heading,filters,tools,resultsBar,grid,detail);
  let active='All';
  for(const name of ['All','Clothing','Hats','Drinkware','Stickers & decals','Accessories']) {
    const b=el('button',name); b.onclick=()=>{active=name;render()}; filters.append(b);
  }
  browseLogo.onclick=()=>{active='All';collections.value='Official Hub';upcoming.checked=review||products.some(p=>!isLive(p)&&p.group==='Official Hub');search.value='';render();filters.scrollIntoView({block:'nearest',behavior:'smooth'})};
  function artworkStage(item:Product){
    const stage=el('div','','oc-stage oc-artwork-stage');
    const img=el('img'); img.alt=item.name+' artwork'; img.src=asset(item.image);
    if(item.image==='Official-Hub-Dark')stage.classList.add('oc-dark-art');
    img.onerror=()=>{img.remove();stage.append(el('span','Artwork preview unavailable','oc-note'))};
    stage.append(img);return stage;
  }
  function productStage(item:Product, supplier=true, mockupOverride?:string){
      if(supplier && isLive(item) && /^https:\/\/(?:images-api\.printify\.com\/mockup\/|d123s6f1z9g2wk\.cloudfront\.net\/files\/)/.test(mockupOverride??item.mockup??'')){
        const stage=el('div','','oc-stage oc-vendor-stage');
        const img=el('img'); img.alt=item.name+' product preview'; img.src=mockupOverride??item.mockup!;
        img.loading='lazy';img.decoding='async';
        img.onerror=()=>stage.replaceWith(productStage(item,false));
        stage.append(img);return stage;
      }
      if(/polo/i.test(item.kind))return artworkStage(item);
      const stage=el('div','','oc-stage'), img=el('img');
      const k=item.kind;
      const shape=k.includes('tee')?'tee':/hoodie/i.test(k)?'hood':k.includes('quarter-zip')?'quarter':k.includes('cap')?'cap':k.includes('tote')?'bag':k.includes('keychain')?'key':k.includes('mug')?'cup':k.includes('tumbler')?'flask':/flag|banner/i.test(k)?'flag':'print';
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
      img.src=asset(item.image); img.alt=item.name+' design'; img.className='oc-art';
      img.onerror=()=>{stage.replaceWith(artworkStage(item))};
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
        el('p','Typical US delivery planning: 4–12 business days after production submission with standard shipping; 6–15 with economy if offered. '+(v.productionDays?'Supplier’s previously observed average production time: '+v.productionDays+' business days. ':'')+'Final delivery estimate appears at checkout; not guaranteed.','oc-note'));
      if(v.buyerShippingCents)info.append(el('p','Observed US buyer shipping: '+displayRange(v.buyerShippingCents)+'; actual checkout quote may differ.','oc-note'));
      else info.append(el('p','Shipping cost, taxes, estimated delivery and final price are confirmed at checkout.','oc-note'));
    }else info.append(el('p','Concept only — price, supplier, availability and delivery not verified.','oc-note'));
    if(!review && isLive(item)){
      const buy=el('a','Choose options on Printify','oc-buy');
      buy.href=item.checkout;
      const backup=el('a','Alternate Printify product link','oc-note');backup.href=item.checkout.replace('https://shop.opencalloway.org/','https://open-calloway.printify.me/');
      const links=el('div','','oc-detail-links');links.append(buy,backup);info.append(links);
    } else {
      info.append(el('p',isLive(item)?'Live on Printify; ordering is disabled in this artwork-review preview.':item.status==='Concept'?'Concept only: supplier proof and options are pending.':'Unpublished Printify draft.'));
    }
    if(/embroidered/i.test(item.kind)&&isLive(item))info.append(el('p','Genuine thread embroidery. Digital supplier mockups only; physical sample has not been reviewed.','oc-note'));
    if(item.kind.includes('quarter-zip')&&!/embroidered/i.test(item.kind)&&isLive(item))info.append(el('p','DTF printed (not embroidery). Digital mockups only; physical sample has not been reviewed.','oc-note'));
    if(item.kind.includes('DTF printed')&&isLive(item))info.append(el('p','Printed graphic, not embroidery or a sewn patch. Digital mockups only.','oc-note'));
    if(!review){
      const link=el('a','Get the Calloway Brief');
      link.href=import.meta.env.BASE_URL+'brief/newsletter/';
      info.append(link);
    }
    if(isLive(item)||/tee|hoodie|cap|quarter-zip|polo/i.test(item.kind)){
      let stage=productStage(item);
      stage.classList.add('oc-detail-stage');
      if(item.colors?.length){
        info.append(el('p','Available colors at last check: '+item.colors.join(', ')+'.','oc-note'));
        if(item.colorMockups && Object.keys(item.colorMockups).length>1){
          const label=el('label','Preview color: ','oc-note'), select=el('select');
          select.setAttribute('aria-label','Preview color');
          for(const color of item.colors){if(item.colorMockups[color])select.add(new Option(color,color))}
          const defaultColor=item.colors.find(color=>item.colorMockups?.[color]===item.mockup);
          if(defaultColor)select.value=defaultColor;
          select.onchange=()=>{const next=productStage(item,true,item.colorMockups?.[select.value]);next.classList.add('oc-detail-stage');stage.replaceWith(next);stage=next};
          label.append(select);info.append(label);
        }
      }
      info.append(el('p',item.mockup?'Digital product mockup from Printify (or illustrative artwork if unavailable); actual appearance depends on your selected options.':'Illustrative preview; actual availability, colors and placement are confirmed on Printify.', 'oc-note'));
      const toggle=el('details');
      toggle.append(el('summary','See artwork'),img);
      info.append(toggle);
      detail.replaceChildren(close,stage,info);
    } else detail.replaceChildren(close,img,info);
    detail.showModal();
  }
  function render(){
    for(const b of Array.from(filters.querySelectorAll('button'))) b.setAttribute('aria-pressed',String(b.textContent===active));
    const collection=collections.value;
    const matches=products.filter(p=>(active==='All'||active===categoryOf(p))
      &&(collection==='All collections'||themeOf(p)===collection||p.collection===collection)
      &&[p.name,p.kind,p.group,themeOf(p),p.collection??''].join(' ').toLowerCase().includes(search.value.trim().toLowerCase()));
    const available=matches.filter(isLive);
    const pending=matches.filter(p=>!isLive(p));
    const list=upcoming.checked||review?[...available,...pending]:available;
    tally.textContent=available.length+' available'+((upcoming.checked||review)?' · '+pending.length+' upcoming':'');
    grid.replaceChildren();
    if(!list.length){
      const empty=el('div','','oc-empty');
      empty.append(el('p',pending.length?'Products in this collection are being prepared.':'No products match these filters.'));
      if(pending.length){const preview=el('button','Show upcoming designs','oc-reset');preview.onclick=()=>{upcoming.checked=true;render()};empty.append(preview)}
      const clear=el('button','Clear filters','oc-reset');
      clear.onclick=()=>{active='All';collections.selectedIndex=0;search.value='';upcoming.checked=review;render()};empty.append(clear);grid.append(empty);
    }
    for(const item of list) {
      const card=el('button','','oc-item');
      const stage=isLive(item)?productStage(item):artworkStage(item);
      const body=el('div','','oc-body'), k=item.kind;
      body.append(el('span',k,'oc-label'),el('strong',item.name));
      if(item.collection)body.append(el('span',item.collection,'oc-note'));
      if(isLive(item)&&item.verified){body.append(el('span',displayRange(item.verified.priceCents),'oc-price'));if(item.colors?.length)body.append(el('span',item.colors.length+' colors','oc-note'));body.append(el('span','Choose options','oc-card-action'));}
      else body.append(el('span','Coming soon · Design preview','oc-note'));
      card.append(stage,body);card.onclick=()=>show(item);grid.append(card);
    }
  }
  collections.onchange=render;upcoming.onchange=render;search.oninput=render;render();
}
