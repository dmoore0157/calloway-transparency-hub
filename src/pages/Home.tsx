import { Link } from 'react-router-dom';
import { ArrowRight, ChevronRight, Sparkles } from 'lucide-react';
import { Meta } from '../components/Meta';
import { ShopLaunchBanner } from '../components/ShopLaunchBanner';
import { SearchBox } from '../components/Search';
import { DOORS } from '../components/Shell';
import { Building2 } from 'lucide-react';
import { Hero, Section, Stat } from '../components/ui';
import { overview, meetings, motions, memberById } from '../lib/data';
import { usd, dateLong } from '../lib/format';
import { recordedVotes } from '../lib/analytics';
import { LiveTicketsStrip } from './roads/LiveTicketsStrip';
import { ElectionStrip } from './leaders/Leaders';
import Weather from './brief/Weather';
import { TopStories, WeekPlanner, StoryCard, NewsletterSignup, useBriefStories } from './brief/Brief';
import { recentStories } from '../lib/brief';
import { useState } from 'react';

const QUESTIONS: [string, string][] = [
  ['How much did the county spend last year?', '/money'],
  ['What did the Fiscal Court decide at its last meeting?', '/decisions/meetings'],
  ['How did my magistrate vote?', '/decisions/members'],
  ['Where does my property tax go?', '/money/where-it-goes'],
  ['How do I report a pothole or washout?', '/roads/report'],
  ['Who won the 2026 county elections?', '/leaders/elections'],
  ['Which promises have officials kept?', '/leaders/promises'],
];

export default function Home() {
  const { stories, loading: storiesLoading } = useBriefStories();
  const [saved, setSaved] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('brief:saved') ?? '[]'); } catch { return []; } });
  const toggle = (id: string) => setSaved((prev) => { const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]; localStorage.setItem('brief:saved', JSON.stringify(next)); return next; });
  const last = meetings[0];
  const lastMotions = motions.filter((m) => m.meeting_id === last.id && !m.is_routine);
  const split = recordedVotes().length;
  return (
    <>
      <Meta title="" description="Calloway County, Kentucky's budget, spending, Fiscal Court votes, road requests, and public records in plain English." />
      <div className="brief-head"><div><span className="kicker">Calloway County Transparency Hub · your daily starting point</span><h1>Good morning, Calloway.</h1><p>Forecast first. Then the stories and dates that shape your day.</p></div><span className="small muted">{new Date().toLocaleDateString('en-US', { timeZone: 'America/Chicago', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · CT</span></div>
      <Weather />
      <div className="brief-head"><div><h2>Top stories</h2><p>Important recent coverage, linked to the original publisher.</p></div><Link to="/brief">All recent stories →</Link></div>
      <TopStories stories={stories} loading={storiesLoading} />
      <ShopLaunchBanner />
      <section className="jurisdiction-picker" aria-labelledby="explore-title">
        <h2 id="explore-title">Find your government</h2>
        <p className="small muted">Choose the office responsible, then explore its money, meetings and original records.</p>
        <div className="grid cols-2">
          <div className="card"><span className="eyebrow">Fiscal Court</span><h3>Calloway County</h3><p>County budgets, magistrates, roads and decisions.</p><div className="row"><Link to="/county" className="btn primary">Explore County</Link><Link to="/decisions/meetings">Meetings</Link><Link to="/money">Money</Link></div></div>
          <div className="card"><span className="eyebrow">City Hall</span><h3>City of Murray</h3><p>City finances, council, planning and services.</p><div className="row"><Link to="/city" className="btn primary">Explore Murray</Link><Link to="/city/decisions">Meetings</Link><Link to="/city/money">Money</Link></div></div>
        </div>
      </section>
      <WeekPlanner />
      <div className="brief-head"><div><h2>Latest local reporting</h2><p>Last three months. Older items have a separate searchable archive.</p></div><Link to="/brief">Search stories →</Link></div>
      <div className="brief-grid">{recentStories(stories).map((s) => <StoryCard key={s.id} story={s} saved={saved.includes(s.id)} toggle={toggle} />)}</div>
      <NewsletterSignup />
      <Hero heading="h2" pill="Calloway County, Kentucky" title={<>No spin.<br />Just the <span className="hl">records.</span></>}
        lede="An independent, nonpartisan hub built from the county's own records: budgets, audits and Fiscal Court minutes. Every number links to its source. Nothing is published that can't be checked."
        aside={<div className="hero-stats two">
          <Stat label={`General Fund spending, FY${overview.stats.latestFY}`} value={usd(overview.stats.latestSpend, { compact: true })} sub={`${overview.stats.latestYoY > 0 ? '+' : ''}${overview.stats.latestYoY}% vs. the year before`} />
          <Stat label="Per resident" value={usd(overview.stats.latestPerRes)} sub={`General Fund ÷ ${overview.population.toLocaleString()} residents`} />
          <Stat label="Motions tracked" value={motions.length.toLocaleString()} sub={`${meetings.length} meetings since Nov 2021`} />
          <Stat label="Recorded or split votes" value={split} sub="Every other motion passed by voice, all ayes" />
        </div>}>
        <div style={{ maxWidth: 620, marginTop: 14 }}><SearchBox big /></div>
        <div className="row" style={{ marginTop: 12 }}>
          <Link to="/ask" className="btn primary"><Sparkles size={16} /> Ask the records</Link>
          <Link to="/roads/report" className="btn secondary">Report a road problem</Link>
        </div>
      </Hero>

      <Section title="The chapters" />
      <div className="doors">
        {DOORS.map((d, i) => <Link key={d.to} to={d.to} className="door"><span className="dot" /><span className="num">{String(i + 1).padStart(2, '0')}</span><span><span className="label">{d.chapter}</span><span className="blurb">{d.blurb}</span></span><ArrowRight size={18} className="arrow" /></Link>)}
        <Link to="/city" className="door"><span className="dot" /><span className="num"><Building2 size={22} /></span><span><span className="label">Murray City</span><span className="blurb">City budget, council, boards, planning and original records</span></span><ArrowRight size={18} className="arrow" /></Link>
        <Link to="/feedback" className="door"><span className="dot" /><span className="num">→</span><span><span className="label">Feedback</span><span className="blurb">Suggest a feature, request a dataset or report an error</span></span><ArrowRight size={18} className="arrow" /></Link>
      </div>

      <Section title="Start with a question" />
      <div className="grid cols-2">
        {QUESTIONS.map(([q, to]) => <Link key={q} to={to} className="question"><span>{q}</span><ChevronRight size={18} /></Link>)}
      </div>

      <Section title={`Last Fiscal Court meeting · ${dateLong(last.date)}`} action={<Link to={`/decisions/meetings/${last.id}`} className="small">Full meeting ›</Link>} />
      <div className="card accent">
        <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6, fontSize: 14 }}>{last.summary.slice(0, 5).map((b, i) => <li key={i}>{b}</li>)}</ul>
        <p className="small muted" style={{ margin: '10px 0 0' }}>{lastMotions.length} substantive motions{lastMotions.length ? `, moved most often by ${topMover(lastMotions.map((m) => m.mover))}` : ''}. <a href={last.minutes_url} target="_blank" rel="noopener noreferrer">Official minutes (PDF)</a></p>
      </div>

      <Section title="Leadership is changing" action={<Link to="/leaders" className="small">All leaders ›</Link>} />
      <ElectionStrip />

      <LiveTicketsStrip />

      <div className="card brand" style={{ marginTop: 24 }}>
        <h2 className="heading-compact">How this is built</h2>
        <p className="small" style={{ margin: 0 }}>Figures come from independent state audits (FY2018 to FY2021) and the county's own filings to the Kentucky Department for Local Government (FY2022 to FY2025), always labeled and never blended. The <Link to="/records/audits">state audits</Link> of FY2018 to FY2025 and every finding are summarized on their own page. Motions and votes are compiled from the official minutes and link to each PDF. Road tickets and ideas are submitted by residents and moderated before photos appear. <Link to="/records/about">Read the methodology</Link>.</p>
      </div>
    </>
  );
}

function topMover(ids: (string | null)[]) {
  const c: Record<string, number> = {}; for (const i of ids) if (i) c[i] = (c[i] ?? 0) + 1;
  const top = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; return top ? memberById[top[0]].full_name : 'the court';
}
