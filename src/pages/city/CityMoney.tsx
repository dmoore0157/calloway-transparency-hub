import { useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useOutletContext } from 'react-router-dom';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { Download } from 'lucide-react';
import { Meta } from '../../components/Meta';
import { Section, Stat, Ext, ShareButton, ChartFrame, SourceNote, Pager, Empty } from '../../components/ui';
import { BriefSignup } from '../../components/BriefSignup';
import { palette, tooltipStyle } from '../../lib/palette';
import { usd, dateLong } from '../../lib/format';
import { downloadCsv } from '../../lib/csv';
import data from '../../../data/city/money.json';
import { CityExplain, CityLaw, cityTerm, type ExplainKind } from './cityLaw';

type Three = { fy2025_actual: number; fy2026_budget: number; fy2027_budget: number };
type Line = Three & { name: string };
const B = data.budget;
const S = data.sources as Record<string, { label: string; url: string; date?: string }>;
const AUDITS = data.audited;
const LATEST = AUDITS[AUDITS.length - 1];
const pdf = (id: string, page?: number) => `${S[id].url}${page ? `#page=${page}` : ''}`;
const Src = ({ id, page, label }: { id: string; page?: number; label?: string }) => <Ext href={pdf(id, page)}>{label ?? S[id].label}{page ? `, page ${page}` : ''}</Ext>;
const compact = (v: number) => usd(v, { compact: true });
const budgetSrc = (page: number) => `City of Murray FY27 Final Budget Distribution Copy, page ${page}.`;
const three = (r: Three) => [{ label: 'FY2027 budget', value: usd(r.fy2027_budget) }, { label: 'FY2026 budget', value: usd(r.fy2026_budget) }, { label: 'FY2025 actual (budget document)', value: usd(r.fy2025_actual) }];
const change = (a: number, b: number) => { if (!a) return 'new'; const n = Math.round(((b - a) / a) * 100); return n === 0 ? '0%' : `${n > 0 ? '+' : ''}${n}%`; };

const TABS = [['/city/money', 'Overview'], ['/city/money/sources', 'Where it comes from'], ['/city/money/where-it-goes', 'Where it goes'], ['/city/money/budget-vs-actual', 'Budget vs. actual'], ['/city/money/lines', 'Line items'], ['/city/money/grants', 'Grants and projects'], ['/city/money/debt', 'Debt']];

/** Sub-navigation for city money. Passes the city snapshot through so sibling pages keep working. */
export function CityMoneyLayout() {
  const city = useOutletContext();
  return <>
    <div className="city-title-row"><div><h2>City money</h2><p>Where the City of Murray's money comes from and where it goes. Budget figures come from the City's FY2027 budget document. Actual results come from the City's independent audits. The two are labeled and never blended.</p></div><ShareButton title="Murray city money" /></div>
    <nav className="row city-money-tabs" aria-label="City money sections">{TABS.map(([to, label]) => <NavLink key={to} to={to} end={to === '/city/money'} className={({ isActive }) => `chip ${isActive ? 'active' : ''}`}>{label}</NavLink>)}</nav>
    <Outlet context={city} />
  </>;
}

function Basis() {
  return <div className="card city-callout"><h3>Which number is which</h3>
    <p><strong>Budget</strong> figures are the City's plan, from the <Src id="budget2027" /> dated {dateLong(B.document_date)}. The Mayor's budget message is dated {dateLong(B.message_date)}. The hub has not seen the Council's vote on it, because the City has posted no council minutes after April 2024. The FY2026 budget column matches the totals in the City's own <Src id="budget2026" /> dated June 12, 2025.</p>
    <p><strong>Audited</strong> figures are what actually happened, from the City's audits by {LATEST.auditor}. The budget document also prints an "FY2025 actual" column, but it groups money differently from the audit. For example, it counts grants and transfers in the General Fund. The hub shows the two side by side but never adds them together.</p>
    <p className="small muted">City money is separate from Calloway County money. <Link to="/money">See the county's budget</Link>. All City budgets and audits: <Src id="library" />.</p>
  </div>;
}

export function CityMoneyOverview() {
  const p = palette(); const af = B.all_funds;
  const gf = Object.fromEntries(B.gf_summary.map((r) => [r.name, r])) as Record<string, Line>;
  const funds = af.by_fund.map((f) => ({ name: f.name.replace(/ \(.*\)/, ''), sources: f.sources, spending: f.spending }));
  const trend = AUDITS.map((a) => ({ year: `FY${a.fy}`, revenue: a.totals.revenue.actual, spending: a.totals.spending.actual, balance: a.totals.ending_balance.actual }));
  return <>
    <Meta title="Murray city money" description={`The City of Murray's FY2027 budget across all funds, its General Fund, and five years of audited results, FY${AUDITS[0].fy} to FY${LATEST.fy}.`} />
    <div className="grid cols-3">
      <Stat label="All city funds, FY2027 plan" value={compact(af.expenditures.fy2027_budget)} sub={`spending, ${change(af.expenditures.fy2026_budget, af.expenditures.fy2027_budget)} vs. FY2026 plan`} />
      <Stat label="General Fund, FY2027 plan" value={compact(gf['Total Expenditures'].fy2027_budget)} sub={`spending; receipts ${compact(gf['Total Receipts'].fy2027_budget)}`} />
      <Stat label={`General Fund, FY${LATEST.fy} audited`} value={compact(LATEST.totals.spending.actual)} sub={`spent; ${compact(LATEST.totals.revenue.actual)} came in`} />
    </div>
    <p className="city-source-line">Budget: <Src id="budget2027" page={af.page} />. Audit: <Src id={LATEST.source} page={LATEST.page} />.</p>
    <Section title="FY2027 plan by fund" />
    <ChartFrame title="Money in and money out, by fund" intro={`Total funding sources ${usd(af.funding_sources.fy2027_budget)}; total spending ${usd(af.expenditures.fy2027_budget)}. The City also starts the year with a General Fund balance of ${usd(af.beginning_balance.fy2027_budget)}.`} rows={funds} filename="murray-fy2027-funds.csv"
      columns={[{ key: 'name', label: 'Fund' }, { key: 'sources', label: 'Funding sources', num: true, format: (v) => usd(v as number) }, { key: 'spending', label: 'Spending', num: true, format: (v) => usd(v as number) }]}
      footer={<><div className="row" style={{ marginTop: 10 }}>{funds.map((f) => <span key={f.name} className="chip">{f.name}<CityExplain name={f.name} kind="fund" amounts={[{ label: 'FY2027 funding sources', value: usd(f.sources) }, { label: 'FY2027 spending', value: usd(f.spending) }]} source={budgetSrc(af.page)} /></span>)}</div><SourceNote><Src id="budget2027" page={af.page} label="Combined budget summary, FY2027 budget" />. "Utility capital projects" are capital spending moved out of the utility funds, so they appear as both a source and a use.</SourceNote></>}>
      <ResponsiveContainer width="100%" height={funds.length * 46 + 40}>
        <BarChart data={funds} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 0 }}>
          <CartesianGrid stroke={p.line} strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" tickFormatter={compact} tick={{ fill: p.muted, fontSize: 12 }} /><YAxis type="category" dataKey="name" width={150} tick={{ fill: p.ink, fontSize: 12 }} />
          <Tooltip {...tooltipStyle()} formatter={(v) => usd(Number(v))} /><Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="sources" name="Funding sources" fill={p.series[0]} radius={[0, 3, 3, 0]} /><Bar dataKey="spending" name="Spending" fill={p.series[2]} radius={[0, 3, 3, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
    <Section title="General Fund at a glance" />
    <div className="table-wrap card"><table className="data"><thead><tr><th>General Fund</th><th className="num">FY2025 actual*</th><th className="num">FY2026 budget</th><th className="num">FY2027 budget</th></tr></thead>
      <tbody>{B.gf_summary.map((r, i) => { const k: ExplainKind = i < 3 ? 'in' : 'out'; return <tr key={r.name} className={/^Total|^Change/.test(r.name) ? 'total' : ''}><td>{r.name}{cityTerm(r.name, k) && <CityExplain name={r.name} kind={k} amounts={three(r)} source={budgetSrc(16)} />}</td><td className="num">{usd(r.fy2025_actual)}</td><td className="num">{usd(r.fy2026_budget)}</td><td className="num">{usd(r.fy2027_budget)}</td></tr>; })}</tbody></table>
      <SourceNote><Src id="budget2027" page={16} label="General Fund summary, FY2027 budget" />. *The budget's own FY2025 actual column. The audited FY2025 figures are on the budget vs. actual tab.</SourceNote></div>
    <Section title={`Five audited years, FY${AUDITS[0].fy} to FY${LATEST.fy}`} />
    <ChartFrame title="General Fund revenue and spending, audited" intro="Revenue includes grants, which rise and fall with one-time projects. The ending balance is the General Fund's savings at June 30." rows={trend} filename="murray-general-fund-audited.csv"
      columns={[{ key: 'year', label: 'Year' }, { key: 'revenue', label: 'Revenue', num: true, format: (v) => usd(v as number) }, { key: 'spending', label: 'Spending', num: true, format: (v) => usd(v as number) }, { key: 'balance', label: 'Ending fund balance', num: true, format: (v) => usd(v as number) }]}
      footer={<SourceNote>City audits, statement of revenues, expenditures and changes in fund balance, budget and actual, General Fund: {AUDITS.map((a, i) => <span key={a.fy}>{i ? ' · ' : ''}<Ext href={pdf(a.source, a.page)}>{`FY${a.fy}`}</Ext></span>)}.</SourceNote>}>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={trend} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={p.line} strokeDasharray="3 3" vertical={false} /><XAxis dataKey="year" tick={{ fill: p.muted, fontSize: 12 }} /><YAxis tickFormatter={compact} tick={{ fill: p.muted, fontSize: 12 }} width={56} />
          <Tooltip {...tooltipStyle()} formatter={(v) => usd(Number(v))} /><Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="revenue" name="Revenue" fill={p.series[0]} /><Bar dataKey="spending" name="Spending" fill={p.series[2]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
    <Section title="What the budget message says" />
    <div className="grid cols-2">{B.statements.map((s) => <div className="card city-statement" key={s.text}><blockquote>"{s.text}"</blockquote><p className="small muted">Mayor's FY2027 budget message, {dateLong(B.message_date)}. <Src id="budget2027" page={s.page} label="Read it" /></p></div>)}</div>
    <CityLaw topics={['budget', 'taxes']} title="The rules for city money" />
    <Basis />
    <BriefSignup />
  </>;
}

const GROUPS = ['Operating fund sources', 'Other fund sources', 'Special fund sources'];
export function CityMoneySources() {
  const p = palette();
  const [group, setGroup] = useState(GROUPS[0]);
  const rows = B.receipts.filter((r) => r.group === group && (r.fy2027_budget || r.fy2026_budget || r.fy2025_actual)).sort((a, b) => b.fy2027_budget - a.fy2027_budget);
  const top = B.receipts.filter((r) => r.group === 'Operating fund sources').sort((a, b) => b.fy2027_budget - a.fy2027_budget).slice(0, 8);
  const groupTotal = (g: string) => B.receipts.filter((r) => r.group === g).reduce((s, r) => s + r.fy2027_budget, 0);
  return <>
    <Meta title="Where Murray's city money comes from" description="City of Murray General Fund receipts in the FY2027 budget: taxes, fees, utility transfers and grants, with FY2026 and FY2025 for comparison." />
    <p className="lede">The General Fund pays for police, fire, streets and city administration. Here is every source of money in the FY2027 budget.</p>
    <div className="grid cols-3">{GROUPS.map((g) => <Stat key={g} label={g} value={compact(groupTotal(g))} sub="FY2027 budget" />)}</div>
    <Section title="Largest tax and fee sources" />
    <ChartFrame title="Top General Fund operating sources, FY2027 budget" intro="The occupational license tax is a payroll tax on people who work in the city. The insurance premium tax is a city tax on insurance policies." rows={top} filename="murray-top-sources.csv"
      columns={[{ key: 'name', label: 'Source' }, { key: 'fy2025_actual', label: 'FY2025 actual*', num: true, format: (v) => usd(v as number) }, { key: 'fy2026_budget', label: 'FY2026 budget', num: true, format: (v) => usd(v as number) }, { key: 'fy2027_budget', label: 'FY2027 budget', num: true, format: (v) => usd(v as number) }]}
      footer={<SourceNote><Src id="budget2027" page={6} label="General Fund receipts, FY2027 budget" />. *As printed in the budget document.</SourceNote>}>
      <ResponsiveContainer width="100%" height={top.length * 44 + 40}>
        <BarChart data={top} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 0 }}>
          <CartesianGrid stroke={p.line} strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" tickFormatter={compact} tick={{ fill: p.muted, fontSize: 12 }} /><YAxis type="category" dataKey="name" width={170} tick={{ fill: p.ink, fontSize: 12 }} />
          <Tooltip {...tooltipStyle()} formatter={(v) => usd(Number(v))} />
          <Bar dataKey="fy2027_budget" name="FY2027 budget" fill={p.series[0]} radius={[0, 3, 3, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
    <Section title="Every General Fund source" />
    <div className="row" role="group" aria-label="Source groups">{GROUPS.map((g) => <button key={g} className={`chip ${group === g ? 'active' : ''}`} aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</button>)}</div>
    <ThreeYearTable rows={rows} page={group === 'Special fund sources' ? 7 : 6} label={group} kind="in" />
    <div className="card city-callout"><h3>Utilities help pay for city services</h3><p>The gas, water and wastewater, and sanitation departments each send $200,000 a year to the General Fund. The budget message says those amounts stay the same as FY2026. <Src id="budget2027" page={4} label="Budget message" /></p></div>
  </>;
}

function ThreeYearTable({ rows, page, label, kind, term }: { rows: Line[]; page: number; label: string; kind: ExplainKind; term?: string }) {
  const sum = (k: keyof Three) => rows.reduce((s, r) => s + r[k], 0);
  return <div className="table-wrap card"><table className="data"><thead><tr><th>{label}</th><th className="num">FY2025 actual*</th><th className="num">FY2026 budget</th><th className="num">FY2027 budget</th><th className="num">Change</th></tr></thead>
    <tbody>{rows.map((r) => <tr key={r.name}><td>{r.name}<CityExplain name={r.name} kind={kind} term={term} amounts={three(r)} source={budgetSrc(page)} /></td><td className="num">{usd(r.fy2025_actual)}</td><td className="num">{usd(r.fy2026_budget)}</td><td className="num">{usd(r.fy2027_budget)}</td><td className="num small">{r.fy2026_budget || r.fy2027_budget ? change(r.fy2026_budget, r.fy2027_budget) : ''}</td></tr>)}
      <tr className="total"><td>Total shown</td><td className="num">{usd(sum('fy2025_actual'))}</td><td className="num">{usd(sum('fy2026_budget'))}</td><td className="num">{usd(sum('fy2027_budget'))}</td><td /></tr></tbody></table>
    <SourceNote><Src id="budget2027" page={page} label="FY2027 budget" />. *FY2025 actual as printed in the budget document. Lines that are zero in all three years are left out.</SourceNote></div>;
}

export function CityMoneyWhere() {
  const p = palette();
  const depts = [...B.departments].sort((a, b) => b.total.fy2027_budget - a.total.fy2027_budget).map((d) => ({ name: d.name, page: d.page, personnel: d.personnel?.subtotal.fy2027_budget ?? 0, operating: d.operating?.subtotal.fy2027_budget ?? 0, capital: d.capital?.subtotal.fy2027_budget ?? 0, total: d.total.fy2027_budget, fy2026: d.total.fy2026_budget, fy2025: d.total.fy2025_actual }));
  const [open, setOpen] = useState<string | null>(null);
  const dept = B.departments.find((d) => d.name === open);
  return <>
    <Meta title="Where Murray's city money goes" description="City of Murray FY2027 spending by department, local allocations to community groups, and every city fund." />
    <p className="lede">The General Fund's seven departments, the money the City gives to local groups, and the spending plan for every city fund.</p>
    <ChartFrame title="General Fund departments, FY2027 budget" intro="Each bar splits into people (salaries and benefits), day-to-day operating costs and capital purchases." rows={depts} filename="murray-departments-fy2027.csv"
      columns={[{ key: 'name', label: 'Department' }, { key: 'personnel', label: 'Personnel', num: true, format: (v) => usd(v as number) }, { key: 'operating', label: 'Operating', num: true, format: (v) => usd(v as number) }, { key: 'capital', label: 'Capital', num: true, format: (v) => usd(v as number) }, { key: 'total', label: 'FY2027 total', num: true, format: (v) => usd(v as number) }, { key: 'fy2026', label: 'FY2026 budget', num: true, format: (v) => usd(v as number) }, { key: 'fy2025', label: 'FY2025 actual*', num: true, format: (v) => usd(v as number) }]}
      footer={<SourceNote>Department pages of the <Src id="budget2027" />, pages 9 to 15. *As printed in the budget document.</SourceNote>}>
      <ResponsiveContainer width="100%" height={depts.length * 46 + 40}>
        <BarChart data={depts} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 0 }}>
          <CartesianGrid stroke={p.line} strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" tickFormatter={compact} tick={{ fill: p.muted, fontSize: 12 }} /><YAxis type="category" dataKey="name" width={130} tick={{ fill: p.ink, fontSize: 12 }} />
          <Tooltip {...tooltipStyle()} formatter={(v) => usd(Number(v))} /><Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="personnel" name="Personnel" stackId="d" fill={p.series[0]} /><Bar dataKey="operating" name="Operating" stackId="d" fill={p.series[2]} /><Bar dataKey="capital" name="Capital" stackId="d" fill={p.series[4]} radius={[0, 3, 3, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
    <Section title="Open a department" />
    <div className="row" role="group" aria-label="Departments">{B.departments.map((d) => <button key={d.name} className={`chip ${open === d.name ? 'active' : ''}`} aria-pressed={open === d.name} onClick={() => setOpen(open === d.name ? null : d.name)}>{d.name}</button>)}</div>
    {dept && <><h3 style={{ marginTop: 14 }}>{dept.name} department<CityExplain name={dept.name} kind="out" amounts={three(dept.total)} source={budgetSrc(dept.page)} /></h3>{(['personnel', 'operating', 'capital'] as const).map((k) => dept[k] && <ThreeYearTable key={k} rows={dept[k]!.lines.filter((l) => l.fy2025_actual || l.fy2026_budget || l.fy2027_budget)} page={dept.page} label={`${dept.name}: ${k}`} kind="out" term={k} />)}</>}
    <Section title="Local allocations" />
    <p>Money the City gives to local organizations and other public bodies, plus set transfers to the cemetery and E911 funds.</p>
    <ThreeYearTable rows={B.local_allocations.filter((l) => l.fy2025_actual || l.fy2026_budget || l.fy2027_budget).sort((a, b) => b.fy2027_budget - a.fy2027_budget)} page={8} label="Recipient" kind="out" />
    <Section title="Every city fund, FY2027 vs. FY2026 plan" />
    <div className="table-wrap card"><table className="data"><thead><tr><th>Spending area</th><th className="num">FY2026 budget</th><th className="num">FY2027 budget</th><th className="num">Change</th></tr></thead>
      <tbody>{B.all_funds.spending_lines.map((r) => <tr key={r.name}><td>{r.name}<CityExplain name={r.name} kind="fund" amounts={[{ label: 'FY2027 budget', value: usd(r.fy2027_budget) }, { label: 'FY2026 budget', value: usd(r.fy2026_budget) }]} source={budgetSrc(5)} /></td><td className="num">{usd(r.fy2026_budget)}</td><td className="num">{usd(r.fy2027_budget)}</td><td className="num small">{change(r.fy2026_budget, r.fy2027_budget)}</td></tr>)}
        <tr className="total"><td>Total, all funds</td><td className="num">{usd(B.all_funds.expenditures.fy2026_budget)}</td><td className="num">{usd(B.all_funds.expenditures.fy2027_budget)}</td><td className="num small">{change(B.all_funds.expenditures.fy2026_budget, B.all_funds.expenditures.fy2027_budget)}</td></tr></tbody></table>
      <SourceNote><Src id="budget2027" page={5} label="Combined budget summary, FY2027 budget" />. Utility details (gas, water and wastewater, sanitation, central garage, storm water) are on pages 24 to 36 of the budget.</SourceNote></div>
    <CityLaw topics={['safety', 'utilities']} title="The rules for city services" />
  </>;
}

export function CityMoneyBva() {
  const p = palette();
  const [fy, setFy] = useState(LATEST.fy);
  const a = AUDITS.find((x) => x.fy === fy)!;
  const spend = a.spending.map((r) => ({ name: r.name, budget: r.final ?? 0, actual: r.actual, used: r.final ? Math.round((r.actual / r.final) * 100) : null }));
  const trend = AUDITS.map((x) => ({ year: `FY${x.fy}`, budgeted: x.totals.spending.final, actual: x.totals.spending.actual, used: Math.round((x.totals.spending.actual / x.totals.spending.final) * 100) }));
  const t = a.totals;
  return <>
    <Meta title="Murray city budget vs. actual" description={`The City of Murray's General Fund plan next to what actually happened, from the City's audits, FY${AUDITS[0].fy} to FY${LATEST.fy}.`} />
    <p className="lede">Each City audit prints the General Fund budget next to what actually happened. Here is that comparison for five years.</p>
    <div className="row" role="group" aria-label="Fiscal year">{AUDITS.map((x) => <button key={x.fy} className={`chip ${fy === x.fy ? 'active' : ''}`} aria-pressed={fy === x.fy} onClick={() => setFy(x.fy)}>FY{x.fy}</button>)}</div>
    <div className="grid cols-3" style={{ marginTop: 12 }}>
      <Stat label={`Final budget, FY${fy}`} value={compact(t.spending.final)} sub={`spending; the original plan was ${compact(t.spending.original)}`} />
      <Stat label="Actually spent" value={compact(t.spending.actual)} sub={`${Math.round((t.spending.actual / t.spending.final) * 100)}% of the final budget`} />
      <Stat label="Revenue that came in" value={compact(t.revenue.actual)} sub={`vs. ${compact(t.revenue.final)} expected in the final budget`} />
    </div>
    <Section title={`FY${fy}: plan vs. actual by area`} />
    <ChartFrame title="Final budget vs. actually spent" intro={'"Final budget" is the budget after the year\'s amendments, as printed in the audit.'} rows={spend} filename={`murray-budget-vs-actual-fy${fy}.csv`}
      columns={[{ key: 'name', label: 'Area' }, { key: 'budget', label: 'Final budget', num: true, format: (v) => usd(v as number) }, { key: 'actual', label: 'Actual', num: true, format: (v) => usd(v as number) }, { key: 'used', label: '% used', num: true, format: (v) => (v == null ? 'not budgeted' : `${v}%`) }]}
      footer={<><div className="row" style={{ marginTop: 10 }}>{spend.map((r) => <span key={r.name} className="chip">{r.name}<CityExplain name={r.name} kind="out" amounts={[{ label: `FY${fy} final budget`, value: usd(r.budget) }, { label: `FY${fy} actually spent`, value: usd(r.actual) }, { label: 'Share of plan used', value: r.used == null ? 'not budgeted' : `${r.used}%` }]} source={`City of Murray audit, FY${fy}, page ${a.page}.`} /></span>)}</div><SourceNote><Src id={a.source} page={a.page} label={`City audit, FY${fy}, General Fund budget and actual`} />.</SourceNote></>}>
      <ResponsiveContainer width="100%" height={spend.length * 46 + 40}>
        <BarChart data={spend} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 0 }}>
          <CartesianGrid stroke={p.line} strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" tickFormatter={compact} tick={{ fill: p.muted, fontSize: 12 }} /><YAxis type="category" dataKey="name" width={160} tick={{ fill: p.ink, fontSize: 12 }} />
          <Tooltip {...tooltipStyle()} formatter={(v) => usd(Number(v))} /><Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="budget" name="Final budget" fill={p.series[1]} radius={[0, 3, 3, 0]} /><Bar dataKey="actual" name="Actually spent" fill={p.series[0]} radius={[0, 3, 3, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
    <Section title={`FY${fy} revenue: expected vs. received`} />
    <div className="table-wrap card"><table className="data"><thead><tr><th>Revenue</th><th className="num">Original budget</th><th className="num">Final budget</th><th className="num">Actual</th><th className="num">Difference</th></tr></thead>
      <tbody>{a.revenue.map((r) => <tr key={r.name}><td>{r.name}<CityExplain name={r.name} kind="in" amounts={[{ label: `FY${fy} final budget`, value: r.final == null ? 'not budgeted' : usd(r.final) }, { label: `FY${fy} actual`, value: usd(r.actual) }]} source={`City of Murray audit, FY${fy}, page ${a.page}.`} /></td><td className="num">{r.original == null ? '' : usd(r.original)}</td><td className="num">{r.final == null ? '' : usd(r.final)}</td><td className="num">{usd(r.actual)}</td><td className="num">{usd(r.actual - (r.final ?? 0))}</td></tr>)}
        <tr className="total"><td>Total revenue</td><td className="num">{usd(t.revenue.original!)}</td><td className="num">{usd(t.revenue.final!)}</td><td className="num">{usd(t.revenue.actual)}</td><td className="num">{usd(t.revenue.actual - t.revenue.final!)}</td></tr></tbody></table>
      <SourceNote><Src id={a.source} page={a.page} label={`City audit, FY${fy}`} />. Grants budgeted for projects that ran late make up most gaps in a given year.</SourceNote></div>
    <div className="grid cols-2" style={{ marginTop: 16 }}>
      <div className="card"><h3>Fund balance</h3><p>The General Fund ended FY{fy} with {usd(t.ending_balance.actual)}. That year it {t.net_change.actual >= 0 ? 'added' : 'used'} {usd(Math.abs(t.net_change.actual))}, after {usd(Math.abs(t.transfers.actual))} in net transfers {t.transfers.actual >= 0 ? 'in from' : 'out to'} other funds.</p><SourceNote><Src id={a.source} page={a.page} /></SourceNote></div>
      <div className="card"><h3>Audit findings</h3><p>{a.findings}</p><p className="small muted">Auditor: {a.auditor}. Report dated {dateLong(a.report_date)}.</p><SourceNote><Src id={a.source} page={a.findings_page} /></SourceNote></div>
    </div>
    <Section title="Five-year trend" />
    <ChartFrame title={`General Fund final budget vs. actual spending, FY${AUDITS[0].fy} to FY${LATEST.fy}`} rows={trend} filename="murray-budget-vs-actual-trend.csv"
      columns={[{ key: 'year', label: 'Year' }, { key: 'budgeted', label: 'Final budget', num: true, format: (v) => usd(v as number) }, { key: 'actual', label: 'Actual', num: true, format: (v) => usd(v as number) }, { key: 'used', label: '% used', num: true, format: (v) => `${v}%` }]}>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={trend} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={p.line} strokeDasharray="3 3" vertical={false} /><XAxis dataKey="year" tick={{ fill: p.muted, fontSize: 12 }} /><YAxis tickFormatter={compact} tick={{ fill: p.muted, fontSize: 12 }} width={56} />
          <Tooltip {...tooltipStyle()} formatter={(v) => usd(Number(v))} /><Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="budgeted" name="Final budget" fill={p.series[1]} /><Bar dataKey="actual" name="Actually spent" fill={p.series[0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  </>;
}

type FlatLine = Line & { area: string; kind: 'Revenue' | 'Spending'; page: number; part?: string };
const LINES: FlatLine[] = [
  ...B.receipts.map((r) => ({ ...r, area: r.group, kind: 'Revenue' as const })),
  ...B.departments.flatMap((d) => (['personnel', 'operating', 'capital'] as const).flatMap((k) => (d[k]?.lines ?? []).map((l) => ({ ...l, area: `${d.name} department`, kind: 'Spending' as const, page: d.page, part: k as string })))),
  ...B.local_allocations.map((l) => ({ ...l, area: 'Local allocations', kind: 'Spending' as const })),
  ...B.special_expenditures.map((l) => ({ ...l, area: 'Special fund projects', kind: 'Spending' as const })),
];
const AREAS = ['All', ...new Set(LINES.map((l) => l.area))];
export function CityMoneyLines() {
  const [q, setQ] = useState(''); const [area, setArea] = useState('All'); const [pageNo, setPage] = useState(1);
  const rows = useMemo(() => LINES.filter((l) => (area === 'All' || l.area === area) && (!q || `${l.name} ${l.area}`.toLowerCase().includes(q.toLowerCase())) && (l.fy2025_actual || l.fy2026_budget || l.fy2027_budget)).sort((a, b) => b.fy2027_budget - a.fy2027_budget), [q, area]);
  const PER = 40; const pages = Math.ceil(rows.length / PER); const view = rows.slice((pageNo - 1) * PER, pageNo * PER);
  return <>
    <Meta title="Murray city budget line items" description="Search every City of Murray General Fund budget line for FY2027, with FY2026 and FY2025 for comparison." />
    <p className="lede">Every General Fund line in the FY2027 budget, {LINES.length} in all. Search by name (try "salaries", "paving", "insurance") or pick an area.</p>
    <div className="card">
      <input className="input" placeholder="Search city budget lines…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search city budget lines" />
      <div className="row" style={{ marginTop: 10 }}>{AREAS.map((a) => <button key={a} className={`chip ${area === a ? 'active' : ''}`} aria-pressed={area === a} onClick={() => { setArea(a); setPage(1); }}>{a}</button>)}</div>
      <div className="row" style={{ marginTop: 8 }}><span className="small muted">{rows.length} lines · FY2027 {usd(rows.reduce((s, l) => s + l.fy2027_budget, 0))}</span>
        <button className="btn small" style={{ marginLeft: 'auto' }} onClick={() => downloadCsv('murray-budget-lines-fy2027.csv', rows, ['name', 'area', 'kind', 'fy2025_actual', 'fy2026_budget', 'fy2027_budget', 'page'])}><Download size={14} /> CSV</button></div>
    </div>
    {rows.length === 0 ? <Empty>No city budget lines match. Try a broader search.</Empty> : <div className="table-wrap" style={{ marginTop: 12 }}>
      <table className="data"><thead><tr><th>Line</th><th>Area</th><th className="num">FY2025 actual*</th><th className="num">FY2026</th><th className="num">FY2027</th><th>Page</th></tr></thead>
        <tbody>{view.map((l, i) => <tr key={`${l.area}${l.name}${i}`}><td>{l.name}<CityExplain name={l.name} kind={l.kind === 'Revenue' ? 'in' : 'out'} term={l.part} amounts={three(l)} source={budgetSrc(l.page)} /> <span className={`badge ${l.kind === 'Revenue' ? 'ok' : ''}`}>{l.kind}</span></td><td className="small">{l.area}</td><td className="num">{usd(l.fy2025_actual)}</td><td className="num">{usd(l.fy2026_budget)}</td><td className="num">{usd(l.fy2027_budget)}</td><td className="small"><Ext href={pdf('budget2027', l.page)}>p. {l.page}</Ext></td></tr>)}</tbody></table></div>}
    <Pager page={pageNo} pages={pages} onChange={setPage} />
    <SourceNote><Src id="budget2027" />. *FY2025 actual as printed in the budget document. Utility fund lines (gas, water and wastewater, sanitation, garage, storm water) are on pages 24 to 36 and are not listed here yet.</SourceNote>
  </>;
}

export function CityMoneyGrants() {
  const sources = B.receipts.filter((r) => r.group === 'Special fund sources' && (r.fy2025_actual || r.fy2026_budget || r.fy2027_budget)).sort((a, b) => b.fy2027_budget - a.fy2027_budget);
  const uses = B.special_expenditures.filter((r) => r.fy2025_actual || r.fy2026_budget || r.fy2027_budget).sort((a, b) => b.fy2027_budget - a.fy2027_budget);
  return <>
    <Meta title="Murray city grants and projects" description="Grants, donations and special project spending in the City of Murray's FY2027 General Fund budget." />
    <p className="lede">Grants and one-time projects make the City's General Fund swing from year to year. These are the special fund lines in the FY2027 budget.</p>
    <div className="grid cols-2"><Stat label="Special fund sources, FY2027" value={compact(sources.reduce((s, r) => s + r.fy2027_budget, 0))} sub="grants, donations and project money" /><Stat label="Special project spending, FY2027" value={compact(uses.reduce((s, r) => s + r.fy2027_budget, 0))} sub="includes the local match the City pays" /></div>
    <Section title="Where the project money comes from" />
    <ThreeYearTable rows={sources} page={7} label="Grant or source" kind="in" />
    <Section title="What it pays for" />
    <ThreeYearTable rows={uses} page={8} label="Project" kind="out" />
    <div className="card city-callout"><h3>Budgeted is not received</h3><p>A grant in the budget is money the City expects. In FY{LATEST.fy} the final budget expected {usd(LATEST.revenue.find((r) => r.name === 'Grant funds received')?.final ?? 0)} in grants, and the audit shows {usd(LATEST.revenue.find((r) => r.name === 'Grant funds received')?.actual ?? 0)} came in. <Src id={LATEST.source} page={LATEST.page} label="FY2025 audit" /></p></div>
  </>;
}

export function CityMoneyDebt() {
  const p = palette(); const d = data.debt;
  const sched = d.schedule.map((r) => ({ years: r.years, city: r.gov_principal, utility: r.bus_principal }));
  return <>
    <Meta title="Murray city debt" description="What the City of Murray owed at June 30, 2025: fire station notes, water and sewer loans, and when they come due." />
    <p className="lede">What the City owed at June 30, {d.as_of.slice(0, 4)}, from the FY{LATEST.fy} audit. Most of it is low-interest state loans for the water and sewer system, repaid from utility bills.</p>
    <div className="grid cols-3">
      <Stat label="City government debt" value={compact(d.totals.governmental)} sub="fire stations and convention center" />
      <Stat label="Water and sewer loans" value={compact(d.totals.business)} sub="Kentucky Infrastructure Authority" />
      <Stat label="Interest still to pay" value={compact(d.totals.gov_interest + d.totals.bus_interest)} sub="over the life of all loans" />
    </div>
    <Section title="Each loan" />
    <div className="table-wrap card"><table className="data"><thead><tr><th>Loan</th><th>Terms</th><th className="num">Owed June 30, 2025</th><th className="num">Due within a year</th></tr></thead>
      <tbody>{[...d.governmental, ...d.business].map((l) => <tr key={l.name}><td>{l.name}<CityExplain name={l.name} kind="out" term={l.name.startsWith('KIA') ? 'kia' : 'fire station'} amounts={[{ label: 'Owed June 30, 2025', value: usd(l.balance) }, { label: 'Due within a year', value: usd(l.due_next_year) }, { label: 'Terms', value: l.terms }]} source={`City of Murray audit, FY${LATEST.fy}, pages 48 and 49.`} /></td><td className="small">{l.terms}</td><td className="num">{usd(l.balance)}</td><td className="num">{usd(l.due_next_year)}</td></tr>)}
        <tr className="total"><td>Total</td><td /><td className="num">{usd(d.totals.governmental + d.totals.business)}</td><td className="num">{usd([...d.governmental, ...d.business].reduce((s, l) => s + l.due_next_year, 0))}</td></tr></tbody></table>
      <SourceNote><Src id={d.source} page={48} label="FY2025 audit, long-term liabilities" /> and <Ext href={pdf(d.source, 49)}>page 49</Ext>.</SourceNote></div>
    <Section title="When it comes due" />
    <ChartFrame title="Principal due by fiscal year" intro="Years after 2030 are grouped the way the audit groups them." rows={sched} filename="murray-debt-schedule.csv"
      columns={[{ key: 'years', label: 'Fiscal years' }, { key: 'city', label: 'City government', num: true, format: (v) => usd(v as number) }, { key: 'utility', label: 'Water and sewer', num: true, format: (v) => usd(v as number) }]}
      footer={<SourceNote><Src id={d.source} page={49} label="FY2025 audit, debt service requirements" />.</SourceNote>}>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={sched} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={p.line} strokeDasharray="3 3" vertical={false} /><XAxis dataKey="years" tick={{ fill: p.muted, fontSize: 12 }} /><YAxis tickFormatter={compact} tick={{ fill: p.muted, fontSize: 12 }} width={56} />
          <Tooltip {...tooltipStyle()} formatter={(v) => usd(Number(v))} /><Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="city" name="City government" stackId="a" fill={p.series[2]} /><Bar dataKey="utility" name="Water and sewer" stackId="a" fill={p.series[0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
    <div className="grid cols-2" style={{ marginTop: 16 }}>
      <div className="card"><h3>Pension obligations</h3><p>The City's share of the state's County Employees Retirement System shortfall was {usd(d.pension.cers_nonhazardous)} for regular employees and {usd(d.pension.cers_hazardous)} for police and fire, plus {usd(d.pension.convention_center)} for the convention center. These are not loans, but they are long-term costs.</p><SourceNote><Src id={d.source} page={d.pension.page} /></SourceNote></div>
      <div className="card"><h3>Bonds the City issued for others</h3><p>The City has issued {usd(d.conduit.total)} in industrial revenue bonds for {d.conduit.items.map((c) => `${c.name} (${usd(c.amount)})`).join(' and ')}. Those borrowers repay them. The audit says they are not debts of the City.</p><SourceNote><Src id={d.source} page={d.conduit.page} /></SourceNote></div>
    </div>
    <CityLaw topics={['debt']} title="The rules for city debt" />
  </>;
}
