import assert from 'node:assert/strict';
import { fundingSnapshot,fundingText,publicImage,illustratedHtml,validateLayout,renderApprovedTemplate } from '../supabase/functions/brief-admin/layout.mjs';
const p={budget:{year:2027,total:5127},goals:[{item:'Ask the records',amount:600}],progress:{net_direct_contributions:48.25,net_merchandise_proceeds:8.13,merchandise_pending_payout:8.13,publisher_merchandise_proceeds:8.13,allocated_to_prior_goals:0,as_of:'2026-12-28'}};
const funding=fundingSnapshot(p);assert.equal(funding.total,5638);assert.match(fundingText(funding),/\$56\.38/);assert.match(fundingText(funding),/1\.1%/);assert.match(fundingText(funding),/9\.4%/);assert.match(fundingText(funding),/pending payout/);
const body='RECENT REPORTING\n\nCounty news (Source, 2026-12-28)\nSummary <script>not HTML</script>\nOriginal source: https://example.org/article\n\nHUB FUNDING PROGRESS\n\n'+fundingText(funding);
const url='https://opencalloway.org/brief/news.webp';
const images={layout_version:2,required:['hero'],hero:url,figures:[{anchor:'County news (Source',url,alt:'Illustration',caption:'AI editorial illustration'}],funding};
assert.equal(validateLayout(body,images),null);assert.ok(validateLayout(body,{...images,hero:'https://not-ours.invalid/foo'}));assert.ok(validateLayout(body,{...images,figures:[{...images.figures[0],anchor:'Absent'}]}));assert.ok(validateLayout(body,{...images,funding:{...funding,total:1}}));assert.equal(publicImage('https://ccvfdtgjwwjfrzcvocom.supabase.co/storage/v1/object/public/ticket-photos/approved.jpg'),true);assert.equal(publicImage('https://ccvfdtgjwwjfrzcvocom.supabase.co/storage/v1/object/public/ticket-photos-private/secret.jpg'),false);
for (const frequency of ['weekly','monthly']) {
 const html=illustratedHtml('The Calloway Brief · 2026-12-28 · '+frequency,body,'https://opencalloway.org','123 Test <Street>','https://opencalloway.org/unsubscribe?token=sample',images);
 assert.match(html,frequency==='monthly'?/Monthly edition/:/Weekly edition/);
 for(const s of ['#234a3d','#fffdf6','$56.38','1.1%','9.4%','AI editorial illustration','123 Test &lt;Street&gt;','Unsubscribe'])assert.ok(html.includes(s),s);
 assert.ok(!html.includes('<script>'));assert.equal((html.match(/<img /g)||[]).length,2);
}
const template='<!doctype html><html><body><img src="{{FUNDING_IMAGE}}"><p>{{POSTAL_ADDRESS}}</p><a href="{{UNSUBSCRIBE_URL}}">Unsubscribe</a><a href="{{ARCHIVE_URL}}">Read online</a></body></html>';
const html=renderApprovedTemplate(template,'123 <Street>','https://opencalloway.org/unsubscribe?token=sample',url,'https://opencalloway.org/brief/issues/abc/');
assert.ok(html.includes('123 &lt;Street&gt;'));assert.ok(!html.includes('{{'));assert.ok(html.includes(url));assert.throws(()=>renderApprovedTemplate(template,'X','Y',undefined,'A'));
console.log('Illustrated weekly and monthly layout, funding, escaping, image allowlist and approved-template tests passed.');
