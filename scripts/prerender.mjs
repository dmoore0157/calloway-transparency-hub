// After `vite build`: write a real index.html for every known route (so deep links and link previews work on
// GitHub Pages, which only serves files), plus a 404.html that boots the app and restores the requested path.
import fs from 'node:fs';
import path from 'node:path';
const dist = 'dist';
const html = fs.readFileSync(path.join(dist, 'app.html'), 'utf8');
fs.rmSync(path.join(dist, 'app.html'));
const base = (html.match(/<script type="module" crossorigin src="([^"]+)\/assets\//) || [, ''])[1] + '/';
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const audits = read('data/audits.json').audits, elections = read('data/elections.json').elections, offices = read('data/officials.json').offices, meetings = read('data/meetings.json').meetings, motions = read('data/motions.json').motions, members = read('data/members.json').members, lines = read('data/budget/fy2027.json').lines;
const routes = [
  ['brief', 'Local News', 'Recent civic reporting from local newsrooms, with original sources and a searchable older archive.'],
  ['brief/newsletter', 'Get the Calloway Brief', 'Sign up for a sourced weekly email about Calloway County.'],
  ['money', 'County Budget', 'Where Calloway County money comes from and where it goes, FY2018 to FY2027.'],
  ['money/sources', 'Where the money comes from', 'Calloway County General Fund revenue by source.'],
  ['money/where-it-goes', 'Where the money goes', 'Calloway County spending by category, with a follow-your-dollar calculator.'],
  ['money/budget-vs-actual', 'Budget vs. actual', 'What Calloway County planned to spend versus what it spent.'],
  ['money/lines', 'Budget line items', 'Every account in the Calloway County FY2026-27 budget.'],
  ['money/grants', 'Grants and outside funding', 'Outside money Calloway County pursued and won.'],
  ['money/debt', 'Debt and obligations', 'What Calloway County owes.'],
  ['decisions', 'Fiscal Court decisions', 'Meetings, motions, votes and member scorecards.'],
  ['decisions/meetings', 'Fiscal Court meetings', 'Every meeting since January 2024, summarized and linked to the minutes.'],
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
  ['ask', 'Ask the records', 'Ask questions about Calloway County budgets, audits, votes, officials and elections. Every answer is cited and checked against the public record.'],
  ['feedback', 'Feedback', 'Suggest improvements and vote on ideas.'], ['admin', 'Admin', 'Editor sign-in.'],
  ['admin/brief', 'Brief editor', 'Editor sign-in for the Calloway Brief.'],
  ...meetings.map((m) => [`decisions/meetings/${m.id}`, `Fiscal Court meeting, ${m.date_label}`, m.summary[0]]),
  ...motions.map((m) => [`decisions/motions/${m.id}`, `Motion ${m.date}: ${m.text.slice(0, 80)}`, `${m.result_label}. Moved by ${m.mover ?? 'unknown'}${m.seconder ? `, seconded by ${m.seconder}` : ''}.`]),
  ...members.map((m) => [`leaders/${m.id}`, `${m.full_name}, ${m.title}`, `Voting record, promises, audits and election results for ${m.full_name}.`]),
  ...lines.map((l) => [`money/lines/${encodeURIComponent(l.account)}`, `${l.name} (${l.fund})`, `Budget line ${l.account}: $${l.amount.toLocaleString()} in FY2026-27.`]),
];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

// Content Security Policy, added to every page as a <meta> tag (GitHub Pages cannot send headers). Scripts may only
// come from the site itself plus the exact inline snippets in app.html, hashed here; styles allow inline because
// React sets them as attributes; the map needs blob: workers and its tile host; the API host is the only remote
// connection. Keep this in step with new third-party hosts.
import { createHash } from 'node:crypto';
const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || (fs.readFileSync('.env.production', 'utf8').match(/^VITE_SUPABASE_URL=(\S+)/m) || [])[1] || '').replace(/\/$/, '');
const TILES = 'https://tiles.openfreemap.org';
const TURNSTILE = 'https://challenges.cloudflare.com';
const PHOTON = 'https://photon.komoot.io'; // places and addresses for the road finder, asked from the browser (src/lib/places.ts)
function withCsp(doc) {
  const hashes = [...doc.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
  const policy = [
    `default-src 'self'`,
    `script-src 'self' ${hashes.join(' ')} ${TURNSTILE}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob: ${SUPABASE_URL} ${TILES}`,
    `font-src 'self' data:`,
    `connect-src 'self' ${SUPABASE_URL} ${TILES} ${PHOTON}`,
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
// share cards (public/og/*.png, made by scripts/make-brand.cjs); og:image must be an absolute URL for social sites
const OG_CARDS = new Set(['money', 'decisions', 'roads', 'leaders', 'records', 'ask']);
const ORIGIN = process.env.SITE_ORIGIN ?? 'https://opencalloway.org';
// Give shared stories their own preview title and illustration. The build refreshes every three hours;
// the React route also works immediately for a newly published story before its preview is rebuilt.
try {
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || (fs.readFileSync('.env.production', 'utf8').match(/^VITE_SUPABASE_ANON_KEY=(\S+)/m) || [])[1];
  if (SUPABASE_URL && anonKey) {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/brief_stories?select=id,title,summary,image_url&status=eq.published&limit=150`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, 'Accept-Profile': 'hub' },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error(`Story preview fetch returned ${response.status}`);
    for (const story of await response.json()) {
      if (!/^[a-z0-9][a-z0-9-]{0,89}$/i.test(story.id)) continue;
      const image = story.image_url?.startsWith('https://') ? story.image_url : story.image_url ? `${ORIGIN}${base}brief/${story.image_url}` : null;
      routes.push([`brief/story/${story.id}`, story.title, String(story.summary).slice(0, 180), image]);
    }
  }
} catch (e) { console.warn(`Story share previews unavailable this build: ${e.message}`); }
for (const [route, title, desc, image] of routes) {
  if (seen.has(route)) continue; seen.add(route);
  const t = `${title} · Calloway County Transparency Hub`;
  let out = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(t)}</title>`).replace(/(<meta name="description" content=")[^"]*(")/, `$1${esc(desc)}$2`).replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${esc(t)}$2`).replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${esc(desc)}$2`);
  const seg = route.split('/')[0]; const card = OG_CARDS.has(seg) ? seg : 'home';
  out = out.replace('og/home.png', `og/${card}.png`).replace(/__ORIGIN__/g, ORIGIN).replace(/__BASE__/g, base);
  if (route.startsWith('brief/story/')) {
    out = out.replace('content="website"', 'content="article"');
    out = out.replace(/(<meta property="og:image" content=")[^"]*(")/, (_, before, after) => `${before}${esc(image || `${ORIGIN}${base}og/home.png`)}${after}`);
    out = out.replace(/<meta property="og:image:(?:width|height)"[^>]*>\n/g, '');
    out = out.replace('<meta property="og:type"', `<meta property="og:url" content="${esc(`${ORIGIN}${base}${route}`)}" />\n<meta property="og:type"`);
  }
  const dir = path.join(dist, route); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'index.html'), withCsp(out));
}
fs.writeFileSync(path.join(dist, 'index.html'), withCsp(html.replace(/__ORIGIN__/g, ORIGIN).replace(/__BASE__/g, base)));
// 404 fallback: remember the requested path, load the app from the base, and restore it (see index.html).
const notFound = html.replace(/__ORIGIN__/g, ORIGIN).replace(/__BASE__/g, base).replace('<script>', `<script>try{sessionStorage.setItem('hub:redirect',location.pathname+location.search+location.hash);}catch(e){}location.replace('${base}');</script><script>`);
fs.writeFileSync(path.join(dist, '404.html'), withCsp(notFound));
fs.writeFileSync(path.join(dist, '.nojekyll'), '');
// copy data for downloads
fs.cpSync('data', path.join(dist, 'data'), { recursive: true });
console.log(`prerendered ${seen.size} routes, base ${base}`);
