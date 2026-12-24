import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BellOff, Check, Download, Share, Smartphone, WifiOff } from 'lucide-react';
import { Meta } from '../../components/Meta';
import { Section } from '../../components/ui';
import { SupportNote } from '../../components/SupportNote';
import { recall } from '../../lib/device';
import {
  TOPICS, type Topic, type AlertStatus, alertSupport, alertStatus, defaultAlertTopics, canPromptInstall, onInstallChange, platform, promptInstall,
  runningInstalled, saveAlerts, sendTestAlert, turnOffAlerts,
} from '../../lib/pwa';

/** /app: put the hub on the Home Screen and choose alerts. Free, no account, no app store. */
export default function GetApp() {
  const [, rerender] = useState(0);
  useEffect(() => onInstallChange(() => rerender((n) => n + 1)), []);
  const installed = runningInstalled();
  const os = platform();
  return <>
    <Meta title="Get the app" description="Put the Calloway County Transparency Hub on your Home Screen and get alerts for local news, calendar events, agendas, minutes and your road reports. Free, no account." />
    <span className="kicker">Free · no account · no app store</span>
    <h1>The hub on your Home Screen.</h1>
    <p className="lede">Add the hub to your phone like an app. It opens full screen from its own icon, keeps working with a weak or missing signal, and can alert you about new local news, public events, agendas, minutes and changes to your road reports.</p>

    <Section title={installed ? 'Installed' : 'Install'} />
    {installed
      ? <div className="card ok" style={{ borderLeft: '4px solid var(--ok)' }}><p style={{ margin: 0 }}><Check size={16} /> You're using the installed hub. Turn on alerts below to stay up to date.</p></div>
      : <InstallSteps os={os} />}

    <Section title="Alerts" />
    <Alerts os={os} installed={installed} />

    <Section title="What works offline" />
    <div className="card small">
      <p><WifiOff size={16} /> Pages you have opened, the meetings and votes, budget figures, leaders and records are saved on your phone and open without a connection. Road requests and Local News show the last copy you saw. Maps, Ask the records, and sending a road report need a connection.</p>
      <p style={{ margin: 0 }}>The installed hub is the same site as opencalloway.org, so it updates itself when a new version is published. There is nothing to update in an app store.</p>
    </div>

    <Section title="Privacy" />
    <div className="card small">
      <p>Installing stores the hub's pages on your phone and nothing else. If you turn on alerts, your browser's maker (Apple, Google, Mozilla or Microsoft) gives the hub a random delivery address for this browser. The hub keeps that address, the topics you choose, the road reports you follow, whether you use a phone and when the address was last used. It does not know your name, email, phone number or location.</p>
      <p style={{ margin: 0 }}>Turning alerts off deletes the address from the hub. Addresses that stop working, or haven't been used for 180 days, are deleted automatically. Alerts state what was posted and link to the record; they are worded the same way for every official. See <Link to="/records/about">how the hub works</Link>.</p>
    </div>

    <SupportNote title="Free to install, free to use">There is no app-store fee and no subscription. Readers cover what alerts and the hub cost to run.</SupportNote>
  </>;
}

function InstallSteps({ os }: { os: ReturnType<typeof platform> }) {
  const [msg, setMsg] = useState('');
  if (canPromptInstall()) {
    return <div className="card">
      <p>Your browser can install the hub directly.</p>
      <button className="btn primary" onClick={async () => setMsg((await promptInstall()) ? 'Installed. Look for the Calloway Hub icon on your Home Screen or app list.' : 'Not installed. You can do it later from this page.')}><Download size={16} /> Install the hub</button>
      {msg && <p className="small" role="status">{msg}</p>}
    </div>;
  }
  if (os === 'ios') {
    return <div className="card">
      <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7 }}>
        <li>Open opencalloway.org in <strong>Safari</strong> (Chrome and Edge on iPhone work too).</li>
        <li>Tap the <strong>Share</strong> button <Share size={15} aria-label="Share icon" /> (at the bottom of the screen in Safari, or next to the address).</li>
        <li>Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li>
        <li>Open the hub from its new <strong>Calloway Hub</strong> icon, then come back to this page to turn on alerts.</li>
      </ol>
      <p className="small muted" style={{ marginBottom: 0 }}>Alerts on iPhone need iOS 16.4 or later and work only from the Home Screen icon. That is Apple's rule for all websites.</p>
    </div>;
  }
  if (os === 'android') {
    return <div className="card">
      <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7 }}>
        <li>Open opencalloway.org in <strong>Chrome</strong>.</li>
        <li>Tap the <strong>⋮</strong> menu at the top right.</li>
        <li>Tap <strong>Add to Home screen</strong> (or <strong>Install app</strong>), then <strong>Install</strong>.</li>
      </ol>
      <p className="small muted" style={{ marginBottom: 0 }}>Samsung Internet: tap the menu, then <strong>Add page to</strong> → <strong>Home screen</strong>. Firefox: menu → <strong>Install</strong>.</p>
    </div>;
  }
  return <div className="card">
    <p><Smartphone size={16} /> The hub is made to be installed on a phone: open <strong>opencalloway.org/app</strong> on your phone for the steps.</p>
    <p className="small muted" style={{ margin: 0 }}>On a computer, Chrome and Edge show an install icon at the right end of the address bar. You can turn on alerts here without installing.</p>
  </div>;
}

function Alerts({ os, installed }: { os: ReturnType<typeof platform>; installed: boolean }) {
  const support = alertSupport();
  const [status, setStatus] = useState<AlertStatus | null>(null);
  const [topics, setTopics] = useState<Topic[]>(defaultAlertTopics);
  const [follow, setFollow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const reports = Object.keys(recall<Record<string, string>>('secrets', {}));
  useEffect(() => {
    if (support !== 'ok') return;
    alertStatus().then((s) => { setStatus(s); if (s.subscribed) { setTopics(s.topics); setFollow(s.following.length > 0 || reports.length === 0); } }).catch(() => setStatus({ subscribed: false, topics: [], following: [] }));
  }, [support]); // eslint-disable-line react-hooks/exhaustive-deps

  if (support === 'install-first') return <div className="card"><p style={{ margin: 0 }}><Bell size={16} /> On iPhone, alerts work after you add the hub to your Home Screen (steps above). Then open it from the icon and come back here.</p></div>;
  if (support === 'unsupported') return <div className="card"><p style={{ margin: 0 }}><BellOff size={16} /> This browser can't receive alerts. {os === 'ios' && !installed ? 'Install the hub first (steps above).' : 'Try Chrome, Edge, Firefox or Safari on an up-to-date phone or computer.'}</p></div>;
  if (support === 'blocked') return <div className="card"><p style={{ margin: 0 }}><BellOff size={16} /> Notifications are blocked for this site. Allow them in your {os === 'ios' ? 'iPhone Settings → Notifications → Calloway Hub' : 'browser\'s site settings'}, then reload this page.</p></div>;

  const on = status?.subscribed ?? false;
  const toggle = (t: Topic) => setTopics((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]));
  const nothingChosen = topics.length === 0 && !(follow && reports.length > 0);
  const save = async () => {
    setBusy(true); setMsg('');
    try { const s = await saveAlerts(topics, follow); setStatus(s); setMsg(on ? 'Saved.' : 'Alerts are on. You can change them here at any time.'); }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Alerts could not be turned on.'); }
    finally { setBusy(false); }
  };
  return <div className="card">
    <p className="small muted" style={{ marginTop: 0 }}>{on ? "Choose the alerts you want and save your changes. New topics can be added here." : "All general alert topics are selected by default. Uncheck any you don’t want, then turn on alerts and allow notifications."} Each alert links to the hub.</p>
    <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="sr-only">Alert topics</legend>
      {TOPICS.map((t) => <label key={t.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 0' }}>
        <input type="checkbox" checked={topics.includes(t.id)} onChange={() => toggle(t.id)} style={{ marginTop: 4 }} />
        <span><strong>{t.label}</strong><br /><span className="small muted">{t.help}</span></span>
      </label>)}
      <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 0' }}>
        <input type="checkbox" checked={follow && reports.length > 0} disabled={reports.length === 0} onChange={() => setFollow(!follow)} style={{ marginTop: 4 }} />
        <span><strong>My road reports</strong><br /><span className="small muted">{reports.length ? `When the status of a report made in this browser changes (${reports.join(', ')}).` : <>Reports you make in this browser are followed automatically. <Link to="/roads/report">Report a road problem</Link>.</>}</span></span>
      </label>
    </fieldset>
    <div className="row" style={{ marginTop: 10 }}>
      <button className="btn primary" disabled={busy || status === null || (!on && nothingChosen)} onClick={save}><Bell size={16} /> {busy ? 'Saving…' : on ? 'Save changes' : 'Turn on alerts'}</button>
      {on && <button className="btn" disabled={busy} onClick={async () => { setBusy(true); setMsg(''); try { await sendTestAlert(); setMsg('Test alert sent. It should arrive within a minute.'); } catch (e) { setMsg(e instanceof Error ? e.message : 'The test could not be sent.'); } finally { setBusy(false); } }}>Send a test alert</button>}
      {on && <button className="btn" disabled={busy} onClick={async () => { setBusy(true); await turnOffAlerts(); setStatus({ subscribed: false, topics: [], following: [] }); setTopics(defaultAlertTopics()); setMsg('Alerts are off and this browser\'s address was deleted from the hub.'); setBusy(false); }}><BellOff size={16} /> Turn off all alerts</button>}
    </div>
    {msg && <p className="small" role="status" style={{ marginBottom: 0 }}>{msg}</p>}
  </div>;
}
