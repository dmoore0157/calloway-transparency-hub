import { Link } from 'react-router-dom';
import { Heart, ExternalLink } from 'lucide-react';
import { Meta } from '../../components/Meta';
import { Section } from '../../components/ui';

/**
 * Where gifts go. A Stripe Payment Link (or any hosted checkout) — the hub itself never sees card details.
 * Leave empty to show "not open yet" instead of a button.
 */
export const SUPPORT_URL = '';

/** /support: optional support for running costs. Nothing on the hub is locked behind it. */
export default function Support() {
  return <>
    <Meta title="Support the hub" description="The Calloway County Transparency Hub is free for everyone. Optional support pays for its running costs and buys no say over what it publishes." />
    <span className="kicker">Optional · everything stays free</span>
    <h1>Support the hub.</h1>
    <p className="lede">Every page, alert, download and answer on the hub is free and stays free, with no account and no ads. If the hub is useful to you, you can help pay what it costs to run.</p>

    <div className="card" style={{ borderLeft: '4px solid var(--amber)' }}>
      {SUPPORT_URL
        ? <>
          <p>Gifts are handled by Stripe on its own secure page. The hub never sees your card number.</p>
          <a className="btn primary" href={SUPPORT_URL} target="_blank" rel="noopener noreferrer"><Heart size={16} /> Give online <ExternalLink size={14} /></a>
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
      <p>The hub is published by an individual, not a nonprofit, so gifts are <strong>not tax-deductible</strong>.</p>
      <p>Once a year the hub will publish the total it received and what that money was spent on. It won't name individual givers.</p>
      <p style={{ margin: 0 }}>Questions? Use the <Link to="/feedback">Feedback</Link> page. See also <Link to="/records/about">who runs the hub and how it works</Link>.</p>
    </div>
  </>;
}
