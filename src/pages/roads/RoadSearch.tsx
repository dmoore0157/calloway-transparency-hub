import { useEffect, useId, useRef, useState } from 'react';
import { Search, MapPin, X } from 'lucide-react';
import { loadRoads, searchRoads, type Road } from '../../lib/roads';
import { MAINTAINER_LABEL } from './labels';

type Props = { selected: Road | null; onSelect: (road: Road) => void; onClear: () => void };

/**
 * Find-a-road box for the report form: a WAI-ARIA combobox over the county road list. Roads first, forgiving spelling
 * ("dores trail", "doores tr", "121", "hwy 94"). The list is part of the page flow, not a floating popover, so on a
 * phone it never covers the map or fights the keyboard. Once a road is chosen the box collapses to a summary with a
 * "Change road" control.
 */
export function RoadSearch({ selected, onSelect, onClear }: Props) {
  const [q, setQ] = useState(''); const [hits, setHits] = useState<Road[]>([]); const [open, setOpen] = useState(false); const [active, setActive] = useState(-1); const [searched, setSearched] = useState('');
  const input = useRef<HTMLInputElement>(null); const seq = useRef(0); const [focusNext, setFocusNext] = useState(false);
  const listId = useId(); const statusId = useId();

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setHits([]); setSearched(''); return; }
    const my = ++seq.current;
    const t = setTimeout(() => searchRoads(query).then((r) => { if (my === seq.current) { setHits(r); setSearched(query); setActive(r.length ? 0 : -1); setOpen(true); } }), 150);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => { if (focusNext && !selected) { input.current?.focus(); setFocusNext(false); } }, [focusNext, selected]);

  const choose = (r: Road) => { onSelect(r); setQ(''); setHits([]); setOpen(false); setActive(-1); };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (hits.length) { setOpen(true); setActive((a) => (a + 1) % hits.length); } }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (hits.length) setActive((a) => (a <= 0 ? hits.length - 1 : a - 1)); }
    else if (e.key === 'Home' && open) { e.preventDefault(); setActive(0); }
    else if (e.key === 'End' && open) { e.preventDefault(); setActive(hits.length - 1); }
    else if (e.key === 'Enter') { if (open && active >= 0 && hits[active]) { e.preventDefault(); choose(hits[active]); } else if (hits.length === 1) { e.preventDefault(); choose(hits[0]); } }
    else if (e.key === 'Escape') { if (open) { e.preventDefault(); setOpen(false); } else if (q) { setQ(''); } }
  };

  if (selected) {
    return (
      <div className="road-pick" role="status">
        <MapPin size={16} aria-hidden="true" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong>{selected.name}</strong>{selected.ref && selected.ref !== selected.name && <span className="muted"> · {selected.ref}</span>}
          <span className="badge" style={{ marginLeft: 8 }}>{MAINTAINER_LABEL[selected.maintainer]}</span>
        </div>
        <button type="button" className="btn small" onClick={() => { onClear(); setFocusNext(true); }}><X size={13} aria-hidden="true" /> Change road</button>
      </div>
    );
  }
  const showList = open && searched.length >= 2;
  return (
    <div className="combobox">
      <label className="field" style={{ marginBottom: 6 }}>
        <span>Find the road <span className="hint">name, highway number or how people say it: "Doores Trail", "121", "Hwy 94"</span></span>
        <span className="combobox-input">
          <Search size={16} aria-hidden="true" />
          <input ref={input} className="input" type="search" autoComplete="off" spellCheck={false} enterKeyHint="search" placeholder="Type a road name"
            role="combobox" aria-expanded={showList} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined} aria-describedby={statusId}
            value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => { loadRoads(); if (hits.length) setOpen(true); }} onKeyDown={onKey} onBlur={() => setTimeout(() => setOpen(false), 120)} />
        </span>
      </label>
      <ul id={listId} role="listbox" aria-label="Matching roads" className="combobox-list" hidden={!showList || hits.length === 0}>
        {hits.map((r, i) => (
          <li key={r.id} id={`${listId}-${i}`} role="option" aria-selected={i === active} className="combobox-option" onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => choose(r)}>
            <span style={{ minWidth: 0 }}><span style={{ fontWeight: 650 }}>{r.name}</span>{r.ref && r.ref !== r.name && <span className="sub"> · {r.ref}</span>}{r.aliases && r.aliases.length > 0 && <span className="sub"> · also {r.aliases.slice(0, 2).join(', ')}</span>}</span>
            <span className="sub" style={{ whiteSpace: 'nowrap' }}>{MAINTAINER_LABEL[r.maintainer]}{r.town ? ` · ${r.town}` : ''}</span>
          </li>
        ))}
      </ul>
      <p id={statusId} className="small muted combobox-status" aria-live="polite" style={{ margin: showList ? '6px 0 0' : 0 }}>
        {showList && hits.length === 0 && <>No road called "{searched}" in Calloway County. Try the nearest highway, a different spelling, or tap the map. Private drives and new subdivision streets may be missing.</>}
        {showList && hits.length > 0 && <span className="sr-only">{hits.length} road{hits.length === 1 ? '' : 's'} found. Use the arrow keys and Enter to choose one.</span>}
      </p>
    </div>
  );
}
