import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Meta } from '../../components/Meta';
import { callFn, backendReady } from '../../lib/supabase';

const TOPICS = ['County','Schools','City','Roads','Weather'];
export default function NewsletterPage() {
  const [email, setEmail] = useState(''), [frequency, setFrequency] = useState('weekly'), [topics, setTopics] = useState(['County','Schools','City']);
  const [status, setStatus] = useState(''), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setStatus('');
    try { await callFn('brief-subscribe', { email, frequency, topics, website: (e.currentTarget.elements.namedItem('website') as HTMLInputElement)?.value }); setStatus('Check your inbox for a confirmation link. Your subscription starts after you confirm.'); setEmail(''); }
    catch (err) { setStatus(err instanceof Error ? err.message : 'Signup is temporarily unavailable.'); }
    finally { setBusy(false); }
  }
  return <><Meta title="Get the Calloway Brief" description="Sign up for a weekly or monthly sourced local civic newsletter." /><span className="kicker">The Calloway Brief</span><h1>A useful week, in one email.</h1><p className="lede">Local reporting, government meetings, records, and weather planning, with links to every source. Choose weekly or monthly. You can unsubscribe from any issue.</p><div className="card brief-newsletter-form"><form onSubmit={submit}><label htmlFor="brief-email">Email address</label><input id="brief-email" className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /><input name="website" type="text" tabIndex={-1} autoComplete="off" style={{ position: 'absolute', left: '-9999px' }} aria-hidden="true" /><fieldset><legend>How often?</legend>{['weekly','monthly'].map((f) => <label key={f}><input type="radio" name="frequency" checked={frequency === f} onChange={() => setFrequency(f)} />{f === 'weekly' ? 'Weekly' : 'Monthly'}</label>)}</fieldset><fieldset><legend>Topics you care about</legend>{TOPICS.map((t) => <label key={t}><input type="checkbox" checked={topics.includes(t)} onChange={() => setTopics((p) => p.includes(t) ? p.filter((x) => x !== t) : [...p, t])} />{t}</label>)}</fieldset><button className="btn primary" disabled={busy || !backendReady}>{busy ? 'Sending…' : 'Send confirmation link'}</button>{!backendReady && <p className="small muted">Signup is being connected. Check back soon.</p>}{status && <p role="status">{status}</p>}</form></div><p className="small muted">Open Calloway is independent and nonpartisan. We use your address only for this newsletter. Each story links to the original newsroom or public source. <Link to="/records/about">How the hub works</Link>.</p></>;
}
