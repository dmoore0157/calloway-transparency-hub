export const SITE_NAME = 'Calloway County Transparency Hub';
export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const notIndexed = new Set(['ask', 'feedback', 'roads/report', 'decisions/who-represents-me']);
export const indexable = (route) => !notIndexed.has(route) && !/^(?:admin|feedback\/ideas|roads\/tickets|decisions\/members\/.+|leaders\/commitments)(?:\/|$)/.test(route);
export const routePath = (base, route) => base + (route ? route + '/' : '');
const absoluteHttp = (value) => {
  try { return /^https?:$/.test(new URL(value).protocol) ? value : null; } catch { return null; }
};
const link = (href, label) => (href?.startsWith('/') && !href.startsWith('//')) || absoluteHttp(href) ? `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>` : escapeHtml(label);

export function makeSeo({ route, origin, base, title, description, image, story, stories, details }) {
  const url = origin + routePath(base, route);
  const publicPage = indexable(route);
  const head = [
    publicPage ? `<link rel="canonical" href="${escapeHtml(url)}" />` : '<meta name="robots" content="noindex" />',
    ...(publicPage ? [`<meta property="og:url" content="${escapeHtml(url)}" />`] : []),
  ];
  const org = { '@id': origin + base + '#publisher', '@type': 'Organization', name: SITE_NAME, url: origin + base,
    description: 'An independent, nonpartisan civic information project. Not affiliated with Calloway County government.' };
  const website = { '@id': origin + base + '#website', '@type': 'WebSite', name: SITE_NAME, url: origin + base,
    inLanguage: 'en-US', publisher: { '@id': org['@id'] } };
  if (publicPage && (!route || route === 'records/about' || story)) {
    const graph = [org, website];
    if (story) {
      const source = absoluteHttp(story.source_url);
      graph.push({ '@type': 'WebPage', '@id': url + '#page', url, name: title, description, inLanguage: 'en-US',
        isPartOf: { '@id': website['@id'] }, ...(image ? { primaryImageOfPage: { '@type': 'ImageObject', url: image } } : {}),
        ...(source ? { citation: source } : {}) });
    }
    head.push(`<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>`);
  }
  if (!publicPage) return { head: head.join('\n'), body: '' };
  const nav = [['', 'Home'], ['money', 'Money'], ['decisions', 'Decisions'], ['roads', 'Roads'], ['leaders', 'Leaders'], ['records', 'Records'], ['city', 'Murray City'], ['brief', 'Local News']];
  const entries = (!route || route === 'brief') ? stories.slice(0, route ? 24 : 6) : [];
  const source = absoluteHttp(story?.source_url);
  const detail = details.get(route);
  const list = (items) => items.length ? `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>` : '';
  const sections = [
    story?.summary ? `<p>${escapeHtml(story.summary)}</p>` : '',
    source ? `<p>Original source: ${link(source, story.source || 'Original reporting')}</p>` : '',
    story?.record_url?.startsWith('/') && !story.record_url.startsWith('//') ? `<p>${link(base + story.record_url.slice(1), 'Related Hub record')}</p>` : '',
    detail ? list(detail.items.map((item) => escapeHtml(item))) + (detail.links ?? []).map(([href, label]) => `<p>${link(href, label)}</p>`).join('') : '',
    entries.length ? '<h2>Local reporting</h2>' + list(entries.map((s) => link(routePath(base, 'brief/story/' + s.id), s.title))) : '',
  ].join('\n');
  return { head: head.join('\n'), body: `<noscript><main class="page container"><h1>${escapeHtml(title)}</h1>${!story ? `<p>${escapeHtml(description)}</p>` : ''}${sections}<nav aria-label="Public Hub pages">${list(nav.map(([slug, label]) => link(routePath(base, slug), label)))}</nav><p>Enable JavaScript for interactive tools and live updates.</p></main></noscript>` };
}
