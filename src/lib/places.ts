// Places and addresses for the road finder, from the geocode edge function's forward mode (Photon, then Nominatim,
// limited to Calloway County and cached server-side). Used only when the typed text matches no listed road well.
import { backendReady, callFn } from './supabase';

export type Place = { label: string; detail: string; lat: number; lng: number; kind: 'road' | 'address' | 'place' };

export async function searchPlaces(q: string): Promise<Place[]> {
  if (!backendReady || q.trim().length < 3) return [];
  try { const r = await callFn<{ places: Place[] }>('geocode', { q: q.trim() }); return r.places ?? []; } catch { return []; }
}
