import { useEffect, useState, Fragment } from 'react';
import { Link } from 'react-router-dom';
import { Meta } from '../../components/Meta';
import { BriefSignup } from '../../components/BriefSignup';
import { supabase, backendReady } from '../../lib/supabase';
import './brief.css';

type Issue = { id: string; subject: string; frequency: string; sent_at: string; body: string; images: Record<string, string> };

const sentLabel = (iso: string) => new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'long', day: 'numeric', year: 'numeric' });
// Section labels in the email are lines written in capitals, like "ROAD REPORTS & RESPONSES".
const isHeading = (line: string) => line.length > 3 && line.length < 60 && /[A-Z]/.test(line) && line === line.toUpperCase() && !/^https?:/.test(line);
const titleCase = (line: string) => { const t = line.toLowerCase().replace(/\bcalloway\b/g, 'Calloway').replace(/\bfiscal court\b/g, 'Fiscal Court'); return t.charAt(0).toUpperCase() + t.slice(1); };

function Linked({ text }: { text: string }) {
  return <>{text.split(/(https:\/\/[^\s]+)/g).map((part, i) => part.startsWith('https://')
    ? <a key={i} href={part} target={part.startsWith('https://opencalloway.org') ? undefined : '_blank'} rel="noopener noreferrer">{part.replace(/^https:\/\/(www\.)?/, '').slice(0, 60)}{part.replace(/^https:\/\/(www\.)?/, '').length > 60 ? '…' : ''}</a>
    : <Fragment key={i}>{part}</Fragment>)}</>;
}

function IssueBody({ issue }: { issue: Issue }) {
  const blocks = issue.body.split(/\n{2,}/);
  return <div className="brief-issue-body">
    {issue.images.hero && <img src={issue.images.hero} alt="" className="brief-issue-art" loading="lazy" />}
    {blocks.map((block, i) => {
      const lines = block.split('\n');
      if (lines.length === 1 && isHeading(lines[0])) return <h3 key={i}>{titleCase(lines[0])}</h3>;
      const [first, ...rest] = lines;
      if (isHeading(first)) return <Fragment key={i}><h3>{titleCase(first)}</h3><p>{rest.map((l, j) => <Fragment key={j}>{j > 0 && <br />}<Linked text={l} /></Fragment>)}</p></Fragment>;
      return <p key={i}>{lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}<Linked text={l} /></Fragment>)}</p>;
    })}
    <p className="small muted">Images in the email are labeled AI illustrations. Road reply summaries are AI generated and labeled on each ticket. Official minutes are the authority for votes.</p>
  </div>;
}

export default function PastIssuesPage() {
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [open, setOpen] = useState(0);
  useEffect(() => {
    if (!backendReady) { setIssues([]); return; }
    supabase().rpc('brief_past_issues', { p_limit: 12 }).then(({ data }) => setIssues((data as Issue[] | null) ?? []), () => setIssues([]));
  }, []);
  const issue = issues?.[open];
  return <>
    <Meta title="Past issues of the Calloway Brief" description="Read recent issues of the Calloway Brief, the free weekly email about Calloway County government, roads and local news." />
    <div className="brief-head"><div><span className="kicker">The Calloway Brief · email newsletter</span><h1>Past issues</h1><p>This is what lands in your inbox every Monday. Every item links to the original record or reporting.</p></div><Link to="/brief/newsletter">Signup options →</Link></div>
    {issues === null && <p className="card">Loading past issues…</p>}
    {issues?.length === 0 && <p className="card">Past issues are not available right now. You can still <Link to="/brief/newsletter">sign up</Link>.</p>}
    {issues && issues.length > 1 && <div className="brief-categories" role="tablist" aria-label="Choose an issue">{issues.map((x, i) => <button key={x.id} className="chip" role="tab" aria-selected={open === i} aria-pressed={open === i} onClick={() => setOpen(i)}>{sentLabel(x.sent_at)}</button>)}</div>}
    {issue && <article className="card brief-issue"><span className="kicker">Sent {sentLabel(issue.sent_at)}</span><h2>{issue.subject}</h2><IssueBody issue={issue} /></article>}
    <BriefSignup onIssuesPage title="Like what you see? Get the next one">Every Monday: what the Fiscal Court did, road report updates and local news, with links to the sources.</BriefSignup>
  </>;
}
