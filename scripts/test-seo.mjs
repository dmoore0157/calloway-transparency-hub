import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeSeo, indexable } from './seo-html.mjs';

const origin = new URL(process.env.SITE_ORIGIN ?? 'https://opencalloway.org').origin;
const base = process.env.VITE_BASE || (fs.existsSync('public/CNAME') ? '/' : '/calloway-transparency-hub/');
const read = (name) => fs.readFileSync('dist/' + name, 'utf8');
const sitemap = read('sitemap.xml');
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
assert.match(sitemap, /<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
assert.ok(urls.length > 50);
assert.equal(urls.length, new Set(urls).size);
assert.ok(read('robots.txt').includes(`Sitemap: ${origin}${base}sitemap.xml`));
const robots = read('robots.txt');
for (const ua of ['Bytespider', 'AhrefsBot', 'SemrushBot']) assert.match(robots, new RegExp(`User-agent: ${ua}\\n(?:User-agent: .+\\n)*Disallow: /\\n`), ua);
assert.match(robots, /User-agent: \*\nDisallow: \/(?:[^\n]*\/)?admin\/\nAllow: \//);
for (const ua of ['GPTBot', 'ClaudeBot', 'Google-Extended', 'Googlebot', 'OAI-SearchBot', 'PerplexityBot']) assert.ok(!robots.includes(`User-agent: ${ua}`), `${ua} must not be blocked`);
const llms = read('llms.txt');
assert.match(llms, /^# .+\n\n> .+/);
for (const [, url] of llms.matchAll(/\]\((https:[^)]+)\)/g)) {
  assert.ok(url.startsWith(origin + base), url);
  const rel = url.slice((origin + base).length);
  assert.ok(fs.existsSync('dist/' + (rel === '' || rel.endsWith('/') ? rel + 'index.html' : rel)), url);
}
for (const url of urls) {
  assert.ok(url.startsWith(origin + base) && url.endsWith('/') && !/[?#]/.test(url), url);
  const route = url.slice((origin + base).length).replace(/\/$/, '');
  assert.ok(indexable(route), route);
  const doc = read((route ? route + '/' : '') + 'index.html');
  assert.equal([...doc.matchAll(/rel="canonical"/g)].length, 1, route);
  assert.ok(doc.includes(`rel="canonical" href="${url}"`), route);
  assert.ok(doc.includes(`property="og:url" content="${url}"`), route);
  assert.match(doc, /<noscript><main[^>]*><h1>[^<]+<\/h1>/, route);
  assert.doesNotMatch(doc, /name="robots" content="noindex"/, route);
  const image = doc.match(/property="og:image" content="([^"]+)"/)?.[1];
  assert.ok(image?.startsWith('https://'), route);
  if (image.startsWith(origin + base)) assert.ok(fs.existsSync('dist/' + image.slice((origin + base).length)), image);
}
for (const page of ['admin/index.html', 'admin/brief/index.html', 'admin/notifications/index.html', 'admin/merch/index.html', 'admin/contributors/index.html', 'admin/photos/index.html', 'ask/index.html', 'roads/report/index.html', '404.html']) {
  const doc = read(page);
  assert.match(doc, /name="robots" content="noindex"/, page);
  assert.doesNotMatch(doc, /rel="canonical"/, page);
}

const home = read('index.html');
const structured = JSON.parse(home.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
assert.deepEqual(structured['@graph'].map((entry) => entry['@type']), ['Organization', 'WebSite']);
assert.match(structured['@graph'][0].description, /independent/i);
const story = makeSeo({
  route: 'brief/story/fixture', origin, base, title: 'A < B & C', description: '</script> and a summary',
  story: { summary: 'A description with < & >', source: 'Original publisher', source_url: 'https://example.com/story', record_url: '//not-an-internal-road.test' }, stories: [], details: new Map(),
});
assert.ok(story.body.includes('A &lt; B &amp; C') && story.body.includes('https://example.com/story') && !story.body.includes('not-an-internal-road'));
const data = JSON.parse(story.head.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
const article = data['@graph'].find((entry) => entry['@type'] === 'WebPage');
assert.ok(article.citation && !article.author && !article.datePublished);
// Installable hub: the manifest's icons exist, the service worker was generated for this build and caches only files
// that exist, and it never handles admin pages or the version check.
const manifest = JSON.parse(read('manifest.webmanifest'));
for (const icon of manifest.icons) assert.ok(fs.existsSync('dist/' + icon.src), `manifest icon ${icon.src} missing`);
assert.ok(manifest.icons.some((i) => i.purpose === 'maskable') && manifest.display === 'standalone');
const sw = read('sw.js');
assert.ok(sw.includes(JSON.parse(read('version.json')).id), 'sw.js was not generated for this build');
for (const u of JSON.parse(sw.match(/const PRECACHE = (\[[^\n]*\]);/)[1])) assert.ok(u === '/' || fs.existsSync('dist' + u), `precached ${u} missing`);
assert.ok(/admin/.test(sw) && sw.includes("'/version.json'"), 'sw.js must bypass /admin and version.json');
assert.ok(read('app/index.html').includes('Get the app'), '/app page not prerendered');
assert.ok(read('support/index.html').includes('Support the hub'), '/support page not prerendered');
const givingData = JSON.parse(fs.readFileSync('data/giving.json', 'utf8'));
const cents = (n) => Math.round(n * 100);
assert.equal(givingData.budget.lines.reduce((t, l) => t + cents(l.amount), 0), cents(givingData.budget.total), 'support budget lines must add up to the total');
const funding = givingData.progress;
for (const k of ['net_direct_contributions','net_merchandise_proceeds','merchandise_pending_payout','publisher_merchandise_proceeds','allocated_to_prior_goals']) {
  assert.ok(Number.isFinite(funding[k]) && Math.abs(funding[k] * 100 - cents(funding[k])) < 1e-7, `funding ${k} must be a numeric cent-precise amount`);
}
assert.ok(funding.net_direct_contributions >= 0 && funding.merchandise_pending_payout >= 0 && funding.allocated_to_prior_goals >= 0, 'funding received, pending payout and allocations must not be negative');
assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(funding.as_of), 'reconciled funding snapshot needs an as-of date');
assert.ok(!('amount' in funding), 'do not maintain a duplicate manually entered total');
const issueRoutes = urls.filter((url) => /\/brief\/issues\/[0-9a-f-]{36}\/$/.test(url));
if (issueRoutes.length) {
  const latest = read(issueRoutes[0].slice((origin + base).length) + 'index.html');
  assert.match(latest, /property="og:type" content="article"/);
  assert.match(latest, /property="og:title" content="The Calloway Brief/);
  assert.match(latest, /property="og:image" content="https:\/\//);
}
console.log(`Verified robots, ${urls.length} site-generated canonical URLs, public HTML, social images, noindex and safe JSON-LD.`);

// Merchandise: purchasable listings only use the verified merchant's HTTPS domain; concepts cannot order.
assert.ok(read('shop/index.html').includes('Open Calloway Shop'), '/shop not prerendered');
assert.ok(urls.includes(origin + base + 'shop/'), 'shop route not indexed');
assert.ok(!urls.some(u => u.includes('/admin/merch/')), 'private merch admin route must not be indexed');
assert.ok(!urls.some(u => u.includes('/admin/contributors/')), 'private contributors route must not be indexed');
const merch = JSON.parse(fs.readFileSync('src/pages/shop/catalog.json', 'utf8'));
const linked = merch.filter(p => p.status === 'Live');
assert.ok(linked.length > 0, 'shop has no live products');
assert.equal(new Set(linked.map(p => p.checkout)).size, linked.length, 'duplicate live product URL');
for (const p of merch) {
  assert.ok(fs.existsSync('dist/shop-art/' + p.image + '.webp'), 'missing artwork: ' + p.image);
  if (p.status === 'Live') {
    assert.match(p.checkout, /^https:\/\/(?:shop\.opencalloway\.org|open-calloway\.printify\.me)\/product\/\d+$/);
    assert.ok(p.verified && p.verified.priceCents.every(n => Number.isInteger(n) && n > 0), 'unverified retail price');
    assert.ok(!/opossum|possum/i.test(p.name), 'excluded design published');
  } else assert.equal(p.checkout, '', 'unreleased concept has live checkout');
}
console.log('Merchandise: checked public and protected route shells, artwork, live product URLs and concept gating.');

const official = merch.filter(p => p.group === 'Official Hub');
for (const name of ['Official Hub Logo Tee','Official Hub Logo Hoodie','Official Hub Logo Quarter-Zip','Official Hub Mark Cap','Official Hub Logo Mug','Official Hub Mark Sticker','Official Hub Logo Tote']) {
  assert.ok(official.some(p => p.name === name && p.status === 'Live'), 'missing original official product: '+name);
}
const premium = official.filter(p => p.collection === 'Premium embroidery');
for (const name of ['Port Authority Golf Polo','Under Armour Performance Golf Polo','adidas Performance Quarter-Zip','Eco Raglan Hoodie']) {
  assert.ok(premium.some(p => p.name === name && p.status === 'Live' && /embroidered/i.test(p.kind)), 'missing premium embroidered product: '+name);
}
assert.ok(merch.filter(p=>p.name==='Kentucky Lake Sunset').every(p=>p.image==='Lake-Preview'), 'lake artwork preview incorrect');

for (const p of linked.filter(p=>p.colors)) {
  assert.ok(p.colors.length >= 2, 'apparel color expansion missing: '+p.name);
  assert.equal(new Set(p.colors).size, p.colors.length, 'duplicate displayed color: '+p.name);
  for (const color of p.colors) assert.match(p.colorMockups[color], /^https:\/\/images-api\.printify\.com\/mockup\//, 'missing verified color preview: '+p.name+' '+color);
}
for(const p of linked) assert.match(p.mockup, /^https:\/\/(?:images-api\.printify\.com\/mockup\/|d123s6f1z9g2wk\.cloudfront\.net\/files\/)/, 'invalid merchant mockup');

assert.match(read('shop/index.html'), /img-src [^;]*https:\/\/images-api\.printify\.com\/mockup\/[^;]*https:\/\/d123s6f1z9g2wk\.cloudfront\.net\/files\//, 'merchant images must be allowed by CSP');

// The Shop uses a dedicated share card; the homepage retains its existing one.
assert.ok(read('shop/index.html').includes(`property="og:image" content="${origin}${base}og/shop.png"`));
assert.ok(read('shop/index.html').includes(`name="twitter:image" content="${origin}${base}og/shop.png"`));
assert.ok(read('index.html').includes(`property="og:image" content="${origin}${base}og/home.png"`));
const shopImage = fs.readFileSync('dist/og/shop.png');
assert.equal(shopImage.readUInt32BE(16),1200,'shop preview width');
assert.equal(shopImage.readUInt32BE(20),630,'shop preview height');
