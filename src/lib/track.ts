// Cookieless visit counting (see supabase/migrations/0006_site_analytics.sql and 0017_analytics_quality.sql). Sends
// only the page path, the referring site's host on the first page of a visit (or "installed-app" when the hub was opened
// from its Home Screen icon), a phone/tablet/desktop bucket and
// whether the page was opened directly (a full page load) or by following a link inside the hub. Nothing is stored
// in the browser. Skipped when the reader has Do Not Track or Global Privacy Control turned on, in local development,
// in automated browsers (headless crawlers and test tools report navigator.webdriver), while an editor is signed in,
// on the hub's own automatic reload after a new version is published, and for paths that are not hub pages.
import { supabase, backendReady } from './supabase';
import { runningInstalled } from './pwa';

const optedOut = () => {
  if (typeof navigator === 'undefined') return true;
  const n = navigator as Navigator & { globalPrivacyControl?: boolean; msDoNotTrack?: string };
  return n.globalPrivacyControl === true || n.doNotTrack === '1' || n.msDoNotTrack === '1' || n.webdriver === true;
};
/** Only editors sign in; their own browsing and checking should not count as resident traffic. */
const editorSignedIn = () => {
  try {
    for (let i = 0; i < localStorage.length; i++) if (/^sb-.+-auth-token$/.test(localStorage.key(i) ?? '')) return true;
  } catch { /* storage unavailable */ }
  return false;
};
const enabled = () => backendReady && !import.meta.env.DEV && !optedOut() && !editorSignedIn();
const device = () => { const w = window.innerWidth; return w < 640 ? 'phone' : w < 1024 ? 'tablet' : 'desktop'; };
/** Files and editor screens reach the app only through the 404 fallback; they are not pages residents read. */
const notAPage = (path: string) => /\.[a-z0-9]{2,5}$/i.test(path) || /(^|\/)admin(\/|$)/.test(path);

/** True once, on the first page after version.ts reloaded the tab itself (that reload is not a new page view). */
function selfReload(): boolean {
  try {
    if (sessionStorage.getItem('hub:auto-reload') !== '1') return false;
    sessionStorage.removeItem('hub:auto-reload');
    return true;
  } catch { return false; }
}

/** Run fn once the tab has been in view for a moment, so pages opened in the background or by a renderer that
 *  closes as soon as the page loads are not counted. */
function whenSeen(fn: () => void, ms = 1000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = () => {
    if (document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', arm);
    timer = setTimeout(fn, ms);
  };
  if (document.visibilityState === 'visible') timer = setTimeout(fn, ms);
  else document.addEventListener('visibilitychange', arm);
  return () => { if (timer) clearTimeout(timer); document.removeEventListener('visibilitychange', arm); };
}

let first = true;
let last = '';
export function trackView(rawPath: string) {
  // GitHub Pages serves prerendered pages at "/money/" while in-app links go to "/money"; count them as one page
  const path = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : '/';
  if (path === last) return;
  last = path;
  // a missing file that the app redirects (e.g. "/sitemap-index.xml" -> "/") is not counted, and the page it lands on
  // still counts as the page that was opened directly
  if (notAPage(path)) return;
  const entry = first;
  first = false;
  if (entry && selfReload()) return;
  if (!enabled()) return;
  let referrer: string | null = null;
  if (entry) {
    try { const r = document.referrer ? new URL(document.referrer) : null; if (r && r.host !== window.location.host) referrer = r.hostname; } catch { /* no referrer */ }
    // Opened from the Home Screen icon (src/pages/app/GetApp.tsx): counted under "installed-app" in the referrer list.
    if (!referrer && runningInstalled()) referrer = 'installed-app';
  }
  const send = () => { supabase().rpc('track_view', { p_path: path, p_referrer: referrer, p_device: device(), p_entry: entry }).then(() => undefined, () => undefined); };
  if (entry) whenSeen(send); else send();
}

export function trackSearch(term: string, results: number) {
  if (!enabled() || term.trim().length < 2) return;
  supabase().rpc('track_search', { p_term: term, p_results: results }).then(() => undefined, () => undefined);
}

/** Counts coarse feature use only, using the existing privacy and editor opt-outs.
 * No destination, story identifier, file name, or other event details leave the browser. */
export function trackTool(kind: 'share' | 'calendar_export' | 'calendar_subscribe' | 'data_download' | 'story_save') {
  if (!enabled()) return;
  supabase().rpc('track_tool', { p_kind: kind }).then(() => undefined, () => undefined);
}
