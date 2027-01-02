import { districtForFeatures } from './roadDistrict';
import districts from '../../data/districts.json';

export const DISTRICT_MAP_URL = districts.source_url;
export const DISTRICT_COLORS: Record<number, string> = { 1: '#5ED8C4', 2: '#4A8DEB', 3: '#FCBA45', 4: '#9480EC' };
export const districtGeoJSON = districts as GeoJSON.FeatureCollection;

/** County-published map suggestion for the exact problem pin, not the reporter's home address. */
export function districtAt([lng, lat]: [number, number]): number | null {
  return districtForFeatures([lng, lat], districts.features);
}
