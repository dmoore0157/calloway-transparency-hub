import { issueShareLinks } from '../_shared/brief-links.mjs';
// Shared email-safe presentation for weekly and monthly issues. No subscriber data here.
export const escapeEmail = value => String(value ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const money = n => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
const pct = (n,d) => d>0 ? (100*n/d).toFixed(1) : '0.0';
const cents = n => { if(typeof n!=='number'||!Number.isFinite(n)||Math.abs(n*100-Math.round(n*100))>1e-7)throw Error('Invalid funding snapshot');return Math.round(n*100); };
export function fundingSnapshot(giving) {
  const p=giving?.progress, b=giving?.budget, g=giving?.goals?.[0];
  if(!p || !/^\d{4}-\d{2}-\d{2}$/.test(p.as_of) || !g?.item)throw Error('Missing funding snapshot');
  const gifts=cents(p.net_direct_contributions),merch=cents(p.net_merchandise_proceeds),pending=cents(p.merchandise_pending_payout),publisher=cents(p.publisher_merchandise_proceeds),annual=cents(b.total),goal=cents(g.amount),allocated=cents(p.allocated_to_prior_goals);
  if(annual<=0||goal<=0||allocated<0||pending<0||publisher<0)throw Error('Invalid funding goal');
  return {gifts,merch,pending,publisher,annual,goal,allocated,total:gifts+merch,goalName:g.item,asOf:p.as_of,year:b.year};
}
// Use the last sent issue of the same frequency. With no monthly predecessor, start at the preceding calendar month in Central time.
export function editorialSince(lastSent,frequency,now=new Date()){
  if(lastSent)return lastSent;
  if(frequency!=='monthly')return new Date(now.getTime()-7*86400e3).toISOString();
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'numeric'}).formatToParts(now);
  const year=Number(parts.find(p=>p.type==='year').value),month=Number(parts.find(p=>p.type==='month').value);
  const midnight=new Date(Date.UTC(year,month-2,1,6));
  const zone=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',timeZoneName:'shortOffset'}).formatToParts(midnight).find(p=>p.type==='timeZoneName').value;
  const offset=Number(zone.replace('GMT',''));
  return new Date(Date.UTC(year,month-2,1,-offset)).toISOString();
}
export function fundingText(f) {
  return `As of ${f.asOf}, the Hub has ${money(f.total)} in combined earned funding toward its ${money(f.annual)} ${f.year} estimated operating budget (${pct(f.total,f.annual)}%): ${money(f.gifts)} in net direct contributions and ${money(f.merch)} in net merchandise proceeds after recorded order costs, before unallocated overhead. ${money(f.pending)} of merchandise proceeds is pending payout; ${money(f.publisher)} is from publisher merchandise purchases. Pending proceeds are not cash received. Publisher test gifts are excluded. Payout transfers are not additional revenue. First milestone: ${f.goalName}, ${money(f.goal)} (${pct(Math.max(0,f.total-f.allocated),f.goal)}%).\n\nShop: https://opencalloway.org/shop/\nGive once or monthly: https://opencalloway.org/support/\nGifts buy no influence over coverage. Gifts are received by Cited Digital LLC; the Hub is not yet a nonprofit and gifts are not tax deductible.`;
}
export function publicImage(url) {
  try {const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password&&(u.hostname==='opencalloway.org'||(u.hostname==='ccvfdtgjwwjfrzcvocom.supabase.co'&&/^\/storage\/v1\/object\/public\/(brief-images|ticket-photos)\//.test(u.pathname)));}catch{return false;}
}
const P='margin:0 0 18px;font:17px/1.60 Georgia,Times New Roman,serif;color:#283636';
const C='font:12px/1.45 Arial,sans-serif;color:#5d695f;margin:7px 0 16px';
const heading=t=>`<h2 style="font:bold 27px/1.2 Georgia,serif;color:#234a3d;margin:0 0 15px">${escapeEmail(t)}</h2>`;
const section=(content,bg='#fffdf6')=>`<tr><td class="pad" style="padding:28px 36px;background:${bg};border-top:1px solid #d9d9cc">${content}</td></tr>`;
function linked(s){return String(s).split(/(https:\/\/[^\s]+)/g).map((x,i)=>i%2?`<a href="${escapeEmail(x)}" style="color:#234a3d;text-decoration:underline;overflow-wrap:anywhere">${escapeEmail(x)}</a>`:escapeEmail(x)).join('');}
const paragraph=s=>`<p style="${P}">${s.split('\n').map(linked).join('<br>')}</p>`;
const art=(url,alt,caption)=>publicImage(url)?`<div style="margin:0 0 16px"><img src="${escapeEmail(url)}" width="568" alt="${escapeEmail(alt)}" style="display:block;border:0;width:100%;height:auto"><div style="${C}">${escapeEmail(caption)}</div></div>`:'';
const button=(label,url)=>`<a href="${escapeEmail(url)}" style="display:inline-block;background:#234a3d;color:#fff;padding:13px 19px;text-decoration:none;font:bold 15px/1.3 Arial,sans-serif;border-radius:6px;margin:4px 8px 4px 0">${escapeEmail(label)}</a>`;
function fundingGraphic(f,thermometerUrl){
  if(!f||!Number.isSafeInteger(f.total)||f.annual<=0||f.goal<=0)return '';
  const bar=(n,d)=>{const width=Math.max(0,Math.min(100,100*n/d));return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#e6e2d6;height:18px;border-radius:8px"><tr><td width="${width.toFixed(2)}%" style="background:#b99148;height:18px;border-radius:8px">&nbsp;</td><td>&nbsp;</td></tr></table>`;};
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4efe3;border:1px solid #d9d9cc;margin:0 0 20px"><tr>${publicImage(thermometerUrl)?`<td width="27%" valign="middle" style="padding:12px 0 12px 10px"><img src="${escapeEmail(thermometerUrl)}" width="115" alt="Thermometer showing ${pct(f.total,f.annual)}% of the annual funding goal" style="display:block;width:100%;height:auto;max-width:115px"></td>`:''}<td style="padding:24px;font-family:Arial,sans-serif;color:#234a3d"><strong>${escapeEmail(f.year)} HUB FUNDING</strong><div style="font:bold 42px/1.2 Georgia,serif;margin:12px 0">${money(f.total)}</div><p style="font-size:15px">${pct(f.total,f.annual)}% of ${money(f.annual)} annual goal</p>${bar(f.total,f.annual)}<p style="font-size:14px">${money(f.gifts)} net direct gifts + ${money(f.merch)} net merchandise</p><strong>First milestone · ${escapeEmail(f.goalName)}</strong><p style="font-size:15px">${pct(Math.max(0,f.total-f.allocated),f.goal)}% of ${money(f.goal)} · ${money(Math.max(0,f.goal-Math.max(0,f.total-f.allocated)))} remaining</p>${bar(f.total-f.allocated,f.goal)}<p style="${C}">As of ${escapeEmail(f.asOf)} · ${money(f.pending)} merchandise payout pending; before unallocated overhead.</p></td></tr></table>`;
}
const known={'RECENT REPORTING':'Recent reporting','THIS WEEK IN CIVIC NEWS':'This week in civic news','ROAD REPORTS & RESPONSES':'Road reports and responses','ROAD REPORT: FOLLOWING THROUGH':'Road report: following through','FISCAL COURT: MINUTES & VOTES':'Fiscal Court: minutes and votes','PLAN YOUR WEEK':'Plan your week','PLAN AHEAD':'Plan ahead','WEATHER':'Weather','THE 2027 FUNDING GOAL':'The 2027 funding goal','HUB FUNDING PROGRESS':'Hub funding progress'};
const isHeading=x=>x.length>3&&x.length<100&&/[A-Z]/.test(x)&&x===x.toUpperCase()&&!/^https?:|^•/.test(x)&&!x.includes('\n');
const label=x=>known[x]||x.charAt(0)+x.slice(1).toLowerCase();
export function validateLayout(body,images){
  if(!images||images.layout_version!==2)return 'Illustrated layout has not been prepared';
  for(const k of images.required??[])if(!publicImage(images[k]))return 'Missing or unapproved required image: '+k;
  for(const f of images.figures??[])if(!publicImage(f.url)||!f.alt||!f.caption||f.caption==='Image credit requires review'||!f.anchor||!body.includes(f.anchor))return 'A story image is missing its approved URL, caption, alt text or matching story';
  if(!images.funding || !Number.isSafeInteger(images.funding.total)||images.funding.total!==images.funding.gifts+images.funding.merch)return 'Funding figures have not been reconciled';
  if(images.funding_image&&!publicImage(images.funding_image))return 'Invalid funding image';
  if(images.approved_html&&(!images.approved_html.startsWith('<!doctype html>')||/data:image\/|\[Mailing address inserted|Unsubscribe \(inserted|PRIVATE EDITORIAL PREVIEW/i.test(images.approved_html)||!images.approved_html.includes('{{POSTAL_ADDRESS}}')||!images.approved_html.includes('{{UNSUBSCRIBE_URL}}')))return 'Approved email HTML is incomplete';
  return null;
}
// The first issue preserves the exact approved preview; its only substitutions are hosted image/footer URLs.
export function renderApprovedTemplate(template,address,unsubscribe,fundingUrl,archive){
  const out=template.replaceAll('{{POSTAL_ADDRESS}}',escapeEmail(address)).replaceAll('{{UNSUBSCRIBE_URL}}',escapeEmail(unsubscribe)).replaceAll('{{FUNDING_IMAGE}}',escapeEmail(fundingUrl??'')).replaceAll('{{ARCHIVE_URL}}',escapeEmail(archive));
  if(/\{\{[A-Z_]+\}\}/.test(out)||!fundingUrl||!out.includes('href="'+escapeEmail(unsubscribe)+'"'))throw Error('Unresolved approved email template');
  return out;
}
export function illustratedHtml(subject,body,site,address,unsubscribe,images={},archive=site+'/brief/issues/'){
  if(images.approved_html)return renderApprovedTemplate(images.approved_html,address,unsubscribe,images.funding_image,archive);
  body=issueShareLinks(body,archive);
  const issueDate=subject.match(/\d{4}-\d{2}-\d{2}/)?.[0]??'';
  const edition=subject.endsWith('monthly')?'Monthly edition':'Weekly edition';
  let sections='',content='',current=''; 
  const flush=()=>{if(content)sections+=section(content,/FUNDING/.test(current)?'#e9eee5':/ROAD|SHOP/.test(current)?'#f2efe3':'#fffdf6');content='';};
  const blocks=body.trim().split(/\n{2,}/);
  content+=heading('Your local civic update')+art(images.hero,'Illustration of local civic reporting','AI editorial illustration · symbolic, not a photograph of an event');
  for(const original of blocks){
    let block=original;const lead=block.split('\n')[0];
    if(isHeading(lead)){
      flush();current=lead;content=heading(label(lead));
      if(/FUNDING/.test(lead))content+=images.funding_image&&images.funding_image_kind!=='thermometer'?art(images.funding_image,'Hub funding progress','Reconciled net contributions and merchandise proceeds'):fundingGraphic(images.funding,images.funding_image_kind==='thermometer'?images.funding_image:undefined);
      if(/^ROAD REPORT/.test(lead))content+=art(images.roads,'Road reports and records','AI editorial illustration · not a photograph of this road');
      if(/^FISCAL COURT/.test(lead))content+=art(images.meetings,'Meeting records and decisions','AI editorial illustration · not a photograph of the meeting');
      block=block.slice(lead.length).trimStart();if(!block)continue;
    }
    for(const f of images.figures??[])if(block.startsWith(f.anchor))content+=art(f.url,f.alt,f.caption);
    content+=paragraph(block);
    if(/Give once or monthly:/.test(block))content+=button('Support the Hub',site+'/support/')+button('Explore the Shop',site+'/shop/');
  }
  flush();
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeEmail(subject)}</title><style>@media(max-width:480px){.pad{padding:22px!important}}</style></head><body style="margin:0;background:#eff0e9"><table role="presentation" cellspacing="0" cellpadding="0" width="100%" style="background:#eff0e9"><tr><td align="center" style="padding:22px 10px"><table role="presentation" cellspacing="0" cellpadding="0" width="100%" style="max-width:640px;background:#fffdf6;border:1px solid #d9d9cc"><tr><td style="background:#192c35;padding:22px 30px 24px;color:white;border-bottom:4px solid #bd974d"><div style="font:bold 10px/1.4 Arial,sans-serif;letter-spacing:2.2px;color:#a2d4ca;text-transform:uppercase">Calloway County Transparency Hub</div><div style="font:bold 27px/1.2 Georgia,serif;margin-top:6px">The Calloway Brief</div><div style="font:11px/1.6 Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#edce8d;margin-top:6px">${edition} · ${escapeEmail(issueDate)}</div></td></tr>${sections}${section(button('Get the app',site+'/app/')+button('Share the Hub',site+'/')+button('Support the Hub',site+'/support/')+button('Shop',site+'/shop/'))}<tr><td style="padding:22px 36px;background:#192c35;color:#d8e3db;text-align:center"><strong>OUR COMMUNITY. OUR HOME.</strong><p><a style="color:#edce8d" href="${escapeEmail(site)}">opencalloway.org</a></p></td></tr></table><div style="font:12px/1.6 Arial,sans-serif;color:#58635b;max-width:600px;padding:16px 20px;text-align:center">Calloway County Transparency Hub · Independent and nonpartisan<br>${escapeEmail(address)}<br><a href="${escapeEmail(archive)}">Read this issue online</a> · <a href="${escapeEmail(unsubscribe)}">Unsubscribe</a></div></td></tr></table></body></html>`;
}
