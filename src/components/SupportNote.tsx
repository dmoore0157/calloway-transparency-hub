import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Heart } from 'lucide-react';

/** A short, quiet ask with one link to /support. Used at the end of pages regular readers use; never inside records. */
export function SupportNote({ children, title = 'Help keep the hub free' }: { children: ReactNode; title?: string }) {
  return <aside className="card support-note" aria-label="Support the hub">
    <Heart size={18} className="support-note-icon" aria-hidden="true" />
    <div>
      <strong>{title}</strong>
      <p>{children} Gifts buy no say over what the hub publishes.</p>
      <Link to="/support" className="support-note-link">Support the hub →</Link>
    </div>
  </aside>;
}
