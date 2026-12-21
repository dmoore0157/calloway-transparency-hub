import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { callFn, backendReady } from '../lib/supabase';
import { recall, remember } from '../lib/device';

const ALL_TOPICS = ['County', 'Schools', 'City', 'Roads', 'Weather'];

/** Inline Brief signup: one email field, weekly, all topics. Readers confirm by email before anything is sent.
 *  The heading and line change with the page so the offer matches what the reader is looking at. */
export function BriefSignup({ title = 'Get the week in one email', children, compact = false, onIssuesPage = false }: { title?: string; children?: ReactNode; compact?: boolean; onIssuesPage?: boolean }) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [already] = useState(() => recall<boolean>('brief:signedUp', false));
  if (already && !done) return null;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await callFn('brief-subscribe', { email, frequency: 'weekly', topics: ALL_TOPICS, website: (e.currentTarget.elements.namedItem('website') as HTMLInputElement)?.value });
      remember('brief:signedUp', true); setDone(true); setEmail('');
    } catch (err) { setError(err instanceof Error ? err.message : 'Signup is temporarily unavailable.'); }
    finally { setBusy(false); }
  }

  return <aside className={`card brief-inline${compact ? ' compact' : ''}`} aria-label="Sign up for the Calloway Brief">
    <span className="brief-inline-icon" aria-hidden="true"><Mail size={20} /></span>
    <div className="brief-inline-body">
      <strong>{done ? 'Check your inbox' : title}</strong>
      {done
        ? <p role="status">We sent a confirmation link. Your first Brief comes the Monday after you confirm.</p>
        : <>
          <p>{children ?? 'The Calloway Brief comes every Monday: Fiscal Court actions and votes, road reports and local news, each linked to the original record.'} Free. Unsubscribe anytime.</p>
          <form onSubmit={submit} className="brief-inline-form">
            <label htmlFor={id} className="sr-only">Email address</label>
            <input id={id} className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            <input name="website" type="text" tabIndex={-1} autoComplete="off" style={{ position: 'absolute', left: '-9999px' }} aria-hidden="true" />
            <button className="btn primary" disabled={busy || !backendReady}>{busy ? 'Sending…' : 'Sign me up'}</button>
          </form>
          {error && <p role="alert" className="small">{error}</p>}
          <p className="small muted brief-inline-links">{!onIssuesPage && <><Link to="/brief/issues">See a past issue</Link> · </>}<Link to="/brief/newsletter">Monthly or pick topics</Link></p>
        </>}
    </div>
  </aside>;
}
