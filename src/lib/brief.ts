import { supabase, backendReady } from './supabase';

export type Story = { id: string; category: string; title: string; published_at: string; source: string; source_url: string; summary: string; image_url: string | null; image_credit: string | null; record_url?: string | null; featured: boolean; priority: number };

// A reviewed launch set. All publisher links go to the original reporting; the images are labeled illustrations.
export const launchStories: Story[] = [
  { id: 'seek-funding', category: 'Schools', title: 'Both Calloway school systems face lower projected state funding', published_at: '2026-10-27', source: 'WKMS', source_url: 'https://www.wkms.org/education/2026-10-27/analysis-finds-seek-formula-funding-is-expected-to-go-down-at-nearly-all-ky-school-districts', summary: 'Preliminary SEEK estimates show projected reductions for Calloway County Schools and Murray Independent. The final state amounts are still to come.', image_url: 'schools-illustration.webp', image_credit: 'AI editorial illustration', featured: true, priority: 1 },
  { id: 'election-2026', category: 'County', title: 'Calloway County 2026 general election results', published_at: '2026-11-03', source: 'WKMS election tracker', source_url: 'https://www.wkms.org/interactives-tools/2026-11-03/2026-general-election-results-calloway-county', summary: 'Review the county results in WKMS’s election tracker, then explore offices and leaders in the hub.', image_url: 'election-illustration.webp', image_credit: 'AI editorial illustration', record_url: '/leaders/elections/2026-general', featured: true, priority: 2 },
  { id: 'candidate-interviews', category: 'County', title: 'Hear from the county judge executive candidates', published_at: '2026-10-13', source: 'WKMS', source_url: 'https://www.wkms.org/government-politics/2026-10-13/2026-calloway-county-judge-executive-general-election', summary: 'Interviews with the candidates remain useful context for following their statements after the election.', image_url: 'candidates-illustration.webp', image_credit: 'AI editorial illustration', featured: true, priority: 3 },
  { id: 'parks-2026', category: 'County', title: 'County commits $45,000 to parks through December', published_at: '2026-06-24', source: 'The Murray Sentinel', source_url: 'https://themurraysentinel.org/imes-commits-45000-to-parks-through-december/', summary: 'Background reporting on a county commitment to parks funding through 2026.', image_url: 'parks-illustration.webp', image_credit: 'AI editorial illustration', featured: false, priority: 9 },
  { id: 'city-budget-2026', category: 'City', title: 'Murray City Council adopts budget and other ordinances', published_at: '2026-06-15', source: 'The Murray Sentinel', source_url: 'https://themurraysentinel.org/murray-city-council-passes-budget-other-ordinances/', summary: 'The city budget vote and related ordinances, reported by The Murray Sentinel.', image_url: 'city-budget-illustration.webp', image_credit: 'AI editorial illustration', featured: false, priority: 9 },
];

export const recentCutoff = () => { const d = new Date(); d.setMonth(d.getMonth() - 3); return d.toISOString().slice(0, 10); };
export const recentStories = (stories: Story[]) => stories.filter((s) => s.published_at >= recentCutoff()).sort((a, b) => b.published_at.localeCompare(a.published_at) || a.priority - b.priority || a.title.localeCompare(b.title));
export const archivedStories = (stories: Story[]) => stories.filter((s) => s.published_at < recentCutoff()).sort((a, b) => b.published_at.localeCompare(a.published_at));
export const fallbackStoryImage = (s: Story) => {
  const topic = `${s.category} ${s.title}`.toLowerCase();
  const name = /school|education|university|student/.test(topic) ? 'schools-illustration.webp'
    : /election|candidate|vote|ballot/.test(topic) ? 'election-illustration.webp'
    : /park|recreation/.test(topic) ? 'parks-illustration.webp'
    : 'city-budget-illustration.webp';
  return `${import.meta.env.BASE_URL}brief/${name}`;
};
export const storyImage = (s: Story) => {
  const image = s.image_url;
  // The editor may store the full production URL for this bundled illustration.
  // Serve the same asset locally in previews so CSP and asset checks behave as in production.
  if (image === 'https://opencalloway.org/brief/opossum-editorial-illustration.png') {
    return `${import.meta.env.BASE_URL}brief/opossum-editorial-illustration.png`;
  }
  return image?.startsWith('http') ? image : image ? `${import.meta.env.BASE_URL}brief/${image}` : fallbackStoryImage(s);
};
export const storyImageCredit = (s: Story) => s.image_url ? (s.image_credit || 'Editorial image') : 'Generic topic illustration';

export async function loadStories(): Promise<Story[]> {
  if (!backendReady) return launchStories;
  const { data, error } = await supabase().schema('hub').from('brief_stories').select('id,category,title,published_at,source,source_url,summary,image_url,image_credit,record_url,featured,priority').eq('status', 'published').order('published_at', { ascending: false }).limit(150);
  if (error) return launchStories; // The migration may not be applied on an existing deployment yet.
  return (data ?? []) as Story[];
}
