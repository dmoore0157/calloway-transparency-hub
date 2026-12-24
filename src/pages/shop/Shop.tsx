import { useEffect, useRef } from 'react';
import catalog from './catalog.json';
import { mountShop } from './gallery';
import './shop.css';

export default function Shop() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current!;
    mountShop(el, catalog, file => import.meta.env.BASE_URL + 'shop-art/' + file + '.webp', false);
    return () => el.replaceChildren();
  }, []);
  return <div ref={root} className="oc-shop" />;
}
