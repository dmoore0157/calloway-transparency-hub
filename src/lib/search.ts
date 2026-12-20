import MiniSearch from 'minisearch';
import { motions, meetings, fy2027, enactments, grants, glossary, memberById, audits, people, elections, offices, recordChecks } from './data';
import { dateShort } from './format';
import { backendReady, supabase } from './supabase';

export type SearchDoc = { id: string; type: 'Motion' | 'Meeting' | 'Budget line' | 'Ordinance' | 'Grant' | 'Glossary' | 'Audit finding' | 'Audit' | 'Official' | 'Election' | 'Page'; title: string; body: string; href: string; meta?: string };

const PAGES: SearchDoc[] = [
  { id: 'p-today', type: 'Page', title: 'Today in Calloway', body: 'weather local news calendar week brief', href: '/', meta: 'Community' },
  { id: 'p-county', type: 'Page', title: 'Calloway County government', body: 'fiscal court county money meetings leaders roads records', href: '/county', meta: 'County' },
  { id: 'p-city', type: 'Page', title: 'City of Murray government', body: 'city council city hall boards services street department', href: '/city', meta: 'Murray' },
  { id: 'p-city-money', type: 'Page', title: 'Murray city money and budget', body: 'city general fund audit tax spending revenue budget', href: '/city/money', meta: 'Murray' },
  { id: 'p-city-decisions', type: 'Page', title: 'Murray City Council meetings and decisions', body: 'city agenda minutes ordinances votes planning', href: '/city/decisions', meta: 'Murray' },
  { id: 'p-city-people', type: 'Page', title: 'Murray mayor and council', body: 'city elected officials people leaders', href: '/city/people', meta: 'Murray' },
  { id: 'p-city-planning', type: 'Page', title: 'Murray planning and boards', body: 'city zoning parks hospital electric housing', href: '/city/planning', meta: 'Murray' },
  { id: 'p-city-records', type: 'Page', title: 'Murray official source records', body: 'city budget audit council agenda minutes zoning documents', href: '/city/records', meta: 'Murray' },
  { id: 'p-money', type: 'Page', title: 'County Budget overview', body: 'budget spending revenue funds general road jail', href: '/money' },
  { id: 'p-sources', type: 'Page', title: 'Where the money comes from', body: 'revenue property tax intergovernmental fees', href: '/money/sources' },
  { id: 'p-goes', type: 'Page', title: 'Where the money goes', body: 'spending treemap departments categories', href: '/money/where-it-goes' },
  { id: 'p-bva', type: 'Page', title: 'Budget vs. actual', body: 'planned spent variance', href: '/money/budget-vs-actual' },
  { id: 'p-lines', type: 'Page', title: 'Budget line items', body: 'account codes FY2026-27 adopted budget explorer', href: '/money/lines' },
  { id: 'p-grants', type: 'Page', title: 'Grants and outside funding', body: 'state federal bridge grants', href: '/money/grants' },
  { id: 'p-debt', type: 'Page', title: 'Debt and obligations', body: 'loans bonds owed', href: '/money/debt' },
  { id: 'p-votes', type: 'Page', title: 'Vote tracker', body: 'motions seconds roll call', href: '/decisions/votes' },
  { id: 'p-members', type: 'Page', title: 'Fiscal Court members and scorecards', body: 'judge executive magistrates district', href: '/decisions/members' },
  { id: 'p-leaders', type: 'Page', title: 'Leaders: profiles of every elected official', body: 'judge executive magistrate sheriff clerk jailer attorney coroner PVA profile', href: '/leaders' },
  { id: 'p-ask', type: 'Page', title: 'Ask the records (AI assistant)', body: 'ask question assistant AI chat report answer sources', href: '/ask' },
  { id: 'p-elections', type: 'Page', title: 'Elections and candidates', body: 'election results candidates 2026 primary general vote totals campaign', href: '/leaders/elections' },
  { id: 'p-roads', type: 'Page', title: 'Report a road problem', body: 'pothole washout drainage ticket', href: '/roads/report' },
  { id: 'p-tickets', type: 'Page', title: 'Road tickets map', body: 'open road requests map', href: '/roads' },
  { id: 'p-ideas', type: 'Page', title: 'Suggest an improvement to the hub', body: 'feedback ideas requests', href: '/feedback' },
  { id: 'p-acc', type: 'Page', title: 'Commitments tracker', body: 'promises kept broken accountability', href: '/leaders/promises' },
  { id: 'p-records', type: 'Page', title: 'Reports, audits and sources', body: 'DLG audit documents', href: '/records' },
  { id: 'p-audits', type: 'Page', title: 'State audits of the Fiscal Court', body: 'auditor findings material weakness purchase orders bidding repeat', href: '/records/audits' },
];

let index: MiniSearch<SearchDoc> | null = null;
let cityLoad: Promise<void> | null = null;
export function loadPublishedCitySearch(): Promise<void> {
  if (cityLoad) return cityLoad;
  cityLoad = (async () => {
    if (!backendReady) return;
    const { data, error } = await supabase().from('city_snapshot_public').select('payload').maybeSingle();
    if (error || !data?.payload) return;
    const city = data.payload as { facts?: { id: string; label: string; value: number; period: string }[]; meetings?: { id: string; body: string; date: string }[]; sources?: { id: string; label: string; url: string }[]; boards?: { id: string; name: string; focus: string }[] };
    const docs: SearchDoc[] = [];
    for (const f of city.facts ?? []) docs.push({ id: `city-f-${f.id}`, type: 'Budget line', title: `Murray: ${f.label}`, body: `${f.period} ${f.value} city general fund`, href: '/city/money', meta: 'Murray · audited' });
    for (const m of city.meetings ?? []) docs.push({ id: `city-m-${m.id}`, type: 'Meeting', title: `Murray ${m.body} meeting`, body: `${m.date} city calendar`, href: '/city/decisions', meta: m.date });
    for (const b of city.boards ?? []) docs.push({ id: `city-b-${b.id}`, type: 'Page', title: `Murray: ${b.name}`, body: b.focus, href: '/city/planning', meta: 'Murray board' });
    for (const s of city.sources ?? []) docs.push({ id: `city-s-${s.id}`, type: 'Page', title: `Murray source: ${s.label}`, body: s.url, href: '/city/records', meta: 'Official source' });
    if (docs.length) getIndex().addAll(docs);
  })().catch(() => { /* Search remains usable if the public snapshot is unavailable. */ });
  return cityLoad;
}
export function getIndex() {
  if (index) return index;
  const docs: SearchDoc[] = [...PAGES];
  for (const m of motions) docs.push({ id: 'm-' + m.id, type: 'Motion', title: m.text.replace(/^to /, 'To '), body: `${m.category.join(' ')} ${m.mover ? memberById[m.mover]?.full_name : ''} ${m.seconder ? memberById[m.seconder]?.full_name : ''} ${m.result_label} ${m.note ?? ''}`, href: `/decisions/motions/${m.id}`, meta: dateShort(m.date) });
  for (const mt of meetings) docs.push({ id: 'mt-' + mt.id, type: 'Meeting', title: `Fiscal Court meeting, ${mt.date_label}`, body: mt.summary.join(' '), href: `/decisions/meetings/${mt.id}`, meta: mt.kind });
  for (const l of fy2027.lines) docs.push({ id: 'l-' + l.account + l.fund, type: 'Budget line', title: l.name, body: `${l.fund} ${l.account} ${l.kind}`, href: `/money/lines/${encodeURIComponent(l.account)}`, meta: l.fund });
  for (const e of enactments) docs.push({ id: 'e-' + e.id, type: 'Ordinance', title: `${e.id} ${e.title}`, body: `${e.category} ${e.status ?? ''}`, href: `/decisions/ordinances#${e.id}`, meta: e.category });
  grants.forEach((g, i) => docs.push({ id: 'g-' + i, type: 'Grant', title: g.purpose, body: `${g.prog} ${g.cat} ${g.amt} ${g.stage}`, href: '/money/grants', meta: g.amt }));
  for (const m of people) docs.push({ id: 'o-' + m.id, type: 'Official', title: `${m.full_name}, ${m.title}`, body: `${m.party ?? ''} ${m.status_note ?? ''} fiscal court`, href: `/leaders/${m.id}`, meta: m.incoming ? 'takes office Jan 2027' : m.active === false ? 'former' : 'current' });
  for (const o of offices) if (!o.current.member_id) docs.push({ id: 'o-' + o.id, type: 'Official', title: `${o.current.name}, ${o.office}`, body: `${o.what} ${o.incoming?.name ?? ''}`, href: `/leaders/office/${o.id}`, meta: o.current.party ?? '' });
  for (const e of elections) { docs.push({ id: 'el-' + e.id, type: 'Election', title: `Calloway County ${e.label}`, body: e.races.flatMap((r) => r.candidates.map((c) => c.name)).join(' '), href: `/leaders/elections/${e.id}`, meta: dateShort(e.date) }); for (const r of e.races) for (const c of r.candidates) docs.push({ id: `cand-${e.id}-${c.name}`, type: 'Election', title: `${c.name} (${c.party}), ${r.office}${r.district ? ` District ${r.district}` : ''}`, body: `${e.label} ${c.result} ${c.note ?? ''}`, href: `/leaders/elections/${e.id}`, meta: c.result === 'won' ? 'won' : c.result }); }
  for (const c of recordChecks) docs.push({ id: 'rc-' + c.id, type: 'Official', title: `${memberById[c.member_id]?.full_name}: ${c.topic} (record check)`, body: `${c.statement.quote} ${c.label}`, href: `/leaders/${c.member_id}#${c.id}`, meta: c.label });
  for (const a of audits) { docs.push({ id: 'a-' + a.fy, type: 'Audit', title: `FY${a.fy} state audit of the Fiscal Court`, body: `${a.auditor} ${a.judge_executive} ${a.findings.map((f) => f.title).join(' ')}`, href: `/records/audits/${a.fy}`, meta: `${a.findings.length} findings` }); for (const f of a.findings) docs.push({ id: 'af-' + f.id, type: 'Audit finding', title: `${f.id} ${f.title}`, body: `${f.area} ${f.summary} ${f.kind.join(' ')}`, href: `/records/audits/${a.fy}#${f.id}`, meta: `FY${a.fy}` }); }
  for (const [k, t] of Object.entries(glossary)) docs.push({ id: 'gl-' + k, type: 'Glossary', title: k, body: t.what, href: `/records/glossary#${encodeURIComponent(k)}` });
  index = new MiniSearch<SearchDoc>({ fields: ['title', 'body'], storeFields: ['type', 'title', 'href', 'meta'], searchOptions: { prefix: true, fuzzy: 0.2, boost: { title: 2 } } });
  index.addAll(docs);
  return index;
}
