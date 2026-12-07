import { useEffect, useRef } from 'react';
import { districtGeoJSON, DISTRICT_COLORS } from '../lib/districts';
import * as maplibregl from 'maplibre-gl';
import type { Map as MLMap } from 'maplibre-gl';
// MapLibre 6 runs its tile parsing in a separate worker file that it expects next to its own module; Vite bundles
// the module into one chunk, so point the library at a copy of the worker that Vite serves from the site's assets.
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
maplibregl.setWorkerUrl(maplibreWorkerUrl);
import 'maplibre-gl/dist/maplibre-gl.css';

export const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
/** Select the theme without fetching styles ahead of MapLibre. The preflight can stall in in-app browsers. */
export function mapStyle(): string {
  return typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'light'
    ? STYLE_URL : 'https://tiles.openfreemap.org/styles/fiord';
}
export const COUNTY_CENTER: [number, number] = [-88.27, 36.62];
export const COUNTY_BOUNDS: [[number, number], [number, number]] = [[-88.55, 36.45], [-87.98, 36.80]];

// open requests amber, in county hands blue, fixed mint, closed slate (labels always accompany the colors)
export const STATUS_COLORS: Record<string, string> = { reported: '#FCBA45', submitted_to_county: '#E09A00', acknowledged: '#4A8DEB', in_progress: '#4A8DEB', fixed: '#5ED8C4', closed_not_county: '#9480EC', closed_duplicate: '#8796AA', closed_invalid: '#8796AA' };

export function useMap(container: React.RefObject<HTMLDivElement | null>, opts: { center?: [number, number]; zoom?: number; onReady?: (m: MLMap) => void; onGeolocate?: (coords: GeolocationCoordinates) => void; interactive?: boolean; fallbackText?: string }) {
  const mapRef = useRef<MLMap | null>(null);
  useEffect(() => {
    if (!container.current || mapRef.current) return;
    // MapLibre requires WebGL2. Some in-app browsers disable it; leave a useful location view.
    let map: MLMap;
    try {
      map = new maplibregl.Map({ container: container.current, style: mapStyle(), center: opts.center ?? COUNTY_CENTER, zoom: opts.zoom ?? 10.3, maxBounds: [[-89.2, 36.0], [-87.4, 37.3]], attributionControl: { compact: true }, interactive: opts.interactive ?? true });
    } catch {
      const fallback = document.createElement('div');
      fallback.setAttribute('role', 'status');
      fallback.style.cssText = 'height:100%;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:8px;padding:16px;text-align:center;color:#fff';
      if (opts.center && Number.isFinite(opts.center[0]) && Number.isFinite(opts.center[1])) {
        const [lng, lat] = opts.center;
        const label = document.createElement('span');
        label.textContent = 'The interactive map is unavailable in this browser.';
        const link = document.createElement('a');
        link.href = 'https://www.openstreetmap.org/?' + new URLSearchParams({ mlat: String(lat), mlon: String(lng), zoom: '15' });
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Open ticket location on OpenStreetMap ↗';
        link.style.cssText = 'color:#FCBA45;text-decoration:underline;font-weight:700';
        fallback.append(label, link);
      } else {
        fallback.textContent = opts.fallbackText ?? 'The interactive map is unavailable in this browser. Road requests are listed below.';
      }
      container.current.replaceChildren(fallback);
      return () => { if (container.current) container.current.replaceChildren(); };
    }
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    if (opts.interactive !== false) {
      const geo = new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false });
      geo.on('geolocate', (e: { coords: GeolocationCoordinates }) => opts.onGeolocate?.(e.coords));
      map.addControl(geo, 'top-right');
    }
    map.on('load', () => opts.onReady?.(map));
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return mapRef;
}

/** County-published boundaries; the reporter may correct the suggested district when a pin or map is wrong. */
export function addDistrictLayer(m: MLMap) {
  if (m.getSource('magistrate-districts')) return;
  m.addSource('magistrate-districts', { type: 'geojson', data: districtGeoJSON });
  const before = m.getStyle().layers.find((l) => l.type === 'symbol')?.id;
  m.addLayer({ id: 'district-shading', type: 'fill', source: 'magistrate-districts', paint: {
    'fill-color': ['match', ['get', 'district'], 1, DISTRICT_COLORS[1], 2, DISTRICT_COLORS[2], 3, DISTRICT_COLORS[3], 4, DISTRICT_COLORS[4], '#8796AA'],
    'fill-opacity': 0.10,
  } }, before);
  m.addLayer({ id: 'district-boundaries', type: 'line', source: 'magistrate-districts', paint: { 'line-color': '#FCBA45', 'line-width': 2, 'line-opacity': 0.8 } }, before);
}

/** Adds (or replaces) a clustered ticket layer from GeoJSON. */
export function addTicketLayer(m: MLMap, fc: GeoJSON.FeatureCollection, onClick?: (props: Record<string, unknown>, lngLat: [number, number]) => void) {
  const src = m.getSource('tickets') as maplibregl.GeoJSONSource | undefined;
  if (src) { src.setData(fc); return; }
  m.addSource('tickets', { type: 'geojson', data: fc, cluster: true, clusterRadius: 40, clusterMaxZoom: 13 });
  m.addLayer({ id: 'clusters', type: 'circle', source: 'tickets', filter: ['has', 'point_count'], paint: { 'circle-color': '#13304E', 'circle-radius': ['step', ['get', 'point_count'], 16, 10, 22, 50, 28], 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' } });
  m.addLayer({ id: 'cluster-count', type: 'symbol', source: 'tickets', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 12, 'text-font': ['Noto Sans Bold'] }, paint: { 'text-color': '#fff' } });
  m.addLayer({ id: 'points', type: 'circle', source: 'tickets', filter: ['!', ['has', 'point_count']], paint: { 'circle-radius': 8, 'circle-color': (['match', ['get', 'status'], ...Object.entries(STATUS_COLORS).flat(), '#8796AA'] as unknown as maplibregl.DataDrivenPropertyValueSpecification<string>), 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' } });
  m.on('click', 'clusters', (e) => { const f = m.queryRenderedFeatures(e.point, { layers: ['clusters'] })[0]; const id = f.properties?.cluster_id; (m.getSource('tickets') as maplibregl.GeoJSONSource).getClusterExpansionZoom(id).then((z: number) => m.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: z })); });
  m.on('click', 'points', (e) => { const f = e.features?.[0]; if (f && onClick) onClick(f.properties as Record<string, unknown>, (f.geometry as GeoJSON.Point).coordinates as [number, number]); });
  for (const l of ['clusters', 'points']) { m.on('mouseenter', l, () => (m.getCanvas().style.cursor = 'pointer')); m.on('mouseleave', l, () => (m.getCanvas().style.cursor = '')); }
}

/**
 * Draws (or clears) a chosen road under the map's labels: a navy casing with an amber centerline, the same on every
 * roads page. With `fit`, the view moves to show the whole road.
 */
export function setRoadHighlight(m: MLMap, geom: GeoJSON.Feature | null, opts: { fit?: boolean; bounds?: [[number, number], [number, number]] } = {}) {
  const src = m.getSource('road-highlight') as maplibregl.GeoJSONSource | undefined;
  const fc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: geom ? [geom] : [] };
  if (src) src.setData(fc);
  else {
    const firstSymbol = m.getStyle().layers.find((l) => l.type === 'symbol')?.id;
    m.addSource('road-highlight', { type: 'geojson', data: fc });
    m.addLayer({ id: 'road-highlight-casing', type: 'line', source: 'road-highlight', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#13304E', 'line-width': 9, 'line-opacity': 0.55 } }, firstSymbol);
    m.addLayer({ id: 'road-highlight-line', type: 'line', source: 'road-highlight', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#FCBA45', 'line-width': 5 } }, firstSymbol);
  }
  if (geom && opts.fit && opts.bounds) m.fitBounds(opts.bounds, { padding: 48, maxZoom: 16, duration: 700 });
}

export function MapLegend() {
  const items: [string, string][] = [['reported', 'Reported'], ['submitted_to_county', 'Sent to county'], ['acknowledged', 'Acknowledged / in progress'], ['fixed', 'Fixed'], ['closed_not_county', 'Not a county road']];
  return <div className="row small" style={{ marginTop: 8 }}>{items.map(([k, l]) => <span key={k}><span className="vote-dot" style={{ background: STATUS_COLORS[k] }} />{l}</span>)}</div>;
}
