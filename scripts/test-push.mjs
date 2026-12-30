import assert from 'node:assert/strict';
import { calendarAlerts, storyAlert, briefAlert, briefLinkCorrection, DAY } from '../supabase/functions/push/alerts.ts';

const now = Date.parse('2026-12-24T16:00:00Z');
const story = { id: 'old-source / new-story', title: 'A public record', source: 'Local publisher', summary: 'Sourced summary' };
const news = storyAlert(story);
assert.equal(news.topic, 'news');
assert.equal(news.url, '/brief/story/old-source%20%2F%20new-story/');
assert.equal(news.key, storyAlert({ ...story, title: 'Corrected title' }).key);
assert.equal(news.body, 'Local publisher: Sourced summary');

const publicEvent = { id: 'city', kind: 'public_meeting', title: 'Council meeting', all_day: false, start: '2026-12-25T09:00:00-06:00', location: 'City Hall' };
const future = { ...publicEvent, id: 'later', title: 'Library event', start: '2026-12-26T18:00:00-06:00' };
const old = { ...publicEvent, id:'past', start:'2026-12-23T18:00:00-06:00' };
const special = { ...publicEvent, id: 'special', title: 'Special meeting' };
const county = {...publicEvent, uid:'county-old-uid', title:'County board'};
const result = calendarAlerts([county], [publicEvent, future, old, special], now);
assert.equal(result.scheduled.length, 3);
assert.equal(result.reminders.length, 3);
assert.ok(result.reminders.some(a => a.scheduleKey === 'special:special'));
assert.ok(result.reminders.some(a => a.body.includes('9:00 AM CST') && a.body.includes('City Hall')));
assert.ok(!result.reminders.some(a => a.title.includes('Library')));
assert.equal(calendarAlerts([{ ...county, uid: 'changed-feed-uid' }], [], now).scheduled[0].key, result.scheduled[0].key);
assert.notEqual(calendarAlerts([], [{ ...publicEvent, start: '2026-12-26T09:00:00-06:00' }], now).scheduled[0].key, result.scheduled[1].key);
assert.equal(calendarAlerts([county], [{ ...publicEvent, title: county.title }], now).scheduled.length, 1);
const summer = { id: 'summer', kind: 'community', title: 'Festival', start: '2027-07-04', all_day: true };
assert.equal(calendarAlerts([], [summer], Date.parse('2027-07-03T17:00:00Z') - 1).reminders.length, 0);
assert.equal(calendarAlerts([], [summer], Date.parse('2027-07-03T17:00:00Z')).reminders.length, 1);
assert.equal(calendarAlerts([], [summer], Date.parse('2027-07-03T17:00:00Z') + DAY).reminders.length, 0);
console.log('Push alert payload, stable keys, date/time, upcoming windows and deduplication tests passed.');

import { customPayload, uuidValid } from '../supabase/functions/push/custom.ts';
const payload = {audience:'announcements',title:'Test preview',body:'Public update',url:'https://opencalloway.org/decisions/calendar/'};
assert.equal(customPayload(payload).url,'/decisions/calendar/');
assert.equal(customPayload({...payload,url:''}).url,'/');
for (const url of ['https://evil.example/','//evil.example/','https://opencalloway.org//evil.example','/admin/notifications','/brief/admin','/brief/%61dmin','/admin%2fnotifications','/brief?token=secret','https://opencalloway.org.evil.example/']) assert.equal(customPayload({...payload,url}),null,url);
assert.equal(customPayload({...payload,audience:'ticket'}),null);
assert.equal(customPayload({...payload,title:'x'.repeat(81)}),null);
assert.equal(customPayload({...payload,body:'send\nnow'}),null);
assert.equal(uuidValid('12345678-1234-1234-1234-123456789abc'),true);
assert.equal(uuidValid('not-id'),false);
console.log('Custom alert validation tests passed (no sends).');


const issue={id:'47c9dfbf-a041-4b29-979c-82a1ec003236',subject:'The Calloway Brief · 2026-12-28 · weekly',sent_at:'2026-12-28T16:31:00Z'};
const notice=briefAlert(issue);
assert.equal(notice.url,'/brief/issues/?issue='+issue.id);
assert.equal(notice.key,'brief:'+issue.id);
assert.equal(briefAlert({...issue,subject:'New title'}).key,notice.key);
const alertTime=Date.parse('2026-12-28T16:33:00Z'),oldNotice={url:'/brief',delivered:6,created_at:'2026-12-28T16:31:33Z'};
const correction=briefLinkCorrection(issue,oldNotice,alertTime);
assert.equal(correction.url,notice.url);assert.equal(correction.tag,notice.key);assert.equal(correction.key,'brief-link-correction:'+issue.id);
assert.equal(briefLinkCorrection(issue,{...oldNotice,url:notice.url},alertTime),null);
assert.equal(briefLinkCorrection(issue,{...oldNotice,delivered:0},alertTime),null);
assert.equal(briefLinkCorrection(issue,oldNotice,alertTime+DAY),null);
console.log('Newsletter-specific deep links and bounded, deduplicated legacy-link correction passed.');

import { weatherAlerts } from '../supabase/functions/push/alerts.ts';
const wxNow = Date.parse('2026-12-30T16:20:00Z');
const tornado = { id: 'urn:oid:2.49.0.1.840.0.aaa', event: 'Tornado Warning', status: 'Actual', messageType: 'Alert', severity: 'Extreme', sent: '2026-12-30T10:15:00-06:00', expires: '2026-12-30T11:00:00-06:00', ends: '2026-12-30T11:00:00-06:00', headline: 'Tornado Warning issued December 30 at 10:15AM CST until December 30 at 11:00AM CST by NWS Paducah KY', parameters: { VTEC: ['/O.NEW.KPAH.TO.W.0012.261230T1615Z-261230T1700Z/'] }, references: [] };
const [wx] = weatherAlerts([tornado], wxNow);
assert.equal(wx.topic, 'weather');
assert.equal(wx.key, 'weather:2026:KPAH.TO.W.0012');
assert.equal(wx.title, 'Weather alert: Tornado Warning');
assert.equal(wx.body, tornado.headline);
assert.equal(wx.url, '/');
assert.equal(wx.urgency, 'high');
assert.equal(wx.ttl, 40 * 60);
// A continuation is a new NWS message for the same event: same key, so it is not sent twice.
const continued = { ...tornado, id: 'urn:oid:2.49.0.1.840.0.bbb', messageType: 'Update', sent: '2026-12-30T10:30:00-06:00', parameters: { VTEC: ['/O.CON.KPAH.TO.W.0012.000000T0000Z-261230T1700Z/'] }, references: [{ sent: tornado.sent }] };
assert.equal(weatherAlerts([continued], wxNow)[0].key, wx.key);
assert.equal(weatherAlerts([tornado, continued], wxNow).length, 1);
// An event that began last year keeps last year's key after New Year.
const storm = { id: 'urn:c', event: 'Winter Storm Warning', status: 'Actual', messageType: 'Update', severity: 'Severe', sent: '2027-01-01T03:00:00-06:00', ends: '2027-01-02T06:00:00-06:00', headline: 'Winter Storm Warning', parameters: { VTEC: ['/O.CON.KPAH.WS.W.0009.000000T0000Z-270102T1200Z/'] }, references: [{ sent: '2026-12-31T09:00:00-06:00' }] };
assert.equal(weatherAlerts([storm], Date.parse('2027-01-01T10:00:00Z'))[0].key, 'weather:2026:KPAH.WS.W.0009');
// A watch upgraded to a warning is a new event; the ended watch is not the key.
const upgrade = { ...storm, id: 'urn:d', parameters: { VTEC: ['/O.UPG.KPAH.WS.A.0004.000000T0000Z-270102T1200Z/', '/O.NEW.KPAH.WS.W.0009.270101T0900Z-270102T1200Z/'] }, references: [] };
assert.equal(weatherAlerts([upgrade], Date.parse('2027-01-01T10:00:00Z'))[0].key, 'weather:2027:KPAH.WS.W.0009');
// Never alerted: tests, exercises, cancellations, expirations and messages already past their end.
for (const skip of [{ status: 'Test' }, { status: 'Exercise' }, { messageType: 'Cancel' }, { parameters: { VTEC: ['/O.CAN.KPAH.TO.W.0012.000000T0000Z-261230T1700Z/'] } }, { parameters: { VTEC: ['/O.EXP.KPAH.TO.W.0012.000000T0000Z-261230T1700Z/'] } }, { parameters: { VTEC: ['/T.NEW.KPAH.TO.W.0012.261230T1615Z-261230T1700Z/'] } }, { ends: '2026-12-30T10:19:00-06:00' }, { id: '' }, { event: '' }])
  assert.equal(weatherAlerts([{ ...tornado, ...skip }], wxNow).length, 0, JSON.stringify(skip));
// No event number (Special Weather Statement): keyed by message, normal urgency, default wording, bounded lifetime.
const [sps] = weatherAlerts([{ id: 'urn:sps', event: 'Special Weather Statement', status: 'Actual', messageType: 'Alert', severity: 'Moderate', sent: '2026-12-30T10:00:00-06:00', headline: null, parameters: {} }], wxNow);
assert.equal(sps.key, 'weather:urn:sps');
assert.equal(sps.urgency, 'normal');
assert.equal(sps.ttl, 6 * 3600);
assert.ok(sps.body.startsWith('Special Weather Statement from the National Weather Service'));
assert.deepEqual(weatherAlerts([{}, null, { id: 'x' }], wxNow), []);
console.log('Weather alert keys (one per event), skipped tests and cancellations, urgency and lifetime tests passed.');
