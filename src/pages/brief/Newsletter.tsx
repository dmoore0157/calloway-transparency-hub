import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MailCheck, MailX } from 'lucide-react';
import { Meta } from '../../components/Meta';
import { callFn, backendReady } from '../../lib/supabase';
import { suggestEmail } from '../../lib/emailHint';
import './brief.css';

const TOPICS = ['County', 'Schools', 'City', 'Roads', 'Weather'];
const results = {
  confirmed: { title: 'You’re on the list.', copy: 'Your email is confirmed. Look for the next Calloway Brief in your inbox.', icon: MailCheck },
  unsubscribed: { title: 'You’re unsubscribed.', copy: 'You won’t receive future issues of the Calloway Brief.', icon: MailX },
  unavailable: { title: 'That link is unavailable.', copy: 'It may have already been used. If you still need help, try signing up again or contact us through Feedback.', icon: MailX },
  invalid: { title: 'That link is incomplete.', copy: 'Please open the full link from your email or request a new one.', icon: MailX },
} as const;

export default function NewsletterPage() {
  const [params, setParams] = useSearchParams();
  const result = params.get('result');
  const unsubscribeToken = params.get('unsubscribe');
  const resultInfo = result && Object.prototype.hasOwnProperty.call(results, result) ? results[result as keyof typeof results] : null;
  const [email, setEmail] = useState('');
  const [frequency, setFrequency] = useState('weekly');
  const [topics, setTopics] = useState(['County', 'Schools', 'City']);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const hint = suggestEmail(email);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setStatus('');
    try {
      await callFn('brief-subscribe', { email, frequency, topics, website: (e.currentTarget.elements.namedItem('website') as HTMLInputElement)?.value });
      setStatus('Check your inbox for a confirmation link, and your spam folder if it is not there in a few minutes. Your subscription starts after you confirm.'); setEmail('');
    } catch (err) { setStatus(err instanceof Error ? err.message : 'Signup is temporarily unavailable.'); }
    finally { setBusy(false); }
  }

  async function unsubscribe() {
    if (!unsubscribeToken) return;
    setBusy(true); setStatus('');
    try {
      await callFn('brief-subscribe', { action: 'unsubscribe', token: unsubscribeToken });
      setParams({ result: 'unsubscribed' }, { replace: true });
    } catch (err) { setStatus(err instanceof Error ? err.message : 'Please try again later.'); }
    finally { setBusy(false); }
  }

  if (resultInfo) {
    const Icon = resultInfo.icon;
    return <><Meta title={resultInfo.title} description={resultInfo.copy} /><section className="card brief-subscription-state" role="status"><span className="brief-state-icon"><Icon size={30} /></span><span className="kicker">The Calloway Brief · email newsletter</span><h1>{resultInfo.title}</h1><p className="lede">{resultInfo.copy}</p><div className="row"><Link to="/brief" className="btn primary">Explore Local News</Link><Link to="/brief/newsletter" className="btn">Newsletter signup</Link></div></section></>;
  }

  if (unsubscribeToken) {
    return <><Meta title="Unsubscribe from the Calloway Brief" description="Confirm whether you want to stop receiving the newsletter." /><section className="card brief-subscription-state"><span className="brief-state-icon"><MailX size={30} /></span><span className="kicker">The Calloway Brief · email newsletter</span><h1>Stop the emails?</h1><p className="lede">Confirm below to unsubscribe. No more weekly or monthly issues will be sent to this address.</p><div className="row"><button className="btn primary" onClick={unsubscribe} disabled={busy}>{busy ? 'Unsubscribing…' : 'Yes, unsubscribe'}</button><Link to="/brief" className="btn">Keep my subscription</Link></div>{status && <p role="alert">{status}</p>}</section></>;
  }

  return <><Meta title="Get the Calloway Brief" description="Sign up for a weekly or monthly sourced local civic newsletter." /><span className="kicker">The Calloway Brief · email newsletter</span><h1>A useful week, in one email.</h1><p className="lede">Local reporting, road-ticket updates, government meeting actions and votes, and weather planning, with links to the sources. Choose weekly or monthly. You can unsubscribe from any issue. <Link to="/brief/issues">See a past issue</Link>.</p><div className="card brief-newsletter-form"><form onSubmit={submit}><label htmlFor="brief-email">Email address</label><input id="brief-email" className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />{hint && <p className="small brief-email-hint" role="status">Did you mean <button type="button" onClick={() => setEmail(hint)}>{hint}</button>?</p>}<input name="website" type="text" tabIndex={-1} autoComplete="off" style={{ position: 'absolute', left: '-9999px' }} aria-hidden="true" /><fieldset><legend>How often?</legend>{['weekly','monthly'].map((f) => <label key={f}><input type="radio" name="frequency" checked={frequency === f} onChange={() => setFrequency(f)} />{f === 'weekly' ? 'Weekly' : 'Monthly'}</label>)}</fieldset><fieldset><legend>Topics you care about</legend>{TOPICS.map((t) => <label key={t}><input type="checkbox" checked={topics.includes(t)} onChange={() => setTopics((p) => p.includes(t) ? p.filter((x) => x !== t) : [...p, t])} />{t}</label>)}</fieldset><button className="btn primary" disabled={busy || !backendReady}>{busy ? 'Sending…' : 'Send confirmation link'}</button>{!backendReady && <p className="small muted">Signup is being connected. Check back soon.</p>}{status && <p role="status">{status}</p>}</form></div><p className="small muted">The Calloway County Transparency Hub is independent and nonpartisan. We use your address only for this newsletter. A signup that is never confirmed is deleted within 30 days. Each story links to the original newsroom or public source. <Link to="/records/about">How the hub works</Link>.</p></>;
}
