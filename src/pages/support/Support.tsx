import { Link } from 'react-router-dom';
import { Heart, ExternalLink } from 'lucide-react';
import { Meta } from '../../components/Meta';
import { Section } from '../../components/ui';
import giving from '../../../data/giving.json';

type Report = { year: number; quarter?: number; received: number; fees: number; refunds?: number; net_merchandise_proceeds?: number; merchandise_cash_received?: number; merchandise_pending_payout?: number; givers?: number; spent: { item: string; amount: number }[]; note?: string };
const reports = (giving.reports as Report[]).slice().sort((a, b) => b.year - a.year || (b.quarter ?? 5) - (a.quarter ?? 5));
const reportName = (r: Report) => r.quarter ? `${['January to March', 'April to June', 'July to September', 'October to December'][r.quarter - 1]} ${r.year}` : String(r.year);
const usd = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const usdShort = (n: number) => Number.isInteger(n) ? usd(n).slice(0, -3) : usd(n);
const longDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
const { budget, progress } = giving;
const [firstGoal, ...nextGoals] = giving.goals as { item: string; amount: number; note?: string }[];
const cents = (amount: number) => Math.round(amount * 100);
const earnedCents = cents(progress.net_direct_contributions) + cents(progress.net_merchandise_proceeds);
const totalEarned = earnedCents / 100;
const firstGoalEarned = Math.max(0, earnedCents - cents(progress.allocated_to_prior_goals)) / 100;
const pct = (amount: number, goal: number) => Math.max(0, Math.min(100, amount / goal * 100));
const annualPct = pct(totalEarned, budget.total);
const goalPct = pct(firstGoalEarned, firstGoal.amount);
const pctLabel = (value: number) => value.toFixed(1).replace(/\.0$/, '');

/**
 * Stripe-hosted Payment Links and the customer-portal login page (live mode, "Calloway County Transparency Hub"
 * Stripe account). The hub never sees card details and needs no Stripe keys. Leave `once` empty to show
 * "not open yet" instead of buttons.
 */
export const GIVING = {
  once: 'https://donate.stripe.com/fZufZh3vzbq03EY3696Zy00',
  monthly: [
    { label: '$5 a month', url: 'https://buy.stripe.com/aFa4gzfeh0Lm2AUcGJ6Zy01' },
    { label: '$10 a month', url: 'https://buy.stripe.com/fZubJ16HL3XyejC3696Zy02' },
    { label: '$25 a month', url: 'https://buy.stripe.com/fZu3cvd690Lm6RafSV6Zy03' },
  ],
  manage: 'https://billing.stripe.com/p/login/fZufZh3vzbq03EY3696Zy00',
};

/** /support: optional support for running costs. Nothing on the hub is locked behind it. */
export default function Support() {
  return <>
    <Meta title="Support the hub" description="The Calloway County Transparency Hub is free for everyone. Optional support pays for its running costs and buys no say over what it publishes." />
    <span className="kicker">Optional · everything stays free</span>
    <h1>Support the hub.</h1>
    <p className="lede">Every page, alert, download and answer on the hub is free and stays free, with no account and no ads. If the hub is useful to you, you can help pay what it costs to run.</p>

    <div className="card" style={{ borderLeft: '4px solid var(--amber)' }}>
      {GIVING.once
        ? <>
          <p>Gifts are handled by Stripe on its own secure page. The hub never sees your card number.</p>
          <p><a className="btn primary" href={GIVING.once} target="_blank" rel="noopener noreferrer"><Heart size={16} /> Give once, any amount <ExternalLink size={14} /></a></p>
          {GIVING.monthly.some((m) => m.url) && <>
            <p className="small" style={{ marginBottom: 6 }}>Or give every month:</p>
            <p style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {GIVING.monthly.filter((m) => m.url).map((m) => <a key={m.url} className="btn" href={m.url} target="_blank" rel="noopener noreferrer">{m.label}</a>)}
            </p>
          </>}
          {GIVING.manage && <p className="small" style={{ margin: 0 }}>Already give monthly? <a href={GIVING.manage} target="_blank" rel="noopener noreferrer">Manage your monthly gift</a> to change your card or cancel. You sign in with your email; no account or password.</p>}
        </>
        : <p style={{ margin: 0 }}><Heart size={16} /> Online giving isn't open yet. This page will have a button when it is.</p>}
    </div>

    <Section title={`The ${budget.year} goal`} />
    <div className="card" id="goal">
      <p>Running Open Calloway in {budget.year} is estimated to cost <strong>{usdShort(budget.total)}</strong>. That's about 46 people giving $10 a month, after Stripe's fees. Every line is <a href="#budget">listed below</a>, including what's still an estimate.</p>
      <div className="grid cols-3" style={{ gap: 10, margin: '18px 0' }}>
        <div><span className="small muted">Net direct contributions</span><div style={{ fontSize: '1.3rem', fontWeight: 700 }}>{usd(progress.net_direct_contributions)}</div></div>
        <div><span className="small muted">Net merchandise proceeds</span><div style={{ fontSize: '1.3rem', fontWeight: 700 }}>{usd(progress.net_merchandise_proceeds)}</div></div>
        <div><span className="small muted">Combined funding earned</span><div style={{ fontSize: '1.3rem', fontWeight: 700 }}>{usd(totalEarned)}</div></div>
      </div>
      <p style={{ marginBottom: 6 }}><strong>Annual goal: {usd(totalEarned)} of {usdShort(budget.total)}</strong> ({pctLabel(annualPct)}%)</p>
      <div role="progressbar" aria-label="Progress toward the annual funding goal" aria-valuemin={0} aria-valuemax={budget.total} aria-valuenow={Math.max(0, Math.min(totalEarned, budget.total))} aria-valuetext={`${usd(totalEarned)} earned toward ${usdShort(budget.total)}`} style={{ height: 14, borderRadius: 999, background: 'var(--surface-2)', border: '1px solid var(--line)', overflow: 'hidden' }}>
        <div style={{ width: `${annualPct}%`, height: '100%', background: 'var(--amber)' }} />
      </div>
      <p style={{ margin: '18px 0 6px' }}><strong>First goal: {firstGoal.item}, {usdShort(firstGoal.amount)}.</strong> {firstGoal.note}</p>
      <div role="progressbar" aria-label={`Progress toward the first goal, ${firstGoal.item}`} aria-valuemin={0} aria-valuemax={firstGoal.amount} aria-valuenow={Math.min(firstGoalEarned, firstGoal.amount)} aria-valuetext={`${usd(firstGoalEarned)} of ${usdShort(firstGoal.amount)}`} style={{ height: 14, borderRadius: 999, background: 'var(--surface-2)', border: '1px solid var(--line)', overflow: 'hidden' }}>
        <div style={{ width: `${goalPct}%`, height: '100%', background: 'var(--amber)' }} />
      </div>
      <p className="small" style={{ marginTop: 6 }}><strong>{usd(firstGoalEarned)} of {usdShort(firstGoal.amount)}</strong> ({pctLabel(goalPct)}%) as of {longDate(progress.as_of)}.</p>
      <p className="small">Direct contributions exclude payment fees, refunds and publisher test payments. Merchandise proceeds are after recorded product, shipping, fees, taxes charged to the publisher, refunds and other known costs; unallocated overhead is not yet deducted. {progress.publisher_merchandise_proceeds > 0 && <>Includes {usd(progress.publisher_merchandise_proceeds)} in proceeds from publisher purchases. </>}{progress.merchandise_pending_payout > 0 && <><strong>{usd(progress.merchandise_pending_payout)} of merchandise proceeds is pending payout and not yet cash received.</strong> </>}Totals reflect reconciled snapshots and are adjusted for new costs and refunds. Payout transfers are not counted again.</p>
      <p><Link className="btn" to="/shop/">Shop merchandise</Link></p>
      <p className="small" style={{ margin: 0 }}>Next: {nextGoals.map((g) => `${g.item} (${usdShort(g.amount)})`).join(', then ')}. Everything on the hub stays free either way.</p>
    </div>

    <Section title="Other ways to help" />
    <div className="card small">
      <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7 }}>
        <li>Tell a neighbor, or share a page that helped you. Every record page has a share button.</li>
        <li>Post or hand out the <a href="/print/hub-flyer.pdf" target="_blank" rel="noopener">printable flyer (PDF, letter size)</a>. Its codes open the hub and this page. There's also a <a href="/print/hub-flyer.png" target="_blank" rel="noopener">picture version</a> for social media, and a <a href="/print/brief-flyer.pdf" target="_blank" rel="noopener">version whose code signs people up for the Brief</a>.</li>
        <li>Sign up for <Link to="/brief/newsletter">the Calloway Brief</Link> and forward it.</li>
        <li>Spot an error? <Link to="/feedback">Tell the hub</Link> so it can be checked and corrected.</li>
      </ul>
    </div>

    <Section title="What it pays for" />
    <div className="card small" id="budget">
      <p>This is the estimated budget for {budget.year}. These are plans, not bills. What was actually received and spent is reported every quarter in <a href="#report">Money in and money out</a>.</p>
      <table className="data" style={{ width: '100%' }}>
        <thead><tr><th>Cost and how it was figured</th><th className="num">{budget.year}</th></tr></thead>
        <tbody>
          {budget.lines.map((l) => <tr key={l.item}><td style={{ whiteSpace: 'normal' }}><strong>{l.item}</strong><br /><span className="muted">{l.basis}</span></td><td className="num">{usd(l.amount)}</td></tr>)}
          <tr><td><strong>Estimated total</strong></td><td className="num"><strong>{usd(budget.total)}</strong></td></tr>
        </tbody>
      </table>
    </div>

    <Section title="Money in and money out" />
    <div className="card small" id="report">
      {reports.length === 0
        ? <p style={{ margin: 0 }}>Online giving opened on {longDate(giving.opened)}. The first report, with direct contributions, payment fees, net merchandise proceeds and what the money paid for, will be posted here in {giving.next_report}, then after each quarter. Individual givers are never named.</p>
        : reports.map((r) => {
          const spent = r.spent.reduce((t, x) => t + x.amount, 0);
          const carry = r.received - r.fees - (r.refunds ?? 0) + (r.merchandise_cash_received ?? 0) - spent;
          return <div key={reportName(r)} style={{ marginBottom: 14 }}>
            <strong>{reportName(r)}</strong>
            <table className="data" style={{ marginTop: 6, width: "100%" }}><tbody>
              <tr><td>Received from readers{r.givers ? ` (${r.givers} givers)` : ''}</td><td style={{ textAlign: 'right' }}>{usd(r.received)}</td></tr>
              <tr><td>Stripe's payment fees</td><td style={{ textAlign: 'right' }}>−{usd(r.fees)}</td></tr>
              {!!r.refunds && <tr><td>Direct contribution refunds</td><td style={{ textAlign: 'right' }}>−{usd(r.refunds)}</td></tr>}
              {r.net_merchandise_proceeds !== undefined && <tr><td>Net merchandise proceeds earned (informational)</td><td style={{ textAlign: 'right' }}>{usd(r.net_merchandise_proceeds)}</td></tr>}
              {r.merchandise_cash_received !== undefined && <tr><td>Merchandise proceeds paid out (cash received)</td><td style={{ textAlign: 'right' }}>{usd(r.merchandise_cash_received)}</td></tr>}
              {!!r.merchandise_pending_payout && <tr><td>Merchandise proceeds pending payout at period end (informational)</td><td style={{ textAlign: 'right' }}>{usd(r.merchandise_pending_payout)}</td></tr>}
              {r.spent.map((x) => <tr key={x.item}><td>{x.item}</td><td style={{ textAlign: 'right' }}>−{usd(x.amount)}</td></tr>)}
              <tr><td><strong>{carry >= 0 ? 'Left over, carried forward' : 'Paid by the publisher'}</strong></td><td style={{ textAlign: 'right' }}><strong>{usd(Math.abs(carry))}</strong></td></tr>
            </tbody></table>
            {r.note && <p style={{ margin: '6px 0 0' }}>{r.note}</p>}
          </div>;
        })}
    </div>

    <Section title="What it doesn't buy" />
    <div className="card small">
      <p>Support doesn't change what the hub publishes, how it's worded, what's corrected, or what order things appear in. Every official and candidate is covered under the same rules whether or not anyone connected to them has given.</p>
      <p>There are no ads, no sponsored posts and no paid placement. Givers get nothing on the hub that other readers don't.</p>
      <p style={{ margin: 0 }}>The hub doesn't accept gifts from candidates for county or city office, their campaign committees, or county or city government.</p>
    </div>

    <Section title="The fine print" />
    <div className="card small">
      <p>Gifts are received by Cited Digital LLC, the publisher's single-member company, which also does marketing work for local businesses and organizations. The hub is not a nonprofit, so gifts are <strong>not tax-deductible</strong>. The {budget.year} budget sets money aside to apply for nonprofit status. Until that is approved, nothing about how gifts are treated changes.</p>
      <p>Stripe handles the payment. The publisher sees your name, email and amount, never your full card number, and never names givers on the hub. See <Link to="/records/about#giving">how giver information is handled</Link>.</p>
      <p>Every quarter the hub publishes the total it received and what that money was spent on, in <a href="#report">Money in and money out</a> above. It won't name individual givers.</p>
      <p style={{ margin: 0 }}>Questions? Use the <Link to="/feedback">Feedback</Link> page. See also <Link to="/records/about">who runs the hub and how it works</Link>.</p>
    </div>
  </>;
}
