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
