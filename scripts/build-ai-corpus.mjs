// Builds the retrieval corpus the "Ask the records" assistant searches (dist/data/ai-corpus.json).
// Every record carries the hub page it comes from and, where one exists, the original public document.
// The assistant may only state what these records (or its exact-count tools over them) contain.
import fs from 'node:fs';
import path from 'node:path';

const out = process.argv[2] || 'dist/data/ai-corpus.json';
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const members = read('data/members.json').members;
const meetings = read('data/meetings.json').meetings;
const motions = read('data/motions.json').motions;
const overview = read('data/budget/overview.json');
const fy2027 = read('data/budget/fy2027.json');
const yearend = read('data/budget/yearend_fy2025.json');
const grants = read('data/grants.json').grants;
const debt = read('data/debt.json');
const enactments = read('data/enactments.json');
const glossary = read('data/glossary.json').terms;
const law = read('data/law.json');
// Kentucky Revised Statutes on county government (written weekly by scripts/fetch-krs.mjs); optional so a fresh clone still builds.
const kar = fs.existsSync('data/kar.json') ? read('data/kar.json') : { fetched: null, chapters: [], regulations: [] };
const krs = fs.existsSync('data/krs.json') ? read('data/krs.json') : { fetched: null, chapters: [], sections: [] };
const audits = read('data/audits.json');
const elections = read('data/elections.json').elections;
const officials = read('data/officials.json');
const checks = read('data/record_checks.json');
const issues = read('data/issues.json').issues;
// City of Murray: the same reviewed snapshot the /city pages fall back to (the live pages read it from Supabase).
const city = read('data/city/murray.json');
const cityCouncil = read('data/city/council_2027.json');
const cityMoney = read('data/city/money.json');
const cityLaw = read('data/city/law.json');
const cityMin = read('data/city/minutes.json');
// Who-handles-what guides (which government is responsible for a local problem and where to report it), and the
// hub's road list, which carries the maintainer the state records for each road.
const serviceGuides = read('data/service_guides.json');
const roadList = read('data/roads.json');

const byId = Object.fromEntries(members.map((m) => [m.id, m]));
const name = (id) => (id ? byId[id]?.full_name ?? id : 'not named');
const usd = (n) => (n == null ? '' : '$' + Math.round(n).toLocaleString('en-US'));
const usd2 = (n) => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rosterOn = (date) => members.filter((m) => !m.incoming && (!m.term_start || m.term_start <= date) && (!m.term_end || m.term_end >= date));
/** Member-elect, or took office but sits in no meeting the hub has minutes for yet (same rule as src/lib/data.ts). */
const noRecordYet = (m) => !!m.incoming || (!!m.term_start && !meetings.some((mt) => mt.date >= m.term_start));
const voteWord = { aye: 'aye', nay: 'nay', abstain: 'abstained', absent: 'absent', not_recorded: 'vote not recorded' };
const records = [];
const add = (r) => records.push({ tags: [], members: [], ...r });

// Motions
for (const m of motions) {
  const votes = Object.entries(m.votes).map(([id, v]) => `${name(id)}: ${voteWord[v] ?? v}`).join('; ');
  add({
    id: `motion:${m.id}`, type: 'motion', date: m.date,
    title: `Motion ${m.date}: ${m.text}`,
    text: `Fiscal Court motion at the meeting of ${m.date}: "${m.text}". Moved by ${name(m.mover)}${m.seconder ? `, seconded by ${name(m.seconder)}` : ', no second recorded'}. Result: ${m.result_label} (${m.outcome}). Votes: ${votes}.${m.note ? ` Note: ${m.note}.` : ''}${m.dollar_amount ? ` Dollar amount named: ${usd(m.dollar_amount)}.` : ''} Topics: ${m.category.join(', ')}.${m.is_routine ? ' Routine item.' : ''}${m.fragment ? ' The motion text in the minutes is incomplete.' : ''}${m.extraction === 'hub-2026-11' ? ' Transcribed by the hub in November 2026 and not yet independently reviewed.' : ''}`,
    url: `/decisions/motions/${m.id}`, source_url: m.minutes_url, source_label: `Fiscal Court minutes, ${m.date}`,
    members: [m.mover, m.seconder].filter(Boolean), tags: m.category,
  });
}

// Meetings
for (const mt of meetings) {
  const present = rosterOn(mt.date).filter((x) => !mt.absent.includes(x.id)).map((x) => x.full_name);
  add({
    id: `meeting:${mt.id}`, type: 'meeting', date: mt.date,
    title: `Fiscal Court ${mt.kind} meeting, ${mt.date_label}`,
    text: `Fiscal Court ${mt.kind} meeting on ${mt.date_label}. Present: ${present.join(', ') || 'not recorded'}. Absent: ${mt.absent.map(name).join(', ') || 'none'}. Summary: ${mt.summary.join(' ')} ${mt.vote_notes?.length ? 'Vote notes: ' + mt.vote_notes.join(' ') : ''} Motions at this meeting: ${motions.filter((x) => x.meeting_id === mt.id).length}.`,
    url: `/decisions/meetings/${mt.id}`, source_url: mt.minutes_url, source_label: `Fiscal Court minutes, ${mt.date_label}`,
  });
}

// Member fact sheets and issue records
function rx(issue) { return issue.pattern ? new RegExp(issue.pattern, 'i') : null; }
const matchesIssue = (iss, m) => (iss.category && m.category.includes(iss.category)) || (rx(iss) && (rx(iss).test(m.text) || rx(iss).test(m.note ?? '')));
for (const mem of members) {
  const office = officials.offices.find((o) => o.current.member_id === mem.id || o.incoming?.member_id === mem.id);
  const held = motions.filter((m) => rosterOn(m.date).some((r) => r.id === mem.id));
  const sub = held.filter((m) => !m.is_routine);
  const attended = meetings.filter((mt) => rosterOn(mt.date).some((r) => r.id === mem.id));
  const missed = attended.filter((mt) => mt.absent.includes(mem.id));
  const nays = held.filter((m) => m.votes[mem.id] === 'nay'); const abst = held.filter((m) => m.votes[mem.id] === 'abstain');
  const ran = elections.flatMap((e) => e.races.flatMap((r) => r.candidates.filter((c) => c.member_id === mem.id).map((c) => `${e.label}: ${r.office}${r.district ? ` District ${r.district}` : ''}, ${c.party}, ${c.result}${c.votes != null ? `, ${c.votes.toLocaleString('en-US')} votes` : ''}${c.pct != null ? ` (${c.pct}%)` : ''}`)));
  add({
    id: `member:${mem.id}`, type: 'member', date: null,
    title: `${mem.full_name}, ${mem.title}`,
    text: noRecordYet(mem)
      ? `${mem.full_name} is ${mem.title}${mem.party ? ` (${mem.party})` : ''}. ${mem.status_note ?? ''} Has no Fiscal Court voting record in the hub yet because ${mem.incoming ? `the term starts ${mem.term_start}` : `the term began ${mem.term_start} and no minutes from that term are posted yet`}. Elections: ${ran.join('; ') || 'none on file'}.`
      : `${mem.full_name}, ${mem.title}${mem.party ? `, ${mem.party}` : ''}${mem.active === false ? ' (former member)' : ''}. ${mem.status_note ?? ''} In the minutes the hub tracks (November 17, 2021 to September 16, 2026): attended ${attended.length - missed.length} of ${attended.length} meetings held during the term${missed.length ? `, missed ${missed.map((x) => x.date).join(', ')}` : ''}; made ${sub.filter((m) => m.mover === mem.id).length} substantive motions and seconded ${sub.filter((m) => m.seconder === mem.id).length}; recorded nay votes: ${nays.length}${nays.length ? ` (${nays.map((m) => `${m.date} "${m.text}"`).join('; ')})` : ''}; abstentions: ${abst.length}${abst.length ? ` (${abst.map((m) => `${m.date} "${m.text}"`).join('; ')})` : ''}. Elections: ${ran.join('; ') || 'none on file'}.${office?.current?.phone && office.current.member_id === mem.id ? ` Office phone: ${office.current.phone}.` : ''} Minutes before November 2021 are not posted by the county, so earlier service cannot be checked.`,
    url: `/leaders/${mem.id}`, source_url: null, source_label: 'Hub profile compiled from Fiscal Court minutes and election results', members: [mem.id],
  });
  if (noRecordYet(mem)) continue;
  for (const iss of issues) {
    const ms = held.filter((m) => matchesIssue(iss, m));
    const c = (f) => ms.filter(f).length;
    add({
      id: `issue:${mem.id}:${iss.id}`, type: 'issue_record', date: null,
      title: `${mem.full_name}'s record on ${iss.label.toLowerCase()}`,
      text: `${mem.full_name}'s record on "${iss.label}" in the Fiscal Court minutes (November 2021 to September 2026, during the member's term): ${ms.length} motions on this issue; moved ${c((m) => m.mover === mem.id)}, seconded ${c((m) => m.seconder === mem.id)}, voted aye ${c((m) => m.votes[mem.id] === 'aye')}, nay ${c((m) => m.votes[mem.id] === 'nay')}, abstained ${c((m) => m.votes[mem.id] === 'abstain')}, absent ${c((m) => m.votes[mem.id] === 'absent')}. Why it matters: ${iss.why} Motions moved or seconded: ${ms.filter((m) => m.mover === mem.id || m.seconder === mem.id).slice(0, 15).map((m) => `${m.id} "${m.text}"`).join('; ') || 'none'}.`,
      url: `/leaders/${mem.id}`, source_url: null, source_label: 'Hub issue record compiled from Fiscal Court minutes', members: [mem.id], tags: [iss.label],
    });
  }
}

// Record checks
for (const c of checks.checks) {
  add({
    id: `check:${c.id}`, type: 'record_check', date: c.statement.said_on,
    title: `${name(c.member_id)}: ${c.topic} (statement checked against the minutes)`,
    text: `${name(c.member_id)} said on ${c.statement.said_on} (${c.statement.source_label}): "${c.statement.quote}" The hub's finding: ${c.label} (label: ${checks.labels[c.record]}). What the minutes show: ${c.what_minutes_show.join(' ')} Related motions: ${c.motion_ids.join(', ') || 'none'}. ${checks.period}`,
    url: `/leaders/${c.member_id}#${c.id}`, source_url: c.statement.source_url, source_label: c.statement.source_label, members: [c.member_id],
  });
}

// Record check scores (same rule as src/lib/analytics.ts recordScore)
for (const mem of members.filter((x) => !noRecordYet(x))) {
  const cs = checks.checks.filter((c) => c.member_id === mem.id); const n = (r) => cs.filter((c) => c.record === r).length;
  const scored = cs.length - n('context'); const points = n('acted') + n('supported') + n('partial') / 2;
  const pct = scored >= 3 ? `${Math.round((points / scored) * 100)}%` : null;
  add({
    id: `record-score:${mem.id}`, type: 'record_score', date: checks.compiled,
    title: `${mem.full_name}: record check score`,
    text: cs.length === 0
      ? `No checkable public statement by ${mem.full_name} was found, so there is no record check score. ${checks.sources_searched ?? ''}`
      : `${mem.full_name}'s record check score is ${pct ?? 'not shown (fewer than 3 scored checks)'}: ${points} of ${scored} points from ${cs.length} statements checked against the Fiscal Court minutes (acted ${n('acted')}, partial ${n('partial')}, no recorded action ${n('none')}, claims supported ${n('supported')}, contradicted ${n('contradicted')}, context ${n('context')}). Rule: acted or supported = 1, partial = 1/2, no recorded action or contradicted = 0; context not scored; a percentage needs at least 3 scored checks. It measures how far the minutes back up what the official said, not their whole service.`,
    url: `/leaders/${mem.id}#record`, source_url: null, source_label: 'Hub record checks', members: [mem.id],
  });
}

// Audits
for (const a of audits.audits) {
  add({
    id: `audit:${a.fy}`, type: 'audit', date: a.report_date,
    title: `State audit of the Fiscal Court, fiscal year ${a.fy}`,
    text: `Kentucky Auditor of Public Accounts audit of the Calloway County Fiscal Court for the year ended ${a.year_end}. Report dated ${a.report_date}${a.released ? `, released ${a.released}` : ''}; auditor ${a.auditor}; Judge/Executive ${a.judge_executive}${a.treasurer ? `; Treasurer ${a.treasurer}` : ''}. Opinion on the regulatory (cash) basis: ${a.opinions.regulatory}; opinion on GAAP: ${a.opinions.gaap}${a.opinions.federal_compliance ? `; federal compliance opinion: ${a.opinions.federal_compliance}` : ''}. Material weakness reported: ${a.material_weakness ? 'yes' : 'no'}; material noncompliance: ${a.noncompliance ? 'yes' : 'no'}. All-funds receipts ${usd(a.totals.receipts)}, disbursements ${usd(a.totals.disbursements)}, loan proceeds ${usd(a.totals.financing)}, change in fund balances ${usd(a.totals.net_change)}, fund balances June 30 ${usd(a.totals.balance_end)}, long-term debt June 30 ${usd(a.debt_end)}. Findings (${a.findings.length}): ${a.findings.map((f) => `${f.id} ${f.title}${f.repeat_of ? ` (repeat of ${f.repeat_of})` : ''}`).join('; ') || 'none'}.`,
    url: `/records/audits/${a.fy}`, source_url: a.report_url, source_label: `Report of the Audit of the Calloway County Fiscal Court, FY${a.fy}`,
  });
  for (const f of a.findings) {
    add({
      id: `finding:${f.id}`, type: 'audit_finding', date: a.report_date,
      title: `Audit finding ${f.id}: ${f.title}`,
      text: `State audit finding ${f.id} (fiscal year ${a.fy}), area: ${f.area}; classified as ${f.kind.join(' and ')}${f.repeat_of ? `; repeat of ${f.repeat_of}` : ''}. ${f.summary} Details: ${f.details.join(' ')} Dollar figures: ${f.dollars.filter((d) => d.amount != null).map((d) => `${d.label} ${usd(d.amount)}`).join('; ') || 'none'}. Cause per the report: ${f.cause} Recommendation: ${f.recommendation} County response (${f.response_by}): "${f.response}"${f.auditor_reply ? ` Auditor's reply: ${f.auditor_reply}` : ''}${f.questioned_costs != null ? ` Questioned federal costs: ${usd(f.questioned_costs)}.` : ''} What happened next: ${f.next_status ?? 'not stated'}.`,
      url: `/records/audits/${a.fy}#${f.id}`, source_url: a.report_url, source_label: `FY${a.fy} audit report, Schedule of Findings`,
    });
  }
}
for (const c of audits.chains) add({ id: `audit-chain:${c.key}`, type: 'audit', date: null, title: `Repeat audit problem: ${c.label}`, text: `Audit findings that repeated across years on "${c.label}": ${c.ids.join(', ')}. Outcome: ${c.outcome}`, url: '/records/audits', source_url: audits.index_url, source_label: 'Kentucky Auditor of Public Accounts' });
for (const g of audits.gaps) add({ id: `audit-gap:${g.fy}`, type: 'audit', date: null, title: `No audit available for FY${g.fy}`, text: g.note, url: '/records/audits', source_url: audits.index_url, source_label: 'Kentucky Auditor of Public Accounts released-audits list' });

// Budget: multi-year overview, budget vs actual per year, FY2027 funds and lines, FY2025 year-end lines
const yrs = overview.years;
add({ id: 'budget:revenue-history', type: 'budget', date: null, title: 'County revenue by source, FY2018 to FY2025', text: `General Fund revenue by source by fiscal year (${yrs.join(', ')}). Record type by year: ${yrs.map((y, i) => `FY${y} ${overview.source_labels[overview.source_by_year[i]]}`).join('; ')}. ${overview.revenue_sources.map((s) => `${s.name}: ${s.values.map((v, i) => `FY${yrs[i]} ${usd(v)}`).join(', ')}`).join('. ')}. Total revenue: ${overview.revenue_total_by_year.map((v, i) => `FY${yrs[i]} ${usd(v)}`).join(', ')}.`, url: '/money/sources', source_url: null, source_label: 'State audits (FY2018-21) and county filings to the Department for Local Government (FY2022-25)' });
add({ id: 'budget:fund-spending', type: 'budget', date: null, title: 'Spending by fund, FY2018 to FY2025', text: `Actual spending by fund: ${Object.entries(overview.funds).map(([f, v]) => `${f}: ${v.map((x, i) => `FY${yrs[i]} ${usd(x)}`).join(', ')}`).join('. ')}. General Fund spending record type: ${overview.general_fund_spending.map((r) => `${r.y} ${r.src}`).join(', ')}. Population used for per-resident figures: ${overview.population.toLocaleString('en-US')}. Latest General Fund spending FY${overview.stats.latestFY}: ${usd(overview.stats.latestSpend)}, ${overview.stats.latestYoY}% over the prior year, ${usd(overview.stats.latestPerRes)} per resident; 8-year average ${usd(overview.stats.avgSpend)}; growth over the period ${overview.stats.growth}%.`, url: '/money', source_url: null, source_label: 'State audits and county filings' });
for (const [fy, cats] of Object.entries(overview.budget_vs_actual.by_year)) {
  const b = Object.values(cats).reduce((s, v) => s + v.b, 0); const a = Object.values(cats).reduce((s, v) => s + v.a, 0);
  add({ id: `budget:bva:${fy}`, type: 'budget', date: null, title: `General Fund budget vs. actual, ${fy}`, text: `General Fund ${fy}, budgeted versus actually spent (${overview.budget_vs_actual.source_by_year[fy]} record): total budgeted ${usd(b)}, actual ${usd(a)}, ${Math.round((a / b) * 100)}% of plan used. By category: ${Object.entries(cats).map(([k, v]) => `${overview.budget_vs_actual.labels[k] ?? k} budgeted ${usd(v.b)}, actual ${usd(v.a)}`).join('; ')}.`, url: '/money/budget-vs-actual', source_url: null, source_label: `${overview.budget_vs_actual.source_by_year[fy] === 'audited' ? 'State audit' : 'County filing'}, ${fy}` });
}
add({ id: 'budget:fy2027', type: 'budget', date: null, title: `Adopted budget ${fy2027.label}`, text: `Calloway County adopted budget for ${fy2027.summary.period}: total ${usd2(fy2027.summary.total)} across all funds. ${fy2027.summary.funds.map((f) => `${f.name}: ${usd2(f.total)} (${f.pct}) - ${f.note} Appropriations: ${f.app.map(([k, v]) => `${k} ${usd2(v)}`).join(', ')}. Revenue: ${f.rev.map(([k, v]) => `${k} ${usd2(v)}`).join(', ')}.`).join(' ')}`, url: '/money/lines', source_url: null, source_label: 'Adopted budget, uniform DLG form' });
for (const l of fy2027.lines) add({ id: `line:${l.fund}:${l.account}`, type: 'budget_line', date: null, title: `${l.name} (${l.fund} Fund, ${l.account})`, text: `FY2026-27 adopted budget line ${l.account} "${l.name}" in the ${l.fund} Fund, ${l.kind}: ${usd2(l.amount)}.`, url: `/money/lines/${encodeURIComponent(l.account)}`, source_url: null, source_label: 'FY2026-27 adopted budget' });
const yeCats = {}; for (const l of yearend.lines) (yeCats[l.c] ??= []).push(l);
for (const [cat, ls] of Object.entries(yeCats)) add({ id: `yearend:${cat}`, type: 'budget', date: null, title: `FY2024-25 General Fund spending: ${cat}`, text: `County year-end report, FY2024-25 General Fund spending in "${cat}": total ${usd2(ls.reduce((s, l) => s + l.a, 0))}. Lines: ${ls.map((l) => `${l.n} ${usd2(l.a)}`).join('; ')}.`, url: '/money/where-it-goes', source_url: null, source_label: 'County year-end General Fund report, FY2024-25' });

// Grants, debt, ordinances, glossary, law
grants.forEach((g, i) => add({ id: `grant:${i}`, type: 'grant', date: g.meeting_id, title: `Grant: ${g.purpose}`, text: `Grant or outside funding: ${g.purpose}. Program: ${g.prog}. Category: ${g.cat}. Amount: ${g.amt}${g.match ? `; match ${g.match}` : ''}. Source type: ${g.kind}. Stage: ${g.stage}.${g.meeting_id ? ` Recorded at the meeting of ${g.meeting_id}.` : ''}`, url: '/money/grants', source_url: g.minutes_url, source_label: g.minutes_url ? 'Fiscal Court minutes' : 'Hub grants list' }));
add({ id: 'debt:summary', type: 'debt', date: null, title: 'County debt', text: `Current debt: ${debt.current.purpose}, ${usd(debt.current.orig)} at ${debt.current.rate}, ${debt.current.term}, lender ${debt.current.lender}, approved ${debt.current.date}. At the June 30, 2021 audit: total owed ${usd(debt.total)}; items: ${debt.items.map((d) => `${d.n} original ${usd(d.orig)}, balance ${usd(d.bal)}, ${d.rate}, matures ${d.matures}`).join('; ')}. ${debt.retired.note} Long-term debt at each audit: ${audits.audits.map((a) => `June 30, ${a.fy} ${usd(a.debt_end)}`).join('; ')}.`, url: '/money/debt', source_url: debt.current.u, source_label: 'Fiscal Court minutes and state audits' });
for (const e of enactments.enactments) add({ id: `ordinance:${e.id}`, type: 'ordinance', date: null, title: `Ordinance ${e.id}: ${e.title}`, text: `County ordinance ${e.id} "${e.title}", category ${e.category}${e.status ? `, status: ${e.status}` : ''}.`, url: `/decisions/ordinances#${e.id}`, source_url: e.url, source_label: `Ordinance ${e.id} (county PDF)` });
for (const [k, t] of Object.entries(glossary)) add({ id: `glossary:${k}`, type: 'glossary', date: null, title: `Glossary: ${k}`, text: `${k}: ${t.what} Why it matters: ${t.why}`, url: `/records/glossary#${encodeURIComponent(k)}`, source_url: null, source_label: 'Hub glossary' });
for (const [k, l] of Object.entries(law)) add({ id: `law:${k}`, type: 'law', date: null, title: `Law: ${l.law}`, text: `${l.law}: ${l.detail}`, url: '/records', source_url: l.url, source_label: l.law });

// Kentucky Revised Statutes: one record per chapter (table of contents) and one per section (official text).
for (const c of krs.chapters) {
  const secs = krs.sections.filter((x) => x.chapter === c.chapter);
  add({ id: `krs-chapter:${c.chapter}`, type: 'krs_chapter', date: null, title: `KRS Chapter ${c.chapter}: ${c.title}`, text: `Kentucky Revised Statutes Chapter ${c.chapter}, ${c.title}. Governs: ${c.offices.join(', ')}. Sections: ${secs.map((x) => `KRS ${x.cite} ${x.title}`).join('; ')}`, url: c.url, source_url: c.url, source_label: `KRS Chapter ${c.chapter} (Kentucky Legislative Research Commission)`, tags: ['KRS', 'statute', 'law', `chapter ${c.chapter}`, ...c.offices] });
}
// A section can be listed twice when an amendment takes effect later (e.g. one version "effective until" a date
// and one "effective" from it). The version in effect on the build date keeps the plain id; others get @date.
const effDate = (x) => { const t = Date.parse(x.effective ?? ''); return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10); };
const today = new Date().toISOString().slice(0, 10);
const versions = {}; for (const x of krs.sections) (versions[x.cite] ??= []).push(x);
for (const [cite, vs] of Object.entries(versions)) {
  const current = vs.length === 1 ? vs[0] : [...vs].filter((x) => (effDate(x) ?? '0000') <= today).sort((a, b) => (effDate(b) ?? '').localeCompare(effDate(a) ?? ''))[0] ?? vs[0];
  for (const x of vs) {
    const isCurrent = x === current; const d = effDate(x);
    const others = vs.filter((o) => o !== x).map((o) => `${o === current ? 'the version in effect now' : `a version effective ${o.effective ?? 'on another date'}`} (record ${o === current ? `krs:${cite}` : `krs:${cite}@${effDate(o) ?? vs.indexOf(o)}`})`);
    const note = vs.length > 1 ? ` The official list has ${vs.length} versions of this section: ${isCurrent ? 'this is the version in effect now' : `this version takes effect ${x.effective ?? 'on another date'} and is not yet in effect`}; see also ${others.join('; ')}.` : '';
    add({ id: isCurrent ? `krs:${cite}` : `krs:${cite}@${d ?? vs.indexOf(x)}`, type: 'krs', date: null, title: `KRS ${cite} ${x.title}${!isCurrent ? ` (version effective ${x.effective ?? 'later'})` : ''}`, text: `KRS ${cite} (${x.title})${x.status === 'repealed' ? ' is no longer in force; the official list shows it as: ' + x.text : `. Official text as posted by the Legislative Research Commission, retrieved ${krs.fetched}${x.effective ? `, effective ${x.effective}` : ''}.${note} Text: ${x.text}`}${x.history ? ` ${x.history}` : ''}`, url: x.url, source_url: x.url, source_label: `KRS ${cite} (Kentucky Legislative Research Commission)`, tags: ['KRS', 'statute', 'law', `chapter ${x.chapter}`, ...x.offices] });
  }
}
// Kentucky Administrative Regulations: one record per chapter and one per regulation.
for (const c of kar.chapters) {
  const regs = kar.regulations.filter((x) => x.title === c.title && x.chapter === c.chapter);
  add({ id: `kar-chapter:${c.title}:${c.chapter}`, type: 'kar_chapter', date: null, title: `${c.cite}: ${c.name}`, text: `Kentucky Administrative Regulations ${c.cite}, ${c.name}, issued by the ${c.agency}. Applies to: ${c.offices.join(', ')}. Regulations in force: ${regs.map((x) => `${x.cite} ${x.name}`).join('; ') || 'none'}`, url: c.url, source_url: c.url, source_label: `${c.cite} (Kentucky Legislative Research Commission)`, tags: ['KAR', 'regulation', 'law', c.agency, ...c.offices] });
}
for (const x of kar.regulations) {
  add({ id: `kar:${x.title}:${x.chapter}:${x.cite.split(':')[1]}`, type: 'kar', date: null, title: `${x.cite} ${x.name}`, text: `${x.cite} (${x.name}), a regulation of the ${x.agency}. Official text as posted by the Legislative Research Commission, retrieved ${kar.fetched}.${x.relates_to ? ` Relates to: ${x.relates_to}.` : ''}${x.authority ? ` Statutory authority: ${x.authority}.` : ''}${x.purpose ? ` Purpose: ${x.purpose}` : ''}\n${x.text}${x.history ? `\nHistory: ${x.history}` : ''}`, url: x.url, source_url: x.url, source_label: `${x.cite} (Kentucky Legislative Research Commission)`, tags: ['KAR', 'regulation', 'law', x.agency, ...x.offices] });
}
// Elections, offices
for (const e of elections) {
  add({ id: `election:${e.id}`, type: 'election', date: e.date, title: e.label, text: `${e.label} in Calloway County. Status: ${e.status}.${e.ballots ? ` Ballots cast: ${e.ballots.toLocaleString('en-US')}.` : ''} ${e.ballots_note ?? ''} ${e.notes.join(' ')} Races: ${e.races.map((r) => `${r.office}${r.district ? ` District ${r.district}` : ''}`).join('; ')}.`, url: `/leaders/elections/${e.id}`, source_url: e.sources[0]?.url ?? null, source_label: e.sources[0]?.label ?? 'Election results' });
  for (const r of e.races) {
    const label = `${r.office}${r.district ? `, District ${r.district}` : ''}`;
    add({ id: `race:${e.id}:${label}`.replace(/\s+/g, '-').toLowerCase(), type: 'election_race', date: e.date, title: `${e.label}: ${label}`, text: `${e.label}, race for ${label}.${r.open_seat ? ' Open seat.' : ''} ${r.note ?? ''} Candidates: ${r.candidates.map((c) => `${c.name} (${c.party}${c.incumbent ? ', incumbent' : ''}): ${c.result}${c.votes != null ? `, ${c.votes.toLocaleString('en-US')} votes` : ''}${c.pct != null ? `, ${c.pct}%` : ''}${c.filed ? `, filed ${c.filed}` : ''}${c.note ? `. ${c.note}` : ''}${c.links.length ? `. Published statements and campaign pages: ${c.links.map((l) => `${l.label} ${l.url}`).join('; ')}` : ''}`).join(' | ') || 'No candidate filed.'} Status: ${e.status}.`, url: `/leaders/elections/${e.id}`, source_url: e.sources[0]?.url ?? null, source_label: e.sources[0]?.label ?? 'Election results', members: r.candidates.map((c) => c.member_id).filter(Boolean) });
  }
}
for (const o of officials.offices) add({ id: `office:${o.id}`, type: 'office', date: null, title: `${o.office}: ${o.current.name}`, text: `${o.office} (${o.body}). What the office does: ${o.what} Current holder: ${o.current.name}${o.current.party ? ` (${o.current.party})` : ''}${o.current.since ? `, in office since ${o.current.since}` : ''}${o.current.term_end ? `, term ends ${o.current.term_end}` : ''}. ${o.current.note ?? ''}${o.current.phone ? ` Phone ${o.current.phone}.` : ''}${o.current.address ? ` Address ${o.current.address}.` : ''}${o.incoming ? ` Incoming: ${o.incoming.name}${o.incoming.party ? ` (${o.incoming.party})` : ''} takes office ${o.incoming.takes_office}.` : ''}${o.previous ? ` Took office ${o.current.takes_office ?? o.current.since}. Previous holder: ${o.previous.name}${o.previous.party ? ` (${o.previous.party})` : ''}${o.previous.since ? `, in office from ${o.previous.since}` : ''}${o.previous.term_end ? ` to ${o.previous.term_end}` : ''}.` : ''}${o.audits?.length ? ` State audits of this office: ${o.audits.filter((x) => x.report).map((x) => `${x.label} ${x.report}`).join('; ')}.` : ''}`, url: o.current.member_id ? `/leaders/${o.current.member_id}` : `/leaders/office/${o.id}`, source_url: officials.officials_url, source_label: 'County elected officials page' });

// City of Murray. A separate government from the county: every record says so, and city figures are never
// merged into county ones. Only items that passed source and editorial review are published.
{
  const ok = (r) => r?.source === 'passed' && r?.editorial === 'passed';
  const src = Object.fromEntries(city.sources.map((x) => [x.id, x]));
  const fmtDay = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const fmtTime = (t) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'a.m.' : 'p.m.'}`; };
  const bodyName = { council: 'Murray City Council', ...Object.fromEntries(city.boards.map((b) => [b.id, b.name])) };
  const sourceLabel = (id, extra = '') => `${src[id]?.label ?? 'City of Murray'}${extra} (City of Murray)`;
  const cityTag = ['City of Murray', 'Murray', 'city'];
  const facts = city.facts.filter((f) => ok(f.review));
  const statusWord = { calendar_listed: 'listed on the city calendar; the hub has not posted minutes for it' };
  add({ id: 'city:overview', type: 'city', date: city.checkedAt, title: 'City of Murray government on the hub', text: `The City of Murray is a separate government from Calloway County. It has its own mayor and city council, its own budget and its own boards, and the hub keeps city and county figures and officials separate. What the hub has for the city (records checked ${fmtDay(city.checkedAt)}): the mayor and the 12 council members; ${facts.length} audited General Fund figures for fiscal year 2025 from the city's audited financial statements; ${city.boards.length} city boards and commissions; council and board meetings listed on the city calendar. City Council motions and votes from every approved minutes the City has posted online (${cityMin.meetings.filter((m) => m.minutes_url).length} meetings, ${fmtDay(cityMin.coverage.from)} to ${fmtDay(cityMin.coverage.to)}); the City has posted no Council minutes after April 2024. What it does not have yet: council votes after April 2024, and city ordinances in full. City money pages cover the FY2027 budget for every fund and five audited years (FY2021 to FY2025). Original city documents: ${city.sources.map((x) => x.label).join('; ')}.`, url: '/city', source_url: src.budget?.url ?? null, source_label: 'City of Murray official website', tags: cityTag });
  if (ok(city.council.review)) add({ id: 'city:council', type: 'city', date: city.checkedAt, title: 'Murray mayor and City Council', text: `City of Murray (not county) government. Mayor: ${city.council.mayor}. City Council members (${city.council.members.length}): ${city.council.members.join(', ')}. Current terms end ${fmtDay(city.council.termEnds)}. Council members are city officials and have no votes in Calloway County Fiscal Court; a council member who shares a surname with a county official is a different person unless a record says otherwise. Listed on the city's council page, checked ${fmtDay(city.council.review.checkedAt)}.`, url: '/city/people', source_url: src[city.council.source]?.url ?? null, source_label: sourceLabel(city.council.source), tags: [...cityTag, 'mayor', 'city council', 'council members'] });
  const rev = facts.filter((f) => f.flow === 'revenue'); const exp = facts.filter((f) => f.flow === 'expenditure');
  const line = (f) => `${f.label} ${usd(f.value)}`;
  add({ id: 'city:general-fund:fy2025', type: 'city_budget', date: null, title: 'City of Murray General Fund, FY2025 audited revenue and spending', text: `City of Murray (not county) General Fund, fiscal year 2025, audited actual amounts from the city's audited financial statements (page ${facts[0]?.sourcePage}). Totals: ${[...rev, ...exp].filter((f) => f.isTotal).map(line).join('; ')}. Revenue by source: ${rev.filter((f) => !f.isTotal).sort((a, b) => b.value - a.value).map(line).join('; ')}. Spending by area: ${exp.filter((f) => !f.isTotal).sort((a, b) => b.value - a.value).map(line).join('; ')}. These are General Fund figures only; the city's other funds are not on the hub. They are city figures and are separate from Calloway County's budget.`, url: '/city/money', source_url: src.audit2025?.url ?? null, source_label: sourceLabel('audit2025'), tags: [...cityTag, 'budget', 'revenue', 'spending', 'General Fund', 'audit'] });
  for (const f of facts) add({ id: `city:fact:${f.id}`, type: 'city_budget', date: null, title: `City of Murray: ${f.label}, ${f.period}`, text: `City of Murray (not county) ${f.fund}, ${f.flow === 'revenue' ? 'revenue' : 'spending'}: ${f.label}, ${usd(f.value)} (${f.period}${f.isTotal ? ', fund total' : ''}). Basis: audited actual, from the city's FY2025 audited financial statements, page ${f.sourcePage}.`, url: '/city/money', source_url: src[f.source]?.url ?? null, source_label: sourceLabel(f.source), tags: [...cityTag, f.flow, f.label] });
  for (const b of city.boards) add({ id: `city:board:${b.id}`, type: 'city_board', date: null, title: `${b.name} (City of Murray)`, text: `${b.name}, a board listed in the City of Murray's boards and commissions directory. What it covers: ${b.focus}.`, url: b.id === 'planning' || b.id === 'zoning' ? '/city/planning' : '/city', source_url: src[b.source]?.url ?? null, source_label: sourceLabel(b.source), tags: [...cityTag, 'board', b.name] });
  for (const m of city.meetings.filter((x) => ok(x.review))) add({ id: `city:meeting:${m.id}`, type: 'city_meeting', date: m.date, title: `${bodyName[m.body] ?? m.body}, ${fmtDay(m.date)}`, text: `City of Murray meeting: ${bodyName[m.body] ?? m.body} on ${fmtDay(m.date)}${m.time ? `, ${fmtTime(m.time)}` : ''}; status: ${statusWord[m.status] ?? m.status}. Agendas and minutes are on the city's agendas and minutes page.`, url: '/city/decisions', source_url: src[m.source]?.url ?? null, source_label: sourceLabel(m.source), tags: [...cityTag, 'meeting', bodyName[m.body] ?? m.body] });
  // City money: the FY2027 budget document and five City audits. Budget and audited figures stay labeled apart.
  {
    const cm = cityMoney, B = cm.budget, ms = cm.sources;
    const pg = (id, page) => `${ms[id].url}${page ? `#page=${page}` : ''}`;
    const three = (r) => `FY2027 budget ${usd(r.fy2027_budget)}, FY2026 budget ${usd(r.fy2026_budget)}, FY2025 actual as printed in the budget ${usd(r.fy2025_actual)}`;
    const nz = (r) => r.fy2025_actual || r.fy2026_budget || r.fy2027_budget;
    const bTag = [...cityTag, 'budget', 'FY2027', 'city budget'];
    const af = B.all_funds;
    add({ id: 'city:budget:fy2027', type: 'city_budget', date: B.document_date, title: 'City of Murray FY2027 budget, all funds (July 1, 2026 to June 30, 2027)', text: `City of Murray (not county) FY2027 budget, from the City's "${B.title}" dated ${fmtDay(B.document_date)} (Mayor's budget message dated ${fmtDay(B.message_date)}). The hub has not seen the City Council's vote on it because the City has posted no council minutes after April 2024. All city funds: funding sources ${usd(af.funding_sources.fy2027_budget)} (FY2026 budget ${usd(af.funding_sources.fy2026_budget)}); beginning General Fund balance ${usd(af.beginning_balance.fy2027_budget)}; total available ${usd(af.total_available.fy2027_budget)}; spending ${usd(af.expenditures.fy2027_budget)} (FY2026 budget ${usd(af.expenditures.fy2026_budget)}). By fund (sources / spending): ${af.by_fund.map((f) => `${f.name} ${usd(f.sources)} / ${usd(f.spending)}`).join('; ')}. Spending by area, FY2027 vs FY2026 budget: ${af.spending_lines.map((l) => `${l.name} ${usd(l.fy2027_budget)} (was ${usd(l.fy2026_budget)})`).join('; ')}. Projected General Fund ending balance ${usd(af.gf_ending_balance)}. From the budget message: ${B.statements.map((st) => `"${st.text}" (page ${st.page})`).join(' ')}`, url: '/city/money', source_url: pg('budget2027', af.page), source_label: `${ms.budget2027.label}, page ${af.page} (City of Murray)`, tags: [...bTag, 'all funds', 'utilities', 'tax rate'] });
    add({ id: 'city:budget:fy2027:general-fund', type: 'city_budget', date: B.document_date, title: 'City of Murray General Fund, FY2027 budget summary and receipts', text: `City of Murray (not county) General Fund, FY2027 budget. Summary: ${B.gf_summary.map((r) => `${r.name}: ${three(r)}`).join('; ')}. Every General Fund receipt line: ${B.receipts.filter(nz).map((r) => `${r.name} (${r.group.toLowerCase()}): ${three(r)}`).join('; ')}. The budget's "FY2025 actual" column groups money differently from the City's audit (it counts grants and transfers), so it does not match the audited FY2025 General Fund revenue.`, url: '/city/money/sources', source_url: pg('budget2027', 16), source_label: `${ms.budget2027.label}, pages 6, 7 and 16 (City of Murray)`, tags: [...bTag, 'General Fund', 'revenue', 'taxes', 'occupational tax', 'property tax', 'insurance premium tax'] });
    for (const d of B.departments) add({ id: `city:budget:fy2027:dept:${d.name.toLowerCase().replace(/[^a-z]+/g, '-')}`, type: 'city_budget', date: B.document_date, title: `City of Murray ${d.name} department budget, FY2027`, text: `City of Murray (not county) ${d.name} department, General Fund, FY2027 budget. Total: ${three(d.total)}. ${['personnel', 'operating', 'capital'].filter((k) => d[k]).map((k) => `${k[0].toUpperCase() + k.slice(1)} ${usd(d[k].subtotal.fy2027_budget)}: ${d[k].lines.filter(nz).map((l) => `${l.name} ${usd(l.fy2027_budget)} (FY2026 ${usd(l.fy2026_budget)})`).join('; ')}.`).join(' ')}`, url: '/city/money/where-it-goes', source_url: pg('budget2027', d.page), source_label: `${ms.budget2027.label}, page ${d.page} (City of Murray)`, tags: [...bTag, d.name, 'department', 'spending', 'salaries'] });
    add({ id: 'city:budget:fy2027:allocations-and-projects', type: 'city_budget', date: B.document_date, title: 'City of Murray local allocations, grants and special projects, FY2027 budget', text: `City of Murray (not county), FY2027 budget. Local allocations (money the City gives to local groups and set transfers): ${B.local_allocations.filter(nz).map((l) => `${l.name}: ${three(l)}`).join('; ')}. Special fund projects (grant-funded and one-time spending): ${B.special_expenditures.filter(nz).map((l) => `${l.name}: ${three(l)}`).join('; ')}.`, url: '/city/money/grants', source_url: pg('budget2027', 8), source_label: `${ms.budget2027.label}, pages 7 and 8 (City of Murray)`, tags: [...bTag, 'grants', 'projects', 'business loop', 'sidewalk', 'Weaks Center', 'local allocations', 'park'] });
    for (const a of cm.audited) add({ id: `city:audit:fy${a.fy}`, type: 'city_budget', date: a.report_date, title: `City of Murray General Fund, FY${a.fy} audited budget vs. actual`, text: `City of Murray (not county) General Fund, fiscal year ended June 30, ${a.fy}, from the City's audit by ${a.auditor} (report dated ${fmtDay(a.report_date)}). Audited actual amounts, with original and final budget. Revenue: ${a.revenue.map((r) => `${r.name} actual ${usd(r.actual)} (final budget ${r.final == null ? 'none' : usd(r.final)})`).join('; ')}; total revenue ${usd(a.totals.revenue.actual)} vs final budget ${usd(a.totals.revenue.final)} and original budget ${usd(a.totals.revenue.original)}. Spending: ${a.spending.map((r) => `${r.name} actual ${usd(r.actual)} (final budget ${r.final == null ? 'none' : usd(r.final)})`).join('; ')}; total spending ${usd(a.totals.spending.actual)} vs final budget ${usd(a.totals.spending.final)}. Net transfers ${usd(a.totals.transfers.actual)}. Fund balance at year end ${usd(a.totals.ending_balance.actual)}. Audit findings: ${a.findings}`, url: '/city/money/budget-vs-actual', source_url: pg(a.source, a.page), source_label: `${ms[a.source].label}, page ${a.page} (City of Murray)`, tags: [...cityTag, 'audit', `FY${a.fy}`, 'budget vs actual', 'General Fund', 'findings'] });
    const dt = cm.debt;
    add({ id: 'city:debt:fy2025', type: 'city_budget', date: dt.as_of, title: 'City of Murray debt at June 30, 2025', text: `City of Murray (not county) debt at June 30, 2025, from the City's FY2025 audit. City government (governmental activities) notes: ${dt.governmental.map((l) => `${l.name} ${usd(l.balance)} (${l.terms})`).join('; ')}; total ${usd(dt.totals.governmental)}. Water and sewer loans (business-type, repaid from utility revenue): ${dt.business.map((l) => `${l.name} ${usd(l.balance)} (${l.terms})`).join('; ')}; total ${usd(dt.totals.business)}. Principal due by fiscal year: ${dt.schedule.map((r) => `${r.years}: city ${usd(r.gov_principal)}, water and sewer ${usd(r.bus_principal)}`).join('; ')}. Interest still to pay: ${usd(dt.totals.gov_interest)} city and ${usd(dt.totals.bus_interest)} water and sewer. Net pension liability (CERS): ${usd(dt.pension.cers_nonhazardous)} nonhazardous, ${usd(dt.pension.cers_hazardous)} hazardous, ${usd(dt.pension.convention_center)} convention center. Conduit bonds the City issued for others, not City debts: ${dt.conduit.items.map((c) => `${c.name} ${usd(c.amount)}`).join('; ')}.`, url: '/city/money/debt', source_url: pg(dt.source, 48), source_label: `${ms[dt.source].label}, pages 48 to 50 (City of Murray)`, tags: [...cityTag, 'debt', 'loans', 'KIA', 'fire station', 'pension', 'bonds'] });
  }
  // State law that governs City of Murray bodies (plain-English summaries; the statute text controls).
  // City Council minutes: one record per meeting (motions and roll calls), one per split vote, one per member.
  {
    const cm = cityMin, who = (id) => cm.members[id]?.name ?? id;
    const VW = { aye: 'yes', nay: 'no', abstain: 'abstained', absent: 'absent', not_listed: 'not listed in the roll call' };
    const mline = (m) => `${m.item.slice(0, 260)}${m.context ? ` (${m.context.slice(0, 160)})` : ''}. Moved by ${m.mover ? who(m.mover) : 'not recorded'}, seconded by ${m.seconder ? who(m.seconder) : 'not recorded'}. Result: ${m.result}.${Object.values(m.votes).some((v) => v !== 'aye') ? ` ${Object.entries(m.votes).filter(([, v]) => v !== 'aye').map(([id, v]) => `${who(id)} ${VW[v]}`).join('; ')}.` : ''}${m.note ? ` Note: ${m.note}` : ''}`;
    const tag = [...cityTag, 'city council', 'minutes', 'votes'];
    for (const mt of cm.meetings.filter((x) => x.minutes_url)) {
      const ms = cm.motions.filter((m) => m.meeting_id === mt.id && !m.routine);
      add({ id: `city:minutes:${mt.id}`, type: 'city_meeting', date: mt.date, title: `Murray City Council ${mt.kind === 'special' ? 'special ' : ''}meeting, ${fmtDay(mt.date)}: motions and votes`, text: `City of Murray (not county) City Council ${mt.kind} meeting, ${fmtDay(mt.date)}, from the approved minutes. Present: ${mt.present.map(who).join(', ')}.${mt.absent.length ? ` Absent: ${mt.absent.map(who).join(', ')}.` : ''} ${ms.length ? `Motions (routine ones such as approving minutes and adjourning left out): ${ms.map((m, k) => `(${k + 1}) ${mline(m)}`).join(' ')}` : 'Only routine motions.'}${mt.note ? ` Note: ${mt.note}` : ''}`, url: '/city/decisions', source_url: mt.minutes_url, source_label: `Murray City Council minutes, ${fmtDay(mt.date)} (City of Murray)`, tags: tag });
    }
    const split = cm.motions.filter((m) => m.outcome === 'failed' || Object.values(m.votes).includes('nay'));
    add({ id: 'city:votes:split', type: 'city_meeting', date: cm.coverage.to, title: 'Murray City Council split and failed votes, 2022 to 2024', text: `City of Murray (not county). Of ${cm.motions.length} City Council motions in the minutes the City has posted (${fmtDay(cm.coverage.from)} to ${fmtDay(cm.coverage.to)}), ${split.length} had at least one no vote or failed; all others passed with no recorded no votes. ${split.map((m) => `${fmtDay(m.date)}: ${mline(m)}`).join(' ')} ${cm.coverage.note}`, url: '/city/decisions', source_url: cm.source.url, source_label: cm.source.label, tags: [...tag, 'split votes', 'roll call', 'no votes'] });
    for (const [id, info] of Object.entries(cm.members)) {
      const ms = cm.motions.filter((m) => id in m.votes);
      if (!ms.length) continue;
      const c = (v) => ms.filter((m) => m.votes[id] === v).length;
      const sp = ms.filter((m) => split.includes(m));
      const page = ['hudspeth', 'bell', 'bolin', 'higginson', 'mccuiston', 'ross', 'rouse', 'cherry'].includes(id) ? `/city/people/${id}` : '/city/decisions';
      add({ id: `city:votes:member:${id}`, type: 'city', date: info.last, title: `${info.name}: Murray City Council votes, ${fmtDay(info.first)} to ${fmtDay(info.last)}`, text: `City of Murray (not county). ${info.name} in the City Council minutes the City has posted (${fmtDay(info.first)} to ${fmtDay(info.last)}): ${ms.length} motions; voted yes ${c('aye')} (including voice votes where all members present voted aye), no ${c('nay')}, abstained ${c('abstain')}, absent ${c('absent')}${c('not_listed') ? `, not listed in a roll call ${c('not_listed')}` : ''}. Made ${cm.motions.filter((m) => m.mover === id).length} motions and seconded ${cm.motions.filter((m) => m.seconder === id).length}. ${info.name_note ? info.name_note + ' ' : ''}Split or failed votes while serving: ${sp.length ? sp.map((m) => `${fmtDay(m.date)}, ${m.item.slice(0, 140)}: ${info.name} ${VW[m.votes[id]]}; ${m.result}`).join('. ') : 'none'}. ${cm.coverage.note}`, url: page, source_url: cm.source.url, source_label: cm.source.label, tags: [...tag, info.name, info.name.split(' ').slice(-1)[0]] });
    }
  }
  for (const [key, t] of Object.entries(cityLaw.topics)) add({ id: `city:law:${key}`, type: 'law', date: null, title: `City of Murray: Kentucky law on ${t.title.toLowerCase()}`, text: `Kentucky statutes that govern the City of Murray (not county): ${t.title}. ${t.intro} ${t.sections.map((x) => `KRS ${x.cite} (${x.title}): ${x.why}`).join(' ')} These are plain-English summaries; the statute text controls, and city ordinances can add rules.`, url: key === 'planning' ? '/city/planning' : key === 'people' ? '/city/people' : key === 'council' || key === 'meetings' ? '/city/decisions' : key === 'debt' ? '/city/money/debt' : key === 'budget' || key === 'taxes' ? '/city/money' : '/city/money/where-it-goes', source_url: t.sections[0].url, source_label: `Kentucky Revised Statutes (${t.sections.map((x) => `KRS ${x.cite}`).join(', ')})`, tags: [...cityTag, 'KRS', 'law', 'statute', key, ...t.sections.map((x) => `KRS ${x.cite}`)] });
  // The mayor and council elected November 3, 2026 (terms start January 1, 2027) and their campaign statements.
  {
    const cc = cityCouncil, cs = cc.sources, all = [cc.mayor, ...cc.council];
    const said = (st) => st.quote ? `"${st.quote}"` : `(as reported by the newspaper, not a direct quote) ${st.reported}`;
    const where = (st) => `${cs[st.source].label}${st.page ? `, page ${st.page}` : ''}${cs[st.source].said_on ? `, ${fmtDay(cs[st.source].said_on)}` : ''}`;
    const srcUrl = (st) => `${cs[st.source].url}${st.page ? `#page=${st.page}` : ''}`;
    add({ id: 'city:council-2027', type: 'city', date: cc.compiled, title: 'Murray mayor and City Council for 2027 and 2028 (elected November 2026)', text: `City of Murray (not county). Elected November 3, 2026; terms begin ${fmtDay(cc.term.starts)}. Mayor: ${cc.mayor.name}, unopposed with ${cc.mayor.votes.toLocaleString('en-US')} votes; mayor's term runs to ${fmtDay(cc.term.mayor_ends)}. ${cc.mayor.background} City Council (12 seats, two-year terms to ${fmtDay(cc.term.council_ends)}), in order of votes: ${cc.council.map((p) => `${p.name} (${p.votes.toLocaleString('en-US')} votes, ${p.incumbent ? 'returning' : 'new'})`).join('; ')}. Leaving office December 31, 2026: ${cc.leaving.map((l) => `${l.name} (${l.role}; ${l.note})`).join('; ')}. The City has posted Council minutes only for January 2022 to April 2024; returning members' votes from those minutes are on their hub pages, and no campaign statement has a record rating yet.`, url: '/city/people', source_url: cs.wkms.url, source_label: cs.wkms.label, tags: [...cityTag, 'mayor', 'city council', 'council members', 'election 2026', 'Hudspeth'] });
    add({ id: 'city:election-2026', type: 'city', date: cc.election.date, title: 'Murray City Council and mayor election results, November 3, 2026', text: `City of Murray election, November 3, 2026 (unofficial results as reported by WKMS). Mayor: ${cc.election.mayor[0].name}, ${cc.election.mayor[0].votes.toLocaleString('en-US')} votes, unopposed. City Council, vote for up to 12: ${cc.election.council.map((c) => `${c.name} ${c.votes.toLocaleString('en-US')}${c.incumbent ? ' (incumbent)' : ''}${c.won ? ', elected' : ', not elected'}`).join('; ')}.`, url: '/city/people', source_url: cs.wkms.url, source_label: cs.wkms.label, tags: [...cityTag, 'election', 'results', 'votes', 'city council'] });
    add({ id: 'city:911-positions', type: 'city', date: cs.chamber.said_on, title: 'Where Murray City Council members stand on a 911 review or consolidation', text: `City of Murray. The city and Calloway County each run a 911 dispatch center. The Murray-Calloway County Chamber of Commerce asked 2026 council candidates: ${cc.issue_911.question} Answers from the 12 members elected: ${cc.council.map((p) => `${p.name}: ${p.e911?.stance ?? 'no survey response'}${p.e911?.quote ? ` ("${p.e911.quote}")` : ''}`).join('; ')}.`, url: '/city/people', source_url: cs.chamber.url, source_label: cs.chamber.label, tags: [...cityTag, '911', 'dispatch', 'consolidation', 'city council'] });
    for (const p of all) {
      const role = p.role === 'mayor' ? 'Mayor of Murray' : 'Murray City Council member';
      add({ id: `city:person:${p.id}`, type: 'city_official', date: cc.compiled, title: `${p.name}, ${role} (from January 2027): campaign statements`, text: `${p.name}, ${role} (City of Murray, not county), term starting ${fmtDay(cc.term.starts)}. ${p.role === 'mayor' ? p.background : `${p.incumbent ? 'Returning member' : 'New member'}${p.occupation ? `, ${p.occupation}` : ''}; ${p.votes.toLocaleString('en-US')} votes in 2026, ${p.rank} of ${cc.election.council.length} candidates for 12 seats.`} ${p.statements.length ? `What ${p.name} said during the 2026 campaign: ${p.statements.map((st) => `${st.topic}: ${said(st)} (${where(st)})`).join(' ')}` : `${p.name} answered neither the Chamber of Commerce candidate survey nor the Murray State News questionnaire; the hub found no published campaign statement.`}${p.e911 ? ` On a 911 review: ${p.e911.stance}.` : ''} No record check yet: the hub has not added City Council minutes.`, url: `/city/people/${p.id}`, source_url: p.statements[0] ? srcUrl(p.statements[0]) : cs.wkms.url, source_label: p.statements[0] ? cs[p.statements[0].source].label : cs.wkms.label, tags: [...cityTag, p.name, p.name.replace(/ Jr\.$/, '').split(' ').at(-1), role, 'promises', 'campaign'] });
    }
  }
}

// Who handles what: one record per guide, plus the list of state-maintained routes taken from the road list, so
// "who is responsible for X and where do I report it" is answered from a record like every other question.
{
  const fmtDay = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const checked = fmtDay(serviceGuides.checked);
  for (const g of serviceGuides.guides) {
    const [first, ...rest] = g.sources;
    add({
      id: `service:${g.id}`, type: 'service_guide', date: serviceGuides.checked, title: g.title,
      text: `${g.text}${rest.length ? ` Also checked: ${rest.map((x) => x.label).join('; ')}.` : ''} Contacts checked against the agencies' own pages on ${checked}; the agency's page controls if a number has changed since.`,
      url: g.url, source_url: first.url, source_label: first.label, tags: g.tags,
    });
  }
  // A state route is listed under its route number ("US 641", "KY 94"); its aliases are the local names along it.
  const isRoute = (n) => /^(US|KY) \d+[A-Z]?$/.test(n);
  const routes = roadList.roads.filter((r) => r.maintainer === 'state' && isRoute(r.name))
    .sort((x, y) => (x.name.startsWith('US') ? 0 : 1) - (y.name.startsWith('US') ? 0 : 1) || parseInt(x.name.slice(3), 10) - parseInt(y.name.slice(3), 10) || x.name.localeCompare(y.name));
  if (routes.length < 10) { console.error(`service guides: only ${routes.length} state routes found in data/roads.json`); process.exit(1); }
  const local = (r) => (r.aliases ?? []).filter((n) => /[a-z]/.test(n) && !/^(US|KY)?\s*\d/.test(n));
  add({
    id: 'service:state-routes', type: 'service_guide', date: roadList.kytc_extracted ?? roadList.built,
    title: 'State-maintained routes in Calloway County (US and KY highways) and the local road names along them',
    text: `Roads in Calloway County that the Kentucky Transportation Cabinet (KYTC) maintains, from the state's own road data (KYTC All Roads in Kentucky, extracted ${fmtDay(roadList.kytc_extracted ?? roadList.built)}). Calloway County and the City of Murray do not maintain these routes. Each route is followed by the local road names that run along at least part of it: ${routes.map((r) => `${r.name}${local(r).length ? ` (${local(r).join(', ')})` : ''}`).join('; ')}. A local road name can cover both a state-maintained stretch and a county or city stretch, so use the hub's road report page to see the maintainer at an exact spot. Problems on any of these routes go to KYTC; see the state highways guide for where to report.`,
    url: '/roads/report', source_url: null, source_label: 'Kentucky Transportation Cabinet road data (All Roads in Kentucky), as published in the hub\'s road list',
    tags: ['roads', 'state highway', 'KYTC', 'state route', 'who to call', ...routes.map((r) => r.name)],
  });
}

// About the hub itself, so "how does this site work" questions are answerable from records too
add({ id: 'hub:about', type: 'hub', date: null, title: 'About the Calloway County Transparency Hub', text: 'The Calloway County Transparency Hub is an independent, nonpartisan public-records project, not affiliated with Calloway County or City of Murray government or any candidate. It covers Calloway County government and, in a separate section at /city, the City of Murray. It publishes budgets, state audits, Fiscal Court meetings, motions and votes, official profiles, election results, promise tracking, and resident road requests. Figures are labeled as audited (state audits) or county-reported (filings to the Department for Local Government) and never blended. Motions and votes are compiled from the official minutes, which the county has posted from November 17, 2021; earlier minutes are not posted. When minutes say "all voted aye", every present member is recorded as aye. Residents can report a road problem at /roads/report and flag any error on any page.', url: '/records/about', source_url: null, source_label: 'Hub methodology' });

{ const seen = new Set(); const dups = records.filter((r) => (seen.has(r.id) ? true : (seen.add(r.id), false))).map((r) => r.id);
  if (dups.length) { console.error(`duplicate record ids: ${[...new Set(dups)].slice(0, 20).join(', ')}`); process.exit(1); } }
const meta = { built: new Date().toISOString().slice(0, 10), count: records.length, coverage: { minutes: `${meetings.at(-1)?.date ?? ''} to ${meetings[0]?.date ?? ''}`, meetings: meetings.length, motions: motions.length, audits: audits.audits.map((a) => a.fy), elections: elections.map((e) => e.id), krs: { fetched: krs.fetched, chapters: krs.chapters.map((c) => `${c.chapter} (${c.title})`), sections: krs.sections.length }, kar: { fetched: kar.fetched, chapters: kar.chapters.map((c) => `${c.cite} (${c.name})`), regulations: kar.regulations.length } }, members: members.map((m) => ({ id: m.id, name: m.full_name, short: m.short_name, title: m.title, incoming: Boolean(m.incoming), term_start: m.term_start ?? null, term_end: m.term_end ?? null })), categories: [...new Set(motions.flatMap((m) => m.category))], city: { checked: city.checkedAt, mayor: city.council.mayor, council: city.council.members, term_ends: city.council.termEnds, facts: city.facts.length, incoming: { starts: cityCouncil.term.starts, mayor: cityCouncil.mayor.name, council: cityCouncil.council.map((p) => p.name) } } };
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ meta, records, motions: motions.map((m) => ({ id: m.id, date: m.date, meeting_id: m.meeting_id, text: m.text, mover: m.mover, seconder: m.seconder, outcome: m.outcome, result: m.result_label, votes: m.votes, category: m.category, routine: m.is_routine, dollars: m.dollar_amount, note: m.note, url: m.minutes_url })) }));
console.log(`ai corpus: ${records.length} records, ${motions.length} motions -> ${out} (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
