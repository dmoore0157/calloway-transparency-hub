type Product = { name:string; kind:string; image:string; group:string; status:string; checkout:string };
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
    el('p',review?'Collection review. Illustrations show approximate placement. Select a design to inspect the artwork.':'Local designs that help keep the Transparency Hub free. Browse our product concepts and artwork while ordering is being set up.'));
  const hero=el('img');
  hero.src=asset('Square-to-Lake');
  hero.alt='From the Square to the Lake';
  heading.append(copy,hero);
  const tools=el('div','','oc-tools'), search=el('input'), select=el('select');
  search.type='search';
  search.placeholder='Search designs';
  search.setAttribute('aria-label','Search designs');
  select.setAttribute('aria-label','Product type');
  for(const v of ['All products',...new Set(products.map(x=>x.kind))]) select.add(new Option(v,v));
  const tally=el('span','','oc-count');
  tally.setAttribute('aria-live','polite');
  tools.append(search,select,tally);
  const filters=el('div','','oc-filters'), grid=el('div','','oc-grid');
  const detail=el('dialog','','oc-detail');
  detail.setAttribute('aria-label','Product details');
  root.append(heading,filters,tools,grid,detail);
  let active='All';
  for(const name of ['All','Apparel',...new Set(products.map(x=>x.group)),...(review?['Draft','Concept']:[])]) {
    const b=el('button',name);
    b.onclick=()=>{active=name;render()};
    filters.append(b);
  }
  function productStage(item:Product){
      const stage=el('div','','oc-stage'), img=el('img');
      const k=item.kind;
      const shape=k.includes('tee')?'tee':k==='Hoodie'?'hood':k.includes('quarter-zip')?'quarter':k.includes('cap')?'cap':k.includes('tote')?'bag':k.includes('keychain')?'key':k.includes('mug')?'cup':k.includes('tumbler')?'flask':k.includes('flag')?'flag':'print';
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
    if(!review && /^https:\/\/shop\.opencalloway\.org\//.test(item.checkout)){
      const buy=el('a','Choose options on Printify','oc-buy');
      buy.href=item.checkout;
      info.append(buy);
    } else {
      info.append(el('p',review?(item.status==='Draft'?'Unpublished Printify draft. Check the supplier proof before release.':'Artwork concept. No confirmed product listing.'):(item.status==='Concept'?'New design preview. Supplier proof and garment options are pending.':'Preview only. Ordering is not open yet.')));
    }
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
      && [p.name,p.kind,p.group].join(' ').toLowerCase().includes(search.value.trim().toLowerCase()));
    tally.textContent=list.length+(list.length===1?' item':' items');
    grid.replaceChildren();
    if(!list.length){
      const clear=el('button','No matches. Clear filters','oc-reset');
      clear.onclick=()=>{active='All';select.selectedIndex=0;search.value='';render()};
      grid.append(clear);
    }
    for(const item of list) {
      const card=el('button','','oc-item');
      const stage=productStage(item);
      const body=el('div','','oc-body');
      const k=item.kind;
      body.append(el('span',k,'oc-label'),el('strong',item.name),el('span',review?item.status+'  ·  View artwork':item.checkout?'View options →':item.status==='Concept'?'New design • Preview →':'Preview design →','oc-note'));
      card.append(stage,body);card.onclick=()=>show(item);grid.append(card);
    }
  }
  select.onchange=render;search.oninput=render;render();
}
