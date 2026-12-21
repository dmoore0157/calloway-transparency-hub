import { ExplainButton } from '../../components/Explain';
import { Ext } from '../../components/ui';
import glossary from '../../../data/city/glossary.json';
import lawData from '../../../data/city/law.json';

/** City explainers and state law. City notes come from data/city/glossary.json only, never the county glossary. */
type CityTerm = (typeof glossary.terms)[number];
export type LawTopic = keyof typeof lawData.topics;
type LawSection = (typeof lawData.topics)[LawTopic]['sections'][number];
const SECTIONS = new Map<string, LawSection>(Object.values(lawData.topics).flatMap((t) => t.sections.map((s) => [s.cite, s] as const)));
const BADGES = { in: ['in'], out: ['cat'], fund: ['fund', 'cat'] } as const;
export type ExplainKind = keyof typeof BADGES;

/** First matching term of the right kind (revenue, spending or fund), or an exact alias when `key` is given. */
export function cityTerm(name: string, kind: ExplainKind, key?: string): CityTerm | undefined {
  if (key) return glossary.terms.find((t) => t.aliases.includes(key));
  const lower = name.toLowerCase();
  for (const badge of BADGES[kind]) {
    const hit = glossary.terms.find((t) => t.badge === badge && t.aliases.some((a) => lower.includes(a)));
    if (hit) return hit;
  }
  return undefined;
}

function LawLinks({ cites }: { cites: string[] }) {
  const rows = cites.map((c) => SECTIONS.get(c)).filter((s): s is LawSection => !!s);
  if (!rows.length) return null;
  return <div style={{ marginTop: 12 }}><h4>State law</h4>{rows.map((s) => <p key={s.cite} className="small" style={{ margin: '0 0 8px' }}><span className="badge brand">KRS {s.cite}</span> {s.why} <Ext href={s.url}>Read the statute</Ext></p>)}</div>;
}

export function CityExplain({ name, kind, term, amounts, source }: { name: string; kind: ExplainKind; term?: string; amounts?: { label: string; value: string }[]; source?: string }) {
  const t = cityTerm(name, kind, term);
  return <ExplainButton title={name} lookup={false} def={t ? { badge: t.badge, what: t.what, why: t.why } : undefined} amounts={amounts} source={source} extra={t?.law.length ? <LawLinks cites={t.law} /> : undefined} />;
}

/** "The rules" card: the state statutes that govern a city body, with a plain-English line for each. */
export function CityLaw({ topics, title = 'The rules: Kentucky law' }: { topics: LawTopic[]; title?: string }) {
  return <section className="card city-law" aria-label={title}>
    <h2>{title}</h2>
    {topics.map((k) => { const t = lawData.topics[k]; return <div key={k} className="city-law-topic">
      <h3>{t.title}</h3><p className="small muted">{t.intro}</p>
      <ul>{t.sections.map((s) => <li key={s.cite}><Ext href={s.url}>KRS {s.cite}</Ext> <span className="small muted">{s.title}</span><br /><span>{s.why}</span></li>)}</ul>
    </div>; })}
    <p className="small muted">Plain-English summaries written by the hub. The statute text is the law and controls if the two differ. Links open the Kentucky General Assembly's official copy. City ordinances can add rules of their own.</p>
  </section>;
}
