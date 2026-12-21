import { useEffect, useState, Fragment } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Meta } from '../../components/Meta';
import { BriefSignup } from '../../components/BriefSignup';
import { ShareButton } from '../../components/ui';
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
  const { id } = useParams();
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [selected, setSelected] = useState<Issue | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  useEffect(() => {
    if (!backendReady) { setIssues([]); return; }
    supabase().rpc('brief_past_issues', { p_limit: 12 }).then(({ data }) => setIssues((data as Issue[] | null) ?? []), () => setIssues([]));
  }, []);
  useEffect(() => {
    if (!id || !backendReady || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id)) { setSelected(null); setLoadedId(id ?? null); return; }
    let active = true;
    setSelected(null);
    setLoadedId(null);
    supabase().rpc('brief_issue_by_id', { p_id: id }).then(({ data }) => {
      if (active) { setSelected((data as Issue[] | null)?.[0] ?? null); setLoadedId(id); }
    }, () => { if (active) { setSelected(null); setLoadedId(id); } });
    return () => { active = false; };
  }, [id]);
  const issue = id ? (selected?.id === id ? selected : null) : issues?.[0];
  return <>
    <Meta title={issue?.subject ?? 'Past issues of the Calloway Brief'} description={issue ? `Read the ${sentLabel(issue.sent_at)} Calloway Brief: local news, decisions and road updates with original sources.` : 'Read recent issues of the Calloway Brief, the free weekly email about Calloway County government, roads and local news.'} />
    <div className="brief-head"><div><span className="kicker">The Calloway Brief · email newsletter</span><h1>{id ? 'The Calloway Brief' : 'Past issues'}</h1><p>This is what lands in your inbox every Monday. Every item links to the original record or reporting.</p></div><Link to="/brief/newsletter">Signup options →</Link></div>
    {id && <p><Link to="/brief/issues">← All recent issues</Link></p>}
    {!id && issues === null && <p className="card">Loading past issues…</p>}
    {!id && issues?.length === 0 && <p className="card">Past issues are not available right now. You can still <Link to="/brief/newsletter">sign up</Link>.</p>}
    {!id && issues && issues.length > 1 && <nav className="brief-categories" aria-label="Choose an issue">{issues.map((x) => <Link key={x.id} className="chip" to={`/brief/issues/${x.id}`}>{sentLabel(x.sent_at)}</Link>)}</nav>}
    {id && !issue && <p className="card">{loadedId !== id ? 'Loading issue…' : 'This sent issue is not available. Browse the recent issues instead.'}</p>}
    {issue && <article className="card brief-issue"><div className="row between"><span className="kicker">Sent {sentLabel(issue.sent_at)}</span><ShareButton title={`${issue.subject} | Calloway County Transparency Hub`} text={`Read the ${sentLabel(issue.sent_at)} Calloway Brief, with links to the original sources.`} url={`/brief/issues/${issue.id}/`} /></div><h2>{issue.subject}</h2><IssueBody issue={issue} />{!id && <Link className="btn small" to={`/brief/issues/${issue.id}`}>Open this issue →</Link>}</article>}
    <BriefSignup onIssuesPage title="Like what you see? Get the next one">Every Monday: what the Fiscal Court did, road report updates and local news, with links to the sources.</BriefSignup>
  </>;
}
