import { useState, type FormEvent } from 'react';
import { links } from '../../lib/data';
import { districtAt } from '../../lib/districts';
import { searchPlaces, type Place } from '../../lib/places';
import { Ext } from '../../components/ui';

export function DistrictLookup() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [chosen, setChosen] = useState<Place | null>(null);
  const [busy, setBusy] = useState(false);
  const search = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setChosen(null);
    try { setResults(await searchPlaces(query)); }
    finally { setBusy(false); }
  };
  const district = chosen ? districtAt([chosen.lng, chosen.lat]) : null;
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <h3 style={{ fontSize: 16 }}>Which district am I in?</h3>
      <p className="small">Search your address and select the matching result. This lookup uses the <Ext href={links.districts}>county-published district map</Ext>; check the map if your address is near a boundary.</p>
      <form className="row" onSubmit={search}>
        <input className="input" type="search" aria-label="Street address in Calloway County" placeholder="Street address in Calloway County" value={query} onChange={(e) => { setQuery(e.target.value); setChosen(null); setResults([]); }} style={{ flex: 1, minWidth: 190 }} />
        <button className="btn primary" type="submit" disabled={busy || query.trim().length < 3}>{busy ? 'Searching…' : 'Find district'}</button>
      </form>
      <p className="tiny muted" style={{ marginTop: 6 }}>Address search uses an external map service. The hub does not save your search.</p>
      {results.length > 0 && <div className="row" style={{ marginTop: 8 }}>{results.map((p, i) => <button className="btn small" key={i} type="button" onClick={() => setChosen(p)}>{p.label}{p.detail ? ` · ${p.detail}` : ''}</button>)}</div>}
      {!busy && query.trim().length >= 3 && !chosen && results.length === 0 && <p className="small muted">Search for your address to see matching locations.</p>}
      {chosen && <p className="notice small" role="status" style={{ marginTop: 10 }}>{district ? <><strong>{chosen.label}: District {district}</strong> according to the county map.</> : <>This result does not resolve to one district (it may be outside the county or on a boundary). Check the address and the county map.</>}</p>}
    </div>
  );
}

