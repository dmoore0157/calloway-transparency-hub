import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { Search, MapPin, X, Home, Landmark } from 'lucide-react';
import { loadRoads, searchRoads, searchAddresses, parseAddress, type Road, type AddressHit } from '../../lib/roads';
import { searchPlaces, type Place } from '../../lib/places';
import { MAINTAINER_LABEL } from './labels';

/** What someone can pick: a listed road, a house number on one, or a place or address from the geocoder. */
export type Pick = { kind: 'road'; road: Road } | { kind: 'address'; hit: AddressHit } | { kind: 'place'; place: Place };
type Props = {
  selected: Road | null; onSelect: (road: Road) => void; onClear: () => void;
  /** A house number or a place was chosen: put the pin there. Omit to offer roads only. */
  onPlace?: (p: { label: string; lng: number; lat: number; road?: Road }) => void;
  /** Shown above the box. */ label?: React.ReactNode; hint?: React.ReactNode; placeholder?: string; compact?: boolean;
};

/**
 * Find-a-road box: a WAI-ARIA combobox over the county road list, forgiving of spelling ("dores trail", "doores tr",
 * "121", "hwy 94"). Roads come first. A house number ("1204 doores trl") is placed along the road's 911 address range.
 * When few roads match, places and addresses from the geocoder follow under their own heading ("Hazel post office").
 * The list is part of the page flow, not a floating popover, so on a phone it never covers the map or fights the
 * keyboard. Once a road is chosen the box collapses to a summary with a "Change road" control.
 */
export function RoadSearch({ selected, onSelect, onClear, onPlace, label = 'Find the road', hint = <>name, highway number, address or landmark: "Doores Trail", "121", "1204 Doores Trl", "Hazel post office"</>, placeholder = 'Type a road name or address', compact }: Props) {
  const [q, setQ] = useState(''); const [items, setItems] = useState<Pick[]>([]); const [open, setOpen] = useState(false); const [active, setActive] = useState(-1); const [searched, setSearched] = useState(''); const [placesPending, setPlacesPending] = useState(false);
  const input = useRef<HTMLInputElement>(null); const seq = useRef(0); const [focusNext, setFocusNext] = useState(false);
  const listId = useId(); const statusId = useId();

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setItems([]); setSearched(''); setPlacesPending(false); return; }
    const my = ++seq.current;
    const t = setTimeout(async () => {
      const [roads, addrs] = await Promise.all([searchRoads(query), onPlace ? searchAddresses(query) : Promise.resolve([] as AddressHit[])]);
      if (my !== seq.current) return;
      const picks: Pick[] = [...addrs.map((hit) => ({ kind: 'address', hit }) as Pick), ...roads.filter((r) => !addrs.some((a) => a.road.id === r.id)).map((road) => ({ kind: 'road', road }) as Pick)];
      setItems(picks); setSearched(query); setActive(picks.length ? 0 : -1); setOpen(true);
      // Places only when roads alone do not answer well: an unknown name, an address, or a landmark.
      const wantPlaces = onPlace && query.length >= 4 && (roads.length < 3 || parseAddress(query) !== null) && addrs.length === 0;
      if (!wantPlaces) { setPlacesPending(false); return; }
      setPlacesPending(true);
      const places = await searchPlaces(query);
      if (my !== seq.current) return;
      setPlacesPending(false);
      if (places.length) setItems((cur) => { const next = [...cur, ...places.map((place) => ({ kind: 'place', place }) as Pick)]; if (cur.length === 0) setActive(0); return next; });
    }, 150);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (focusNext && !selected) { input.current?.focus(); setFocusNext(false); } }, [focusNext, selected]);

  const choose = (p: Pick) => {
    if (p.kind === 'road') onSelect(p.road);
    else if (p.kind === 'address') onPlace?.({ label: p.hit.label, lng: p.hit.point[0], lat: p.hit.point[1], road: p.hit.road });
    else onPlace?.({ label: p.place.label, lng: p.place.lng, lat: p.place.lat });
    setQ(''); setItems([]); setOpen(false); setActive(-1); setPlacesPending(false);
  };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (items.length) { setOpen(true); setActive((a) => (a + 1) % items.length); } }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (items.length) setActive((a) => (a <= 0 ? items.length - 1 : a - 1)); }
    else if (e.key === 'Home' && open) { e.preventDefault(); setActive(0); }
    else if (e.key === 'End' && open) { e.preventDefault(); setActive(items.length - 1); }
    else if (e.key === 'Enter') { if (open && active >= 0 && items[active]) { e.preventDefault(); choose(items[active]); } else if (items.length === 1) { e.preventDefault(); choose(items[0]); } }
    else if (e.key === 'Escape') { if (open) { e.preventDefault(); setOpen(false); } else if (q) { setQ(''); } }
  };

  if (selected) {
    return (
      <div className="road-pick" role="status">
        <MapPin size={16} aria-hidden="true" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong>{selected.name}</strong>{selected.ref && selected.ref !== selected.name && <span className="muted"> · {selected.ref}</span>}{selected.town && <span className="muted"> · {selected.town}</span>}
          <span className="badge" style={{ marginLeft: 8 }}>{MAINTAINER_LABEL[selected.maintainer]}</span>
        </div>
        <button type="button" className="btn small" onClick={() => { onClear(); setFocusNext(true); }}><X size={13} aria-hidden="true" /> Change road</button>
      </div>
    );
  }
  const showList = open && searched.length >= 2;
  const firstPlace = items.findIndex((p) => p.kind === 'place');
  return (
    <div className="combobox">
      <label className="field" style={{ marginBottom: 6 }}>
        {!compact && <span>{label} <span className="hint">{hint}</span></span>}
        <span className="combobox-input">
          <Search size={16} aria-hidden="true" />
          <input ref={input} className="input" type="search" autoComplete="off" spellCheck={false} enterKeyHint="search" placeholder={placeholder} aria-label={compact ? String(label) : undefined}
            role="combobox" aria-expanded={showList} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined} aria-describedby={statusId}
            value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => { loadRoads(); if (items.length) setOpen(true); }} onKeyDown={onKey} onBlur={() => setTimeout(() => setOpen(false), 120)} />
        </span>
      </label>
      <ul id={listId} role="listbox" aria-label="Matching roads and places" className="combobox-list" hidden={!showList || items.length === 0}>
        {items.map((p, i) => (<Fragment key={p.kind === 'road' ? p.road.id : p.kind === 'address' ? 'a:' + p.hit.road.id : 'p:' + p.place.lat + ',' + p.place.lng}>
          {i === firstPlace && <li role="presentation" className="combobox-head">Places and addresses</li>}
          <li id={`${listId}-${i}`} role="option" aria-selected={i === active} className="combobox-option" onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => choose(p)}>
            {p.kind === 'road' && <>
              <span style={{ minWidth: 0 }}><span style={{ fontWeight: 650 }}>{p.road.name}</span>{p.road.ref && p.road.ref !== p.road.name && <span className="sub"> · {p.road.ref}</span>}{p.road.aliases && p.road.aliases.length > 0 && <span className="sub"> · also {p.road.aliases.slice(0, 2).join(', ')}</span>}</span>
              <span className="sub" style={{ whiteSpace: 'nowrap' }}>{MAINTAINER_LABEL[p.road.maintainer]}{p.road.town ? ` · ${p.road.town}` : ''}</span>
            </>}
            {p.kind === 'address' && <>
              <span style={{ minWidth: 0 }}><Home size={14} aria-hidden="true" style={{ verticalAlign: -2, marginRight: 6 }} /><span style={{ fontWeight: 650 }}>{p.hit.label}</span><span className="sub"> · about where this number falls on the road</span></span>
              <span className="sub" style={{ whiteSpace: 'nowrap' }}>{MAINTAINER_LABEL[p.hit.road.maintainer]}{p.hit.road.town ? ` · ${p.hit.road.town}` : ''}</span>
            </>}
            {p.kind === 'place' && <>
              <span style={{ minWidth: 0 }}><Landmark size={14} aria-hidden="true" style={{ verticalAlign: -2, marginRight: 6 }} /><span style={{ fontWeight: 650 }}>{p.place.label}</span>{p.place.detail && <span className="sub"> · {p.place.detail}</span>}</span>
              <span className="sub" style={{ whiteSpace: 'nowrap' }}>Put the pin here</span>
            </>}
          </li>
        </Fragment>))}
      </ul>
      <p id={statusId} className="small muted combobox-status" aria-live="polite" style={{ margin: showList ? '6px 0 0' : 0 }}>
        {showList && items.length === 0 && placesPending && <>No road called "{searched}". Looking for places and addresses…</>}
        {showList && items.length === 0 && !placesPending && <>No road called "{searched}" in Calloway County. Try the nearest highway, a different spelling{onPlace ? ', a nearby business or church, ' : ' '}or tap the map. Private drives and new subdivision streets may be missing.</>}
        {showList && items.length > 0 && <span className="sr-only">{items.length} result{items.length === 1 ? '' : 's'}. Use the arrow keys and Enter to choose one.</span>}
      </p>
    </div>
  );
}
