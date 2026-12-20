import { Link } from 'react-router-dom';
import { Heart, ExternalLink } from 'lucide-react';
import { Meta } from '../../components/Meta';
import { Section } from '../../components/ui';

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

    <Section title="What it pays for" />
    <div className="card small">
      <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7 }}>
        <li>The opencalloway.org and opencalloway.com web addresses.</li>
        <li>The database that holds road reports, meetings, the Brief and alerts.</li>
        <li>The AI that answers questions in Ask the records and drafts summaries for editors to check.</li>
        <li>Sending the Calloway Brief by email.</li>
        <li>Copies of public records, and phone apps if the hub is put in the app stores.</li>
      </ul>
    </div>

    <Section title="What it doesn't buy" />
    <div className="card small">
      <p>Support doesn't change what the hub publishes, how it's worded, what's corrected, or what order things appear in. Every official and candidate is covered under the same rules whether or not anyone connected to them has given.</p>
      <p>There are no ads, no sponsored posts and no paid placement. Givers get nothing on the hub that other readers don't.</p>
      <p style={{ margin: 0 }}>The hub doesn't accept gifts from candidates for county or city office, their campaign committees, or county or city government.</p>
    </div>

    <Section title="The fine print" />
    <div className="card small">
      <p>Gifts are received by Cited Digital LLC, the publisher's single-member company, which also does marketing work for local businesses and organizations. The hub is not a nonprofit, so gifts are <strong>not tax-deductible</strong>.</p>
      <p>Stripe handles the payment. The publisher sees your name, email and amount, never your full card number, and never names givers on the hub. See <Link to="/records/about#giving">how giver information is handled</Link>.</p>
      <p>Once a year the hub will publish the total it received and what that money was spent on. It won't name individual givers.</p>
      <p style={{ margin: 0 }}>Questions? Use the <Link to="/feedback">Feedback</Link> page. See also <Link to="/records/about">who runs the hub and how it works</Link>.</p>
    </div>
  </>;
}
