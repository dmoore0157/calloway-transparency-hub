import { trackTool } from '../../lib/track';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bookmark, CalendarPlus, ChevronLeft, ChevronRight, ExternalLink, Pause, Play } from 'lucide-react';
import { calendarEvents, dayOf, downloadIcs, KINDS, timeLabel, todayCentral } from '../../lib/calendar';
import { archivedStories, fallbackStoryImage, loadStories, recentStories, storyImage, storyImageCredit, type Story } from '../../lib/brief';
import { BriefSignup } from '../../components/BriefSignup';
import { Meta } from '../../components/Meta';
import { ShareButton } from '../../components/ui';
import './brief.css';
import { SupportNote } from '../../components/SupportNote';

const savedKey = 'brief:saved';
function savedInitial(): string[] { try { return JSON.parse(localStorage.getItem(savedKey) ?? '[]'); } catch { return []; } }
export function useBriefStories() {
  const [stories, setStories] = useState<Story[] | null>(null);
  useEffect(() => {
    let active = true;
    loadStories().then((rows) => { if (active) setStories(rows); })
      .catch(() => { if (active) setStories([]); });
    return () => { active = false; };
  }, []);
  return { stories: stories ?? [], loading: stories === null };
}
function dateLabel(s: string) { return new Date(s + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
function storyShareUrl(s: Story) { return `/brief/story/${encodeURIComponent(s.id)}`; }
function useSaved() {
  const [saved, setSaved] = useState(savedInitial);
  function toggle(id: string) { setSaved((prev) => { const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]; localStorage.setItem(savedKey, JSON.stringify(next)); return next; }); }
  return { saved, toggle };
}
// Generic illustrations are decorative beside the source and story text. Describe known
// story-specific artwork rather than guessing what unreviewed images depict.
function storyAlt(image: string) {
  if (image.endsWith('/brief/opossum-editorial-illustration.png')) {
    return 'Illustration of an opossum on a woodland branch overlooking a town, with a checklist in the background.';
  }
  return '';
}
function useTopicIllustration(image: HTMLImageElement, story: Story) {
  const fallback = fallbackStoryImage(story);
  if (image.getAttribute('src') !== fallback) {
    image.alt = '';
    image.src = fallback;
  }
}
export function StoryCard({ story: s, saved, toggle, targeted = false, heading: Heading = 'h3' }: { story: Story; saved: boolean; toggle: (id: string) => void; targeted?: boolean; heading?: 'h2' | 'h3' }) {
  const image = storyImage(s);
  return <article id={`story-${s.id}`} className={`card brief-story${targeted ? ' brief-story-target' : ''}`}><a href={s.source_url} target="_blank" rel="noopener noreferrer" aria-label={`Read original reporting: ${s.title}`}><img src={image} alt={storyAlt(image)} loading="lazy" onError={(e) => useTopicIllustration(e.currentTarget, s)} /><span className="brief-image-label">{storyImageCredit(s)}</span></a><div className="brief-story-body"><div className="small muted">{s.category} · {s.source} · {dateLabel(s.published_at)}</div><Heading className="brief-story-title">{s.title}</Heading><p>{s.summary}</p><div className="brief-story-actions"><a href={s.source_url} target="_blank" rel="noopener noreferrer" className="btn small">Original source <ExternalLink size={13} /></a>{s.record_url && <Link to={s.record_url} className="btn small">Hub record</Link>}<button type="button" className="btn small" aria-pressed={saved} onClick={() => { if (!saved) trackTool('story_save'); toggle(s.id); }}><Bookmark size={13} fill={saved ? 'currentColor' : 'none'} /> {saved ? 'Saved' : 'Save'}</button><ShareButton title={`${s.title} | Calloway County Transparency Hub`} text={`Read the local summary and original ${s.source} reporting on the Calloway County Transparency Hub.`} url={storyShareUrl(s)} /></div><span className="brief-credit">{storyImageCredit(s)}; not a scene from the article</span></div></article>;
}
export function TopStories({ stories, loading }: { stories: Story[]; loading: boolean }) {
  const items = recentStories(stories).filter((s) => s.featured);
  const [index, setIndex] = useState(0), [playing, setPlaying] = useState(true);
  useEffect(() => { if (!playing || items.length < 2) return; const t = window.setInterval(() => setIndex((i) => (i + 1) % items.length), 6500); return () => clearInterval(t); }, [playing, items.length]);
  useEffect(() => { if (index >= items.length) setIndex(0); }, [index, items.length]);
  // Reserve the same footprint as the active slide while the public story list loads.
  if (loading) return <div className="brief-carousel" role="status" aria-busy="true">
    <div className="brief-carousel-link" /><div className="brief-carousel-controls brief-carousel-placeholder" />
    <span className="sr-only">Loading top stories…</span>
  </div>;
  if (!items.length) return <p className="card">No featured stories are currently verified. Browse the <Link to="/brief">recent reporting</Link>.</p>;
  const s = items[index] ?? items[0];
  const image = storyImage(s);
  return <div className="brief-carousel" aria-label="Top local stories"><a href={s.source_url} target="_blank" rel="noopener noreferrer" className="brief-carousel-link"><img key={s.id} src={image} alt={storyAlt(image)} loading="eager" fetchPriority={index === 0 ? 'high' : 'auto'} onError={(e) => useTopicIllustration(e.currentTarget, s)} /><span className="brief-carousel-shade" /><span className="brief-carousel-copy"><small>{s.category} · {s.source} · {dateLabel(s.published_at)}</small><strong>{s.title}</strong><span>{s.summary}</span><em>Read original reporting ↗</em></span></a><span className="brief-carousel-credit">{storyImageCredit(s)}</span><div className="brief-carousel-controls"><button aria-label="Previous story" onClick={() => setIndex((index + items.length - 1) % items.length)}><ChevronLeft size={20} /></button><span>{items.map((item, i) => <button key={item.id} aria-label={`Show story ${i + 1}: ${item.title}`} aria-current={index === i ? 'true' : undefined} onClick={() => setIndex(i)} className="brief-dot" />)}</span><button aria-label={playing ? 'Pause carousel' : 'Play carousel'} onClick={() => setPlaying(!playing)}>{playing ? <Pause size={17} /> : <Play size={17} />}</button><button aria-label="Next story" onClick={() => setIndex((index + 1) % items.length)}><ChevronRight size={20} /></button><ShareButton title={`${s.title} | Calloway County Transparency Hub`} text={`Read the local summary and original ${s.source} reporting on the Calloway County Transparency Hub.`} url={storyShareUrl(s)} /></div></div>;
}
export function WeekPlanner() {
  const today = todayCentral();
  const end = new Date(today + 'T12:00:00Z'); end.setUTCDate(end.getUTCDate() + 7);
  const coming = calendarEvents.filter((e) => dayOf(e.start) >= today && dayOf(e.start) <= end.toISOString().slice(0, 10)).slice(0, 12);
  const [picked, setPicked] = useState(0);
  const selected = coming[picked] ?? coming[0];
  return <section className="brief-planner"><div className="brief-head"><div><h2>Plan your week</h2><p>Public meetings and community dates, linked to their original notices.</p></div><Link to="/decisions/calendar">Full calendar →</Link></div>{coming.length ? <><div className="brief-event-strip">{coming.map((e, i) => <button key={e.id} onClick={() => setPicked(i)} aria-pressed={selected?.id === e.id}><small>{new Date(dayOf(e.start) + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short' })}</small><strong>{Number(dayOf(e.start).slice(8))}</strong><span>{e.title}</span></button>)}</div><div className="card brief-event-detail"><div className="small muted">{KINDS[selected.kind].label} · {dateLabel(dayOf(selected.start))} · {timeLabel(selected)}</div><h3>{selected.title}</h3><p>{selected.location}{selected.description ? ` · ${selected.description}` : ''}</p><div className="row"><a href={selected.source_url} target="_blank" rel="noopener noreferrer" className="btn small">Official/source notice <ExternalLink size={13} /></a><button className="btn small" onClick={() => downloadIcs([selected], 'calloway-event.ics')}><CalendarPlus size={14} /> Add to calendar</button>{selected.meeting_id && <Link to={`/decisions/meetings/${selected.meeting_id}`} className="btn small">Minutes and votes</Link>}</div></div></> : <div className="card"><p>No upcoming dates are currently listed for this week. Check the <Link to="/decisions/calendar">full calendar</Link>.</p></div>}</section>;
}
export function NewsletterSignup() {
  return <BriefSignup title="A useful week, in one email">Every Monday: what the Fiscal Court did and how it was decided, road report updates and local news, each linked to the original source.</BriefSignup>;
}
export function SharedStoryPage() {
  const { id } = useParams();
  const { stories } = useBriefStories();
  const { saved, toggle } = useSaved();
  const story = stories.find((s) => s.id === id);
  return <><Meta title={story?.title ?? 'Local News story'} description={story?.summary ?? 'Sourced local civic reporting from the Calloway County Transparency Hub.'} /><div className="brief-head"><div><span className="kicker">Calloway County Transparency Hub · Local News</span><h1>{story?.title ?? 'Local News story'}</h1><p>Our summary links to the original publisher so you can check the reporting.</p></div><Link to="/brief">All Local News →</Link></div>{story ? <div className="brief-shared-story"><StoryCard story={story} saved={saved.includes(story.id)} toggle={toggle} heading="h2" /></div> : <p className="card">Loading this story… If it is no longer available, browse <Link to="/brief">Local News</Link>.</p>}<NewsletterSignup /></>;
}
export default function BriefPage() {
  const { stories } = useBriefStories(); const { saved, toggle } = useSaved();
  const [q, setQ] = useState(''), [category, setCategory] = useState('All'), [archiveOpen, setArchiveOpen] = useState(false), [savedOnly, setSavedOnly] = useState(false);
  const recent = recentStories(stories).filter((s) => (category === 'All' || s.category === category) && (!savedOnly || saved.includes(s.id)) && (s.title + s.summary + s.source).toLowerCase().includes(q.toLowerCase()));
  const archived = archivedStories(stories).filter((s) => (s.title + s.summary + s.source + s.category).toLowerCase().includes(q.toLowerCase()));
  const cats = ['All', ...new Set(recentStories(stories).map((s) => s.category))];
  return <><Meta title="Local News" description="Recent, sourced local civic reporting and a searchable archive for Calloway County." /><div className="brief-head"><div><span className="kicker">Reporting and public sources</span><h1>Local News</h1><p>Recent civic reporting from local newsrooms, with dates and links to the original publisher. Illustrations are labeled.</p></div></div><div className="card row between" style={{marginBottom:18,alignItems:'center',gap:12}}><div><strong>The Calloway Brief</strong><p className="small muted" style={{margin:"4px 0 0"}}>Read the latest full newsletter, including funding and road updates.</p></div><Link className="btn primary" to="/brief/issues/">Read the latest edition →</Link></div><div className="brief-filter"><label htmlFor="brief-search">Search stories</label><input id="brief-search" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search reporting…" /><button className="btn small" aria-pressed={savedOnly} onClick={() => setSavedOnly(!savedOnly)}>Saved ({saved.length})</button></div><div className="brief-categories">{cats.map((c) => <button key={c} className="chip" aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</button>)}</div><h2 className="sr-only">Recent stories</h2><p className="small muted">{recent.length} recent stories · Published within the last three months</p><div className="brief-grid">{recent.map((s) => <StoryCard key={s.id} story={s} saved={saved.includes(s.id)} toggle={toggle} />)}</div>{!recent.length && <p className="card">No matching recent stories. Try another search or the archive.</p>}<section className="brief-archive"><div className="brief-head"><div><h2>Older stories</h2><p>Search older coverage separately from today’s feed.</p></div><button className="btn small" aria-expanded={archiveOpen} onClick={() => setArchiveOpen(!archiveOpen)}>{archiveOpen ? 'Hide archive' : 'Search archive'}</button></div>{archiveOpen && <><p className="small muted">{archived.length} matching older stories</p><div className="brief-grid">{archived.map((s) => <StoryCard key={s.id} story={s} saved={saved.includes(s.id)} toggle={toggle} />)}</div>{!archived.length && <p>No matching archive stories.</p>}</>}</section><NewsletterSignup /><SupportNote title="Keep Local News and the Brief free">The summaries, the archive and the weekly email are free, with no ads and no paywall. Readers cover the running costs.</SupportNote></>;
}

