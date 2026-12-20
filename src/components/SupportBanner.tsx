import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Heart, X } from 'lucide-react';
import { recall, remember } from '../lib/device';

// A quiet, dismissible note asking readers to help cover running costs. It never shows on a reader's first page,
// stays off pages where it would get in the way, and stays away for weeks once closed (months once someone
// clicks through). Stored only in this browser.
const DAY = 86_400_000;
const HIDDEN_ON = /^\/(support|admin|ask\/a\/)/;

export function SupportBanner() {
  const { pathname } = useLocation();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const views = recall<number>('support:views', 0) + 1;
    remember('support:views', views);
    const until = recall<number>('support:hideUntil', 0);
    setShow(views >= 3 && Date.now() > until && !HIDDEN_ON.test(pathname));
  }, [pathname]);
  if (!show) return null;
  const hide = (days: number) => { remember('support:hideUntil', Date.now() + days * DAY); setShow(false); };
  return (
    <aside className="support-banner" aria-label="Support the hub">
      <div className="container support-banner-in">
        <Heart size={18} aria-hidden="true" className="support-banner-icon" />
        <p><strong>The hub is free, with no ads or paywall.</strong> <span className="hide-sm">Readers help cover its running costs, and support buys no say over what it publishes.</span></p>
        <Link className="support-banner-btn" to="/support" onClick={() => hide(180)}>Support the hub</Link>
        <button type="button" className="iconbtn support-banner-x" aria-label="Hide this for now" onClick={() => hide(45)}><X size={16} /></button>
      </div>
    </aside>
  );
}
