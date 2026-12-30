export const AUDIENCES = ['announcements','weather','news','calendar','calendar_reminders','meetings','minutes','brief'] as const;
export type Audience = typeof AUDIENCES[number];
export type CustomPayload = { audience: Audience; title: string; body: string; url: string };
const PUBLIC_SECTIONS = new Set(['', 'brief','decisions','roads','leaders','money','records','city','county','ask','feedback','app','support','accountability']);
/** Restrict notifications to public, canonical Hub pages; no query tokens, external destinations or admin routes. */
export function customPayload(raw: Record<string, unknown>): CustomPayload | null {
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  const body = typeof raw.body === 'string' ? raw.body.trim() : '';
  const audience = raw.audience as Audience;
  if (!title || title.length > 80 || !body || body.length > 200 || !AUDIENCES.includes(audience) || /[\x00-\x1f\x7f]/.test(title+body)) return null;
  const input = typeof raw.url === 'string' ? raw.url.trim() || '/' : '/';
  if (input.length > 300 || /[\\\x00-\x20]|%2f|%5c|%2e/i.test(input)) return null;
  let url: URL;
  try { url = new URL(input, 'https://opencalloway.org'); } catch { return null; }
  let decoded: string;
  try { decoded = decodeURIComponent(url.pathname); } catch { return null; }
  if (url.origin !== 'https://opencalloway.org' || url.username || url.password || url.search || !PUBLIC_SECTIONS.has(decoded.split('/')[1]) || /(^|\/)admin(\/|$)/i.test(decoded) || decoded.startsWith('//') || /%|\\|[\x00-\x1f\x7f]/.test(decoded)) return null;
  return { audience,title,body,url:url.pathname+url.hash };
}
export const uuidValid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
