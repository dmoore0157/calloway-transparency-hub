// After `vite build`: write a real index.html for every known route (so deep links and link previews work on
// GitHub Pages, which only serves files), plus a 404.html that boots the app and restores the requested path.
import fs from 'node:fs';
import path from 'node:path';
import { SITE_NAME, escapeHtml as esc, indexable, makeSeo, routePath } from './seo-html.mjs';
const dist = 'dist';
const html = fs.readFileSync(path.join(dist, 'app.html'), 'utf8');
fs.rmSync(path.join(dist, 'app.html'));
const base = (html.match(/<script type="module" crossorigin src="([^"]+)\/assets\//) || [, ''])[1] + '/';
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const audits = read('data/audits.json').audits, elections = read('data/elections.json').elections, offices = read('data/officials.json').offices, meetings = read('data/meetings.json').meetings, motions = read('data/motions.json').motions, members = read('data/members.json').members, lines = read('data/budget/fy2027.json').lines;
const cityCouncil = read('data/city/council_2027.json'), cityPeople = [cityCouncil.mayor, ...cityCouncil.council];
const routes = [
  ['city', 'City of Murray', 'City budget, council, planning, boards and official records, separate from Calloway County government.'],
  ['city/money', 'Murray city money', 'The City of Murray FY2027 budget for every fund, the General Fund, and five audited years, FY2021 to FY2025.'],
  ['city/money/sources', 'Where Murray city money comes from', 'City of Murray General Fund receipts in the FY2027 budget: taxes, fees, utility transfers and grants.'],
  ['city/money/where-it-goes', 'Where Murray city money goes', 'City of Murray FY2027 spending by department, local allocations and every city fund.'],
  ['city/money/budget-vs-actual', 'Murray city budget vs. actual', 'The City of Murray General Fund plan next to what actually happened, from five City audits.'],
  ['city/money/lines', 'Murray city budget line items', 'Search every City of Murray General Fund budget line for FY2027.'],
  ['city/money/grants', 'Murray city grants and projects', 'Grants, donations and special project spending in the City of Murray FY2027 budget.'],
  ['city/money/debt', 'Murray city debt', 'What the City of Murray owed at June 30, 2025, and when it comes due.'],
  ['city/decisions', 'Murray city decisions', 'Council meetings, agendas, ordinances and records access with clear status labels.'],
  ['city/people', 'Murray mayor and council, 2027–2028', 'The new Murray mayor and 12 City Council members: 2026 vote totals, what each said during the campaign, and where they stand on 911.'],
  ...cityPeople.map((p) => [`city/people/${p.id}`, `${p.name}, ${p.role === 'mayor' ? 'Mayor of Murray' : 'Murray City Council'}`, `What ${p.name} said during the 2026 campaign, quoted from the source, with 2026 vote totals.`]),
  ['city/planning', 'Murray planning and boards', 'Planning, zoning and city board directory with official links.'],
  ['city/records', 'Murray city source records', 'City budgets, audit, council, calendar, planning and records links.'],
  ['brief', 'Local News', 'Recent civic reporting from local newsrooms, with original sources and a searchable older archive.'],
  ['brief/newsletter', 'Get the Calloway Brief', 'Sign up for a sourced weekly email about Calloway County.'],
  ['brief/issues', 'Past issues of the Calloway Brief', 'Read recent issues of the free weekly email about Calloway County government, roads and local news.'],
  ['app', 'Get the app', 'Put the Calloway County Transparency Hub on your Home Screen and get alerts for agendas, minutes and your road reports. Free, no account.'],
  ['shop', 'Open Calloway Shop', 'Explore local designs celebrating Murray, Calloway County and Kentucky Lake.'],
  ['support', 'Support the hub', 'The Calloway County Transparency Hub is free for everyone. Optional support pays for its running costs and buys no say over what it publishes.'],
  ['money', 'County Budget', 'Where Calloway County money comes from and where it goes, FY2018 to FY2027.'],
  ['money/sources', 'Where the money comes from', 'Calloway County General Fund revenue by source.'],
  ['money/where-it-goes', 'Where the money goes', 'Calloway County spending by category, with a follow-your-dollar calculator.'],
  ['money/budget-vs-actual', 'Budget vs. actual', 'What Calloway County planned to spend versus what it spent.'],
  ['money/lines', 'Budget line items', 'Every account in the Calloway County FY2026-27 budget.'],
  ['money/grants', 'Grants and outside funding', 'Outside money Calloway County pursued and won.'],
  ['money/debt', 'Debt and obligations', 'What Calloway County owes.'],
  ['decisions', 'Fiscal Court decisions', 'Meetings, motions, votes and member scorecards.'],
  ['decisions/meetings', 'Fiscal Court meetings', 'Every meeting since November 2021, summarized and linked to the minutes.'],
  ['decisions/calendar', 'Calendar of meetings and events', 'Upcoming Calloway County Fiscal Court meetings with agendas, other public meetings and community events. Subscribe in your calendar app.'],
  ['decisions/votes', 'Vote tracker', 'Every motion: who moved it, who seconded, and the result.'],
  ['decisions/members', 'Members and scorecards', 'Attendance, motions, seconds, nays and abstentions for each member.'],
  ['decisions/ordinances', 'Ordinances', 'Calloway County ordinances by category.'],
  ['decisions/who-represents-me', 'Who represents me', 'Find your magistrate district.'],
  ['roads', 'Road requests map', 'Every road problem residents have reported, on a map.'],
  ['roads/report', 'Report a road problem', 'Report a pothole, washout, or drainage problem and get the county form pre-filled.'],
  ['roads/list', 'All road requests', 'Searchable list of resident road requests.'],
  ['roads/districts', 'Road requests by district', 'Open requests and response times by magistrate district.'],
  ['leaders', 'Leaders', 'Profiles of every elected official: votes, promises, audits and elections.'],
  ['leaders/promises', 'Promise scoreboard', 'What Calloway County officials promised and what happened.'],
  ['leaders/promises/all', 'All commitments', 'Every logged commitment.'],
  ['leaders/methodology', 'How ratings work', 'The published rulebook for rating promises.'],
  ['leaders/elections', 'Elections', 'Every county race, candidate and result.'],
  ...elections.map((e) => [`leaders/elections/${e.id}`, `Calloway County ${e.label}`, `Every county race, candidate, vote total and result.`]),
  ...offices.filter((o) => !o.current.member_id).map((o) => [`leaders/office/${o.id}`, `${o.current.name}, ${o.office}`, `Who holds the office, how they were elected, and the state audits of the office.`]),
  ['records', 'Reports and audits', 'The documents behind every number.'],
  ['records/audits', 'State audits of the Fiscal Court', 'Every state audit finding, the county response and whether it came back.'],
  ...audits.map((a) => [`records/audits/${a.fy}`, `FY${a.fy} state audit of the Fiscal Court`, `${a.findings.length} finding${a.findings.length === 1 ? '' : 's'}: ${a.findings.map((f) => f.title).join('; ') || 'none'}.`]),
  ['records/sources', 'Sources', 'Where each figure comes from.'], ['records/glossary', 'Glossary', 'Plain-English definitions.'], ['records/data', 'Data downloads', 'Every dataset as JSON and CSV.'], ['records/corrections', 'Corrections log', 'Every correction made to the hub.'], ['records/about', 'About and methodology', 'Who runs the hub and how it is built.'],
  ['ask', 'Ask the records', 'Ask questions about Calloway County and City of Murray budgets, audits, votes, officials and elections. Every answer is cited and checked against the public record.'],
  ['feedback', 'Feedback', 'Suggest improvements and vote on ideas.'], ['admin', 'Admin', 'Editor sign-in.'],
  ['admin/brief', 'Brief editor', 'Editor sign-in for the Calloway Brief.'],
  ...['photos', 'tickets', 'ideas', 'flags', 'commitments', 'traffic', 'notifications', 'merch', 'contributors'].map((page) => [`admin/${page}`, 'Admin', 'Editor sign-in.']),
  ...meetings.map((m) => [`decisions/meetings/${m.id}`, `Fiscal Court meeting, ${m.date_label}`, m.summary[0]]),
  ...motions.map((m) => [`decisions/motions/${m.id}`, `Motion ${m.date}: ${m.text.slice(0, 80)}`, `${m.result_label}. Moved by ${m.mover ?? 'unknown'}${m.seconder ? `, seconded by ${m.seconder}` : ''}.`]),
  ...members.map((m) => [`leaders/${m.id}`, `${m.full_name}, ${m.title}`, `Voting record, promises, audits and election results for ${m.full_name}.`]),
  ...lines.map((l) => [`money/lines/${encodeURIComponent(l.account)}`, `${l.name} (${l.fund})`, `Budget line ${l.account}: $${l.amount.toLocaleString()} in FY2026-27.`]),
];

// Content Security Policy, added to every page as a <meta> tag (GitHub Pages cannot send headers). Scripts may only
// come from the site itself plus the exact inline snippets in app.html, hashed here; styles allow inline because
// React sets them as attributes; the map needs blob: workers and its tile host; the API host is the only remote
// connection. Keep this in step with new third-party hosts.
import { createHash } from 'node:crypto';
const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || (fs.readFileSync('.env.production', 'utf8').match(/^VITE_SUPABASE_URL=(\S+)/m) || [])[1] || '').replace(/\/$/, '');
const TILES = 'https://tiles.openfreemap.org';
const TURNSTILE = 'https://challenges.cloudflare.com';
const PHOTON = 'https://photon.komoot.io'; // places and addresses for the road finder, asked from the browser (src/lib/places.ts)
// Cloudflare Web Analytics: Cloudflare adds its cookieless beacon to each page at the edge (the site is proxied through
// Cloudflare). The script loads from static.cloudflareinsights.com and reports to the site's own /cdn-cgi/rum or to
// cloudflareinsights.com.
const CF_INSIGHTS_SCRIPT = 'https://static.cloudflareinsights.com';
const CF_INSIGHTS = 'https://cloudflareinsights.com';
function withCsp(doc) {
  const hashes = [...doc.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
  const policy = [
    `default-src 'self'`,
    `script-src 'self' ${hashes.join(' ')} ${TURNSTILE} ${CF_INSIGHTS_SCRIPT}`,
    `style-src 'self' 'unsafe-inline'`,
    // Printify storefront product previews only; no new script or network permissions.
    `img-src 'self' data: blob: ${SUPABASE_URL} ${TILES} https://images-api.printify.com/mockup/ https://d123s6f1z9g2wk.cloudfront.net/files/`,
    `font-src 'self' data:`,
    `connect-src 'self' ${SUPABASE_URL} ${TILES} ${PHOTON} ${CF_INSIGHTS}`,
    `worker-src 'self' blob:`,
    `child-src blob: ${TURNSTILE}`,
    `frame-src ${TURNSTILE}`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `upgrade-insecure-requests`,
  ].join('; ');
  return doc.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n<meta http-equiv="Content-Security-Policy" content="${policy}" />`);
}
const seen = new Set();
// Share cards must use absolute URLs. Keep canonical URLs at the actual Pages directory path.
const OG_CARDS = new Set(['money', 'decisions', 'roads', 'leaders', 'records', 'ask', 'shop']);
const ORIGIN = new URL(process.env.SITE_ORIGIN ?? 'https://opencalloway.org').origin;
const HOME_DESCRIPTION = "Calloway County, Kentucky's budget, spending, Fiscal Court votes, road requests, and public records in plain English. Independent and nonpartisan.";
const DEFAULT_IMAGE = `${ORIGIN}${base}og/home.png`;
const published = new Map();
const issuePreviews = new Map();
const anonKey = process.env.VITE_SUPABASE_ANON_KEY || (fs.readFileSync('.env.production', 'utf8').match(/^VITE_SUPABASE_ANON_KEY=(\S+)/m) || [])[1];
async function publicRows(query, profile) {
  if (!SUPABASE_URL || !anonKey) throw Error('Published data is not configured');
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${query}`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, ...(profile ? { 'Accept-Profile': profile } : {}) },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error(`Public data fetch returned ${response.status}`);
  return response.json();
}


function storyImage(value) {
  if (/^https:\/\//i.test(value ?? '')) return value;
  if (/^[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|webp)$/i.test(value ?? '') && fs.existsSync(path.join(dist, 'brief', value))) {
    return `${ORIGIN}${base}brief/${value}`;
  }
  return null;
}
// This public reader uses the same published-only feed and bound as the app. Never query editor data.
try {
  for (const story of await publicRows('brief_stories?select=id,title,summary,source,source_url,image_url,record_url,published_at,priority&status=eq.published&order=published_at.desc&limit=150', 'hub')) {
    if (!/^[a-z0-9][a-z0-9-]{0,89}$/.test(story.id) || !story.title || !story.summary) continue;
    const route = `brief/story/${story.id}`;
    published.set(route, story);
    routes.push([route, story.title, String(story.summary).slice(0, 180), storyImage(story.image_url)]);
  }
} catch (e) {
  console.warn(`Story share previews unavailable this build: ${e.message}`);
}
// Every sent issue needs its own HTML file: social crawlers do not run the React app.
for (const issue of await publicRows('rpc/brief_issue_share_index')) {
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(String(issue.id)) || !issue.subject || !issue.sent_at) continue;
  const route = `brief/issues/${issue.id}`;
  const date = new Date(issue.sent_at).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'long', day: 'numeric', year: 'numeric' });
  const description = issue.subject === "Merry Christmas, Calloway County" ? "A personal Christmas letter from David Moore, remembering family and celebrating our neighbors." : `Read the ${date} Calloway Brief: local decisions, road updates and news, with links to original sources.`;
  issuePreviews.set(route, issue);
  routes.push([route, issue.subject, description, storyImage(issue.image_url)]);
}

// Published URLs that previously needed a 404 client redirect. Only public-view IDs are
// requested; the HTML shells do not expose reports, responses, addresses or user content.
await Promise.all([
  ['tickets_public?select=id&order=created_at.desc&limit=500', 'roads/tickets', /^CT-\d{4}-\d{4,}$/, 'Road request', 'Open this public road request in the Hub tracker.'],
  ['ideas_public?select=id&order=id.desc&limit=500', 'feedback/ideas', /^[1-9]\d*$/, 'Feedback idea', 'Open this public idea in the Hub feedback board.'],
  ['commitments_public?select=id&order=id.desc&limit=500', 'leaders/commitments', /^[1-9]\d*$/, 'Public commitment', 'Open this entry in the Hub promise scoreboard.'],
].map(async ([query, prefix, idPattern, title, desc]) => {
  try {
    for (const { id } of await publicRows(query)) {
      if (idPattern.test(String(id))) routes.push([`${prefix}/${id}`, `${title} ${id}`, desc]);
    }
  } catch (e) { console.warn(`Optional public route shells (${prefix}): ${e.message}`); }
}));
for (const m of members) if (!m.incoming) routes.push([`decisions/members/${m.id}`, `${m.full_name}, ${m.title}`, 'This older scorecard link opens the current leader profile.']);
const cutoff = new Date(); cutoff.setMonth(cutoff.getMonth() - 3);
const stories = [...published.values()].filter((s) => s.published_at >= cutoff.toISOString().slice(0, 10)).sort((a, b) => a.priority - b.priority || b.published_at.localeCompare(a.published_at));
const details = new Map([
  ['city', { items: ['City of Murray finances, Council, planning and official records are separate from Calloway County government.'],
    links: [[routePath(base, 'city/money'), 'City money'], [routePath(base, 'city/decisions'), 'City decisions'], [routePath(base, 'city/records'), 'City sources']] }],
  ['', { items: ["An independent, nonpartisan hub built from the county's own records: budgets, audits and Fiscal Court minutes."],
    links: [[routePath(base, 'decisions/calendar'), 'Calendar of public meetings and events'], [routePath(base, 'records/about'), 'About and methodology']] }],
  ['records', { items: ['State audits, primary source documents, the corrections log, and downloadable datasets.'],
    links: [[routePath(base, 'records/audits'), 'State audits'], [routePath(base, 'records/sources'), 'Public sources'], [routePath(base, 'records/data'), 'Data downloads']] }],
  ['money', { items: ['Explore General Fund revenue, spending, budget versus actuals, grant funding, and debt.'],
    links: [[routePath(base, 'money/sources'), 'Where the money comes from'], [routePath(base, 'money/where-it-goes'), 'Where the money goes'], [routePath(base, 'money/lines'), 'FY2026–27 budget line items']] }],
  ['roads', { items: ['This independent tracker shows resident-reported road problems. It is not the county’s official intake.'],
    links: [[routePath(base, 'roads/list'), 'All road requests'], [routePath(base, 'roads/report'), 'Report a road problem']] }],
  ['decisions', { items: ['Find meeting summaries, motions, recorded votes and the public-meeting calendar.'],
    links: [[routePath(base, 'decisions/meetings'), 'Minutes and summaries'], [routePath(base, 'decisions/votes'), 'Vote tracker'], [routePath(base, 'decisions/calendar'), 'Public meeting calendar']] }],
  ...meetings.map((m) => [`decisions/meetings/${m.id}`, { items: m.summary, links: [[m.minutes_url, 'Official meeting minutes']] }]),
  ...motions.map((m) => [`decisions/motions/${m.id}`, { items: [m.text], links: [[routePath(base, `decisions/meetings/${m.meeting_id}`), 'Meeting summary'], [m.minutes_url, 'Official meeting minutes']] }]),
]);
routes.unshift(['', SITE_NAME, HOME_DESCRIPTION]);
const setMeta = (doc, attribute, key, value) => doc.replace(new RegExp(`(<meta ${attribute}="${key}" content=")[^"]*(")`), (_, before, after) => before + esc(value) + after);
for (const [route, title, desc, image] of routes) {
  if (seen.has(route)) continue;
  seen.add(route);
  const t = route ? `${title} · ${SITE_NAME}` : SITE_NAME;
  let out = html.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(t)}</title>`);
  for (const [attribute, key, value] of [
    ['name', 'description', desc], ['property', 'og:title', t], ['property', 'og:description', desc],
  ]) out = setMeta(out, attribute, key, value);

  const seg = route.split('/')[0];
  const previewImage = image || (OG_CARDS.has(seg) ? `${ORIGIN}${base}og/${seg}.png` : DEFAULT_IMAGE);
  out = setMeta(out, 'property', 'og:image', previewImage).replace(/__ORIGIN__/g, ORIGIN).replace(/__BASE__/g, base);
  // The merchandise storefront has its own social preview, not the Hub's home card.
  if (route === 'shop') {
    const alt = 'Open Calloway Shop — wear your hometown pride. Official Hub hoodie, Kentucky Lake Sunset tee, embroidered cap and mug.';
    out = out.replace('</head>', () => [
      `<meta property="og:image:alt" content="${esc(alt)}" />`,
      `<meta name="twitter:image" content="${esc(previewImage)}" />`,
      `<meta name="twitter:image:alt" content="${esc(alt)}" />`,
      '</head>',
    ].join('\n'));
  }
  const story = published.get(route);
  const issue = issuePreviews.get(route);
  if (story || issue) {
    out = setMeta(out, 'property', 'og:type', 'article');
    if (image) out = out.replace(/<meta property="og:image:(?:width|height)"[^>]*>\n/g, '');
    if (issue && image) out = out.replace('</head>', `<meta property="og:image:alt" content="AI editorial illustration for this Calloway Brief issue" />\n</head>`);
  }
  const seo = makeSeo({ route, origin: ORIGIN, base, title, description: desc, image, story, stories, details });
  out = out.replace('</head>', () => seo.head + '\n</head>').replace('<div id="root"></div>', () => '<div id="root"></div>' + seo.body);
  const dir = path.join(dist, route);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), withCsp(out));
}
const sitemapUrls = [...seen].filter(indexable).sort().map((route) => ORIGIN + routePath(base, route));
fs.writeFileSync(path.join(dist, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + sitemapUrls.map((url) => `  <url><loc>${esc(url)}</loc></url>`).join('\n') + '\n</urlset>\n');
// Do not block HTML for noindexed routes in robots.txt: bots must be able to see noindex. The one exception is the
// editor screens under admin/, which have nothing for anyone else to read. Search engines and AI tools, including
// AI training crawlers, are welcome on public pages. SEO-index and bulk scrapers that serve no resident are asked to
// stay out entirely; robots.txt is voluntary, so a bot that ignores it can only be stopped in front of the host.
const BLOCKED_SCRAPERS = ['Bytespider', 'AhrefsBot', 'SemrushBot', 'MJ12bot', 'DotBot', 'DataForSeoBot', 'BLEXBot', 'serpstatbot', 'Barkrowler'];
fs.writeFileSync(path.join(dist, 'robots.txt'), [
  '# Calloway Transparency Hub: public records in plain English.',
  '# Search engines and AI assistants, including AI training crawlers, may read every public page.',
  `# A guide for AI tools: ${ORIGIN}${base}llms.txt`,
  '',
  '# Bulk SEO and data scrapers that serve no resident.',
  ...BLOCKED_SCRAPERS.map((ua) => `User-agent: ${ua}`),
  'Disallow: /',
  '',
  'User-agent: *',
  `Disallow: ${base}admin/`,
  'Allow: /',
  '',
  `Sitemap: ${ORIGIN}${base}sitemap.xml`,
  '',
].join('\n'));

// llms.txt (https://llmstxt.org): a short map of the hub for AI assistants, so answers cite the right record.
const titleOf = new Map(routes.map(([route, title, desc]) => [route, [title, desc]]));
const link = (route) => { const [title, desc] = titleOf.get(route) ?? [route, '']; return `- [${title}](${ORIGIN}${routePath(base, route)})${desc ? `: ${desc}` : ''}`; };
const llmSections = [
  ['Calloway County government', ['money', 'money/where-it-goes', 'money/budget-vs-actual', 'money/lines', 'decisions', 'decisions/meetings', 'decisions/votes', 'decisions/ordinances', 'decisions/calendar', 'leaders', 'leaders/elections', 'records/audits']],
  ['City of Murray', ['city', 'city/money', 'city/money/budget-vs-actual', 'city/money/debt', 'city/decisions', 'city/people', 'city/planning', 'city/records']],
  ['Roads and local news', ['roads', 'roads/list', 'roads/districts', 'brief']],
  ['How the hub works', ['records/about', 'records/sources', 'records/corrections', 'leaders/methodology', 'records/glossary']],
  ['Data', ['records/data']],
];
fs.writeFileSync(path.join(dist, 'llms.txt'), [
  `# ${SITE_NAME}`,
  '',
  `> ${HOME_DESCRIPTION}`,
  '',
  'The hub is independent and is not affiliated with Calloway County government, the City of Murray, or any candidate or campaign. It reports what public records say, in plain English, and applies the same rules to every official; it does not endorse anyone. Every figure links to its source document (minutes, budgets, state audits, election results). When citing the hub, please link the specific page and, where possible, the original record it cites.',
  '',
  `Coverage: Fiscal Court minutes from November 2021 (${meetings.length} meetings and ${motions.length} motions), county budgets FY2018 to FY2027, ${audits.length} state audits, county elections, resident road requests, and the City of Murray. Corrections are logged publicly. Road requests are resident reports, not official county records.`,
  '',
  ...llmSections.flatMap(([heading, list]) => [`## ${heading}`, '', ...list.filter((r) => titleOf.has(r)).map(link), '']),
  '## Optional',
  '',
  `- [Every page](${ORIGIN}${base}sitemap.xml): sitemap of meetings, motions, budget lines, audits and profiles`,
  `- [Meetings as JSON](${ORIGIN}${base}data/meetings.json), [motions as JSON](${ORIGIN}${base}data/motions.json), [state audits as JSON](${ORIGIN}${base}data/audits.json), [elections as JSON](${ORIGIN}${base}data/elections.json)`,
  '',
].join('\n'));
// 404 fallback: remember the requested path, load the app from the base, and restore it (see index.html).
const notFound = html.replace(/__ORIGIN__/g, ORIGIN).replace(/__BASE__/g, base).replace('<script>', `<script>try{sessionStorage.setItem('hub:redirect',location.pathname+location.search+location.hash);}catch(e){}location.replace('${base}');</script><script>`);
fs.writeFileSync(path.join(dist, '404.html'), withCsp(notFound.replace('</head>', '<meta name="robots" content="noindex" />\n</head>')));
fs.writeFileSync(path.join(dist, '.nojekyll'), '');
// copy data for downloads
fs.cpSync('data', path.join(dist, 'data'), { recursive: true });
console.log(`prerendered ${seen.size} routes, base ${base}`);
