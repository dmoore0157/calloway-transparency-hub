import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

export function ShopLaunchBanner() {
  return (
    <section aria-labelledby="shop-launch-title" className="card" style={{ padding: 0, margin: '20px 0 24px' }}>
      <Link
        to="/shop/?utm_source=hub_homepage&utm_medium=onsite&utm_campaign=open_calloway_launch&utm_content=launch_banner"
        style={{ display: 'block', color: 'inherit', textDecoration: 'none', borderRadius: 'var(--radius)' }}
      >
        <img
          src={import.meta.env.BASE_URL + 'shop-art/open-calloway-shop-launch.webp'}
          alt=""
          width={1600}
          height={600}
          loading="lazy"
          decoding="async"
          style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 'var(--radius) var(--radius) 0 0' }}
        />
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 16px' }}>
          <div style={{ flex: '1 1 240px', minWidth: 0 }}>
            <h2 id="shop-launch-title" style={{ margin: '0 0 4px', fontSize: 'clamp(17px, 2.2vw, 22px)' }}>The Open Calloway Shop is officially open!</h2>
            <p className="small muted" style={{ margin: 0 }}>Celebrate Murray and Calloway County. Merchandise proceeds help cover the Hub’s operating costs.</p>
          </div>
          <span className="btn primary">Explore the collection <ArrowRight size={16} aria-hidden="true" /></span>
        </div>
      </Link>
    </section>
  );
}
