import 'jsr:@supabase/functions-js/edge-runtime.d.ts';

const ORIGIN = 'https://api.weather.gov';
const UA = Deno.env.get('NWS_USER_AGENT') ?? 'OpenCalloway/1.0 (weather@opencalloway.org)';
const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=600, stale-while-revalidate=600' };
let cache: { at: number; value: unknown } | null = null;
const get = async (url: string) => {
  if (!url.startsWith(ORIGIN + '/')) throw Error('Unexpected weather source');
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/geo+json' }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw Error(`NWS returned ${r.status}`);
  return r.json();
};
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: HEADERS });
  if (req.method !== 'GET') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: HEADERS });
  if (cache && Date.now() - cache.at < 600_000) return new Response(JSON.stringify(cache.value), { headers: HEADERS });
  try {
    const point = await get(`${ORIGIN}/points/36.6103,-88.3148`);
    const { forecast, forecastHourly } = point.properties;
    const [daily, hourly, alerts] = await Promise.allSettled([
      get(forecast), get(forecastHourly), get(`${ORIGIN}/alerts/active?point=36.6103,-88.3148`),
    ]);
    if (daily.status !== 'fulfilled') throw daily.reason;
    const value = {
      updated: new Date().toISOString(), source: 'National Weather Service', source_url: 'https://forecast.weather.gov/MapClick.php?lat=36.6103&lon=-88.3148',
      daily: daily.value.properties.periods,
      hourly: hourly.status === 'fulfilled' ? hourly.value.properties.periods.slice(0, 24) : null,
      alerts: alerts.status === 'fulfilled' ? alerts.value.features.map((a: { properties: { id: string; event: string; headline: string; description: string; instruction: string } }) => a.properties) : null,
    };
    cache = { at: Date.now(), value };
    return new Response(JSON.stringify(value), { headers: HEADERS });
  } catch (e) {
    console.error('brief weather:', e);
    if (cache) return new Response(JSON.stringify({ ...(cache.value as object), stale: true }), { headers: HEADERS });
    return new Response(JSON.stringify({ error: 'Weather temporarily unavailable' }), { status: 502, headers: { ...HEADERS, 'Cache-Control': 'no-store' } });
  }
});
