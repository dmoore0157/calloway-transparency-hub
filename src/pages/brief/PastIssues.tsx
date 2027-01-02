import { issueShareLinks } from '../../../supabase/functions/_shared/brief-links.mjs';
import { useEffect, useState, Fragment } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Meta } from '../../components/Meta';
import { BriefSignup } from '../../components/BriefSignup';
import { ShareButton } from '../../components/ui';
import { supabase, backendReady } from '../../lib/supabase';
import './brief.css';

type Issue = { id: string; subject: string; frequency: string; sent_at: string; body: string; images: Record<string, any> };

const sentLabel = (iso: string) => new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'long', day: 'numeric', year: 'numeric' });
// Section labels in the email are lines written in capitals, like "ROAD REPORTS & RESPONSES".
const isHeading = (line: string) => line.length > 3 && line.length < 60 && /[A-Z]/.test(line) && line === line.toUpperCase() && !/^https?:/.test(line);
const titleCase = (line: string) => { const t = line.toLowerCase().replace(/\bcalloway\b/g, 'Calloway').replace(/\bfiscal court\b/g, 'Fiscal Court'); return t.charAt(0).toUpperCase() + t.slice(1); };

function Linked({ text }: { text: string }) {
  return <>{text.split(/(https:\/\/[^\s]+)/g).map((part, i) => part.startsWith('https://')
    ? <a key={i} href={part} target={part.startsWith('https://opencalloway.org') ? undefined : '_blank'} rel="noopener noreferrer">{part.replace(/^https:\/\/(www\.)?/, '').slice(0, 60)}{part.replace(/^https:\/\/(www\.)?/, '').length > 60 ? '…' : ''}</a>
    : <Fragment key={i}>{part}</Fragment>)}</>;
}


const specialPhotos: Record<string, { alt: string; caption: string }> = {
  hero: { alt: 'An illuminated snowman and colorful float in the Murray Christmas parade.', caption: 'The Light Up Murray Christmas Parade' },
  family: { alt: 'David Moore’s family gathered around a Christmas tree, including his grandfather, Papa Aubrey.', caption: 'A Christmas we’ll always treasure. With love, in memory of Papa Aubrey.' },
  parade_start: { alt: 'Participants carrying the Rotary Light Up Murray Christmas Parade banner.', caption: 'The parade begins' },
  firetruck: { alt: 'A decorated fire truck with a glowing green wreath and parade spectators.', caption: 'Christmas lights on Main Street' },
  daughter: { alt: 'David’s daughter in a festive red outfit with a giant candy prop beside a decorated parade float.', caption: 'My daughter, ready for the Christmas parade a few years ago. A memory I will always cherish.' },
};
function SpecialBody({ issue }: { issue: Issue }) {
  const blocks = issueShareLinks(issue.body, 'https://opencalloway.org/brief/issues/?issue=' + encodeURIComponent(issue.id)).split(/\n{2,}/);
  return <div className="brief-special">
    <div className="brief-special-subtitle">FROM THE HEART OF OUR COMMUNITY</div>
    <div className="brief-special-title">Merry Christmas,<br />Calloway County</div>
    <div className="brief-special-byline">A personal letter from David Moore</div>
    {blocks.map((block, i) => {
      const m=block.match(/^\[photo:([a-z_]+)\]$/);
      if(m) {
        const photo=specialPhotos[m[1]], url=issue.images[m[1]];
        return photo && typeof url==='string' && url.startsWith('https://') ? <figure className={m[1]==='family'?'brief-special-family':''} key={i}><img src={url} alt={photo.alt} loading="lazy" /><figcaption>{photo.caption}</figcaption>{m[1]==='family'&&<small>Family photo from a few years ago · gently retouched</small>}</figure> : null;
      }
      if (block === 'IN LOVING MEMORY' || block === 'CHRISTMAS PARADE MEMORIES, THEN AND NOW' || block === 'A SEASON OF GIVING') return <h3 className="brief-special-label" key={i}>{block}</h3>;
      if(block==='Help keep the Hub free in 2027 and beyond') return <h3 className="brief-special-give" key={i}>{block}</h3>;
      if(block.startsWith('Support the Hub: ')) return <p key={i}><a className="brief-special-button" href="/support/">Support the Hub →</a></p>;
      if(block.startsWith('Gifts are received by Cited Digital LLC')) return <small key={i}>{block}</small>;
      if(block==='Merry Christmas, from my family to yours.') return <p className="brief-special-sign" key={i}>{block}</p>;
      return <p key={i}>{block.split('\n').map((line,j)=><Fragment key={j}>{j>0&&<br/>}<Linked text={line}/></Fragment>)}</p>;
    })}
  </div>;
}

function ArchiveFigure({url,alt,caption,compact=false}: {url:unknown;alt:string;caption:string;compact?:boolean}) {
  if(typeof url!=='string'||!url.startsWith('https://'))return null;
  return <figure style={{margin:'18px 0'}}><img src={url} alt={alt} loading="lazy" className="brief-issue-art" style={compact?{maxWidth:160}:undefined} /><figcaption className="small muted">{caption}</figcaption></figure>;
}
function IssueBody({ issue }: { issue: Issue }) {
  if (issue.frequency === 'special') return <SpecialBody issue={issue} />;
  const blocks = issueShareLinks(issue.body, 'https://opencalloway.org/brief/issues/?issue=' + encodeURIComponent(issue.id)).split(/\n{2,}/);
  return <div className="brief-issue-body">
    {issue.images.hero && <ArchiveFigure url={issue.images.hero} alt={issue.images.hero_alt||"Editorial illustration"} caption={issue.images.hero_caption||"AI editorial illustration · symbolic"} />}
    {blocks.map((block, i) => {
      const lines = block.split('\n');
      if (lines.length === 1 && isHeading(lines[0])) return <Fragment key={i}><h3>{titleCase(lines[0])}</h3>{/FUNDING/.test(lines[0])&&<ArchiveFigure url={issue.images.funding_image} compact={issue.images.funding_image_kind==='thermometer'} alt="Hub funding thermometer" caption="Reconciled earned funding: net direct contributions and merchandise proceeds" />}{/^ROAD REPORT/.test(lines[0])&&<ArchiveFigure url={issue.images.roads} alt={issue.images.roads_alt||"Road records illustration"} caption={issue.images.roads_caption||"AI editorial illustration · symbolic"} />}{/^FISCAL COURT/.test(lines[0])&&<ArchiveFigure url={issue.images.meetings} alt="Meeting records illustration" caption="AI editorial illustration · symbolic" />}</Fragment>;
      const [first, ...rest] = lines;
      if (isHeading(first)) return <Fragment key={i}><h3>{titleCase(first)}</h3><p>{rest.map((l, j) => <Fragment key={j}>{j > 0 && <br />}<Linked text={l} /></Fragment>)}</p></Fragment>;
      return <Fragment key={i}>{(Array.isArray(issue.images.figures)?issue.images.figures:[]).filter((f:any)=>typeof f.anchor==='string'&&block.startsWith(f.anchor)).map((f:any,j:number)=><ArchiveFigure key={j} url={f.url} alt={f.alt} caption={f.caption} />)}<p>{lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}<Linked text={l} /></Fragment>)}</p></Fragment>;
    })}
    <p className="small muted">Editorial illustrations are labeled; resident-submitted and official artwork have separate captions. Road reply summaries are AI generated and labeled on each ticket. Official minutes are the authority for votes.</p>
  </div>;
}

export default function PastIssuesPage() {
  const { id: routeId } = useParams();
  const [params] = useSearchParams();
  const id = routeId ?? params.get('issue') ?? undefined;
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
    <Meta title={issue?.subject ?? 'Past issues of the Calloway Brief'} description={issue?.frequency === 'special' ? 'A personal Christmas letter from David Moore, remembering family and celebrating our neighbors.' : issue ? `Read the ${sentLabel(issue.sent_at)} Calloway Brief: local news, decisions and road updates with original sources.` : 'Read recent issues of the Calloway Brief, the free weekly email about Calloway County government, roads and local news.'} />
    <div className="brief-head"><div><span className="kicker">The Calloway Brief · email newsletter</span><h1>{id ? 'The Calloway Brief' : 'Past issues'}</h1><p>{issue?.frequency==='special' ? 'A special edition of the Calloway Brief.' : 'This is what lands in your inbox every Monday. Every item links to the original record or reporting.'}</p></div><Link to="/brief/newsletter">Signup options →</Link></div>
    {id && <p><Link to="/brief/issues">← All recent issues</Link></p>}
    {!id && issues === null && <p className="card">Loading past issues…</p>}
    {!id && issues?.length === 0 && <p className="card">Past issues are not available right now. You can still <Link to="/brief/newsletter">sign up</Link>.</p>}
    {!id && issues && issues.length > 1 && <nav className="brief-categories" aria-label="Choose an issue">{issues.map((x) => <Link key={x.id} className="chip" to={`/brief/issues/${x.id}`}>{sentLabel(x.sent_at)}{x.frequency==='special' ? ' · Special edition' : ''}</Link>)}</nav>}
    {id && !issue && <p className="card">{loadedId !== id ? 'Loading issue…' : 'This sent issue is not available. Browse the recent issues instead.'}</p>}
    {issue && <article className="card brief-issue"><div className="row between"><span className="kicker">Sent {sentLabel(issue.sent_at)}</span><ShareButton title={`${issue.subject} | Calloway County Transparency Hub`} text={issue.frequency==='special' ? 'A personal Christmas letter to Calloway County.' : `Read the ${sentLabel(issue.sent_at)} Calloway Brief, with links to the original sources.`} url={`/brief/issues/${issue.id}/`} /></div><h2>{issue.subject}</h2><IssueBody issue={issue} />{!id && <Link className="btn small" to={`/brief/issues/${issue.id}`}>Open this issue →</Link>}</article>}
    <BriefSignup onIssuesPage title="Like what you see? Get the next one">Every Monday: what the Fiscal Court did, road report updates and local news, with links to the sources.</BriefSignup>
  </>;
}

