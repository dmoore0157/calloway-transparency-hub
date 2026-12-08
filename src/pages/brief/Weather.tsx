import { useEffect, useState } from 'react';
import { Cloud, CloudRain, CloudSun, Sun, CloudLightning, Snowflake, Wind, ExternalLink } from 'lucide-react';
import { functionsUrl, backendReady, SUPABASE_ANON_KEY } from '../../lib/supabase';
import { ShareButton } from '../../components/ui';

type Period = { name: string; startTime: string; temperature: number; shortForecast: string; detailedForecast: string; probabilityOfPrecipitation?: { value: number | null }; windSpeed: string };
type Alert = { id: string; event: string; headline: string; description: string; instruction: string };
type WeatherData = { daily: Period[]; hourly: Period[] | null; alerts: Alert[] | null; updated: string; stale?: boolean; source_url: string };
const NWS = 'https://forecast.weather.gov/MapClick.php?lat=36.6103&lon=-88.3148';
function Condition({ label }: { label: string }) {
  const s = label.toLowerCase();
  const Icon = /thunder/.test(s) ? CloudLightning : /snow|sleet/.test(s) ? Snowflake : /rain|shower|drizzle/.test(s) ? CloudRain : /wind/.test(s) ? Wind : /cloud|fog|overcast/.test(s) ? Cloud : /partly|mostly sunny/.test(s) ? CloudSun : Sun;
  return <span className="brief-condition" role="img" aria-label={label}><Icon size={38} strokeWidth={1.8} /></span>;
}
export default function Weather() {
  const [data, setData] = useState<WeatherData | null>(null);
  const [error, setError] = useState('');
  const [view, setView] = useState<'hourly' | 'week'>('hourly');
  useEffect(() => {
    if (!backendReady) { setError('Live weather is not connected yet.'); return; }
    const controller = new AbortController();
    fetch(functionsUrl('brief-weather'), { headers: { apikey: SUPABASE_ANON_KEY! }, signal: controller.signal })
      .then((r) => { if (!r.ok) throw Error('The forecast is temporarily unavailable.'); return r.json(); })
      .then(setData).catch((e) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, []);
  const current = data?.hourly?.[0] ?? data?.daily?.[0];
  const strip = view === 'hourly' ? data?.hourly?.slice(0, 12) : data?.daily?.filter((p) => !/night/i.test(p.name)).slice(0, 7);
  const weatherShareText = current && data && !data.stale
    ? `Murray forecast: ${current.temperature}° and ${current.shortForecast}. See today's hourly and week-ahead forecast on the Calloway County Transparency Hub.`
    : `Check the latest Murray forecast on the Calloway County Transparency Hub.`;
  return <section id="weather" className={`card brief-weather${!data && !error ? ' brief-weather-pending' : ''}`} aria-label="Murray weather forecast">
    <div className="brief-weather-head">
      <div><span className="kicker">Murray, KY · National Weather Service</span><h2>Today's forecast</h2>
        {current ? <><div className="brief-weather-current"><Condition label={current.shortForecast} /><strong>{current.temperature}°</strong><span>{current.shortForecast}<br /><small>Wind {current.windSpeed}</small></span></div><p>{data?.daily?.[0]?.detailedForecast}</p></> : <p>{error || 'Loading current conditions and forecast…'}</p>}
      </div>
      <div className="brief-weather-meta"><ShareButton title="Murray weather | Calloway County Transparency Hub" text={weatherShareText} url="/#weather" /><a href={NWS} target="_blank" rel="noopener noreferrer">Official forecast <ExternalLink size={14} /></a>{data && <small>{data.stale ? 'Last available forecast' : 'Updated'} {new Date(data.updated).toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' })} CT</small>}</div>
    </div>
    {data?.alerts === null && <p className="small muted">Live alert status unavailable. <a href="https://www.weather.gov/pah/" target="_blank" rel="noopener noreferrer">Check NWS alerts</a>.</p>}
    {!!data?.alerts?.length && <details className="brief-alert"><summary>{data.alerts.length} active weather alert{data.alerts.length > 1 ? 's' : ''}: {data.alerts.map((a) => a.event).join(', ')}</summary>{data.alerts.map((a) => <div key={a.id}><strong>{a.headline}</strong><p>{a.description}</p><p>{a.instruction}</p></div>)}</details>}
    {data && <><div className="brief-weather-tabs" role="group" aria-label="Forecast view"><button className={view === 'hourly' ? 'active' : ''} aria-pressed={view === 'hourly'} onClick={() => setView('hourly')}>Hour by hour</button><button className={view === 'week' ? 'active' : ''} aria-pressed={view === 'week'} onClick={() => setView('week')}>Week ahead</button></div>
      {strip?.length ? <div className="brief-forecast-strip">{strip.map((p) => <div key={p.startTime} className="brief-forecast-cell" title={p.detailedForecast}><span>{view === 'hourly' ? new Date(p.startTime).toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric' }) : new Date(p.startTime).toLocaleDateString('en-US', { timeZone: 'America/Chicago', weekday: 'short', month: 'short', day: 'numeric' })}</span><Condition label={p.shortForecast} /><strong>{p.temperature}°</strong><small>{p.shortForecast}</small>{p.probabilityOfPrecipitation?.value != null && <small>Rain {p.probabilityOfPrecipitation.value}%</small>}</div>)}</div> : <p className="small muted">{view === 'hourly' ? 'Hourly forecast unavailable right now.' : 'Week forecast unavailable right now.'} <a href={NWS} target="_blank" rel="noopener noreferrer">Open NWS</a>.</p>}</>}
  </section>;
}
