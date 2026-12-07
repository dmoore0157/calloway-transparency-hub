import assert from 'node:assert/strict';
import { roadDigest, meetingDigest } from '../supabase/functions/brief-admin/digest.mjs';

const roads = roadDigest([
  { id: 'CT-2026-0002', road_name: 'Edinborough Dr W', description: 'Poor patches and winter debris', status: 'acknowledged', is_new: true },
  { id: 'CT-2026-0003', road_name: 'Hopkins Road', description: 'Bridge concern', status: 'acknowledged', is_new: false },
], [
  { ticket_id: 'CT-2026-0003', kind: 'ai_agency_reply', note: 'Inspector is monitoring the bridge. County tracking not confirmed.', created_at: '2026-12-07T13:00:00Z' },
], 'https://opencalloway.org');
assert.match(roads, /New report: Poor patches/);
assert.match(roads, /Agency response: Inspector is monitoring/);
assert.match(roads, /roads\/tickets\/CT-2026-0003/);

const meeting = meetingDigest([
  { id: 'court-1', kind: 'regular', meeting_date: '2026-12-01', source_doc_id: 'minutes-1', verification: 'verified' },
], [
  { id: 'm1', meeting_id: 'court-1', sequence: 1, summary: 'Approved road funding', outcome: 'passed', mover_id: 'a', seconder_id: 'b', vote_method: 'roll_call', is_routine: false, verification: 'verified' },
  { id: 'm2', meeting_id: 'court-1', sequence: 2, summary: 'Approved agenda', outcome: 'passed', mover_id: 'b', seconder_id: 'a', vote_method: 'voice_unanimous', is_routine: false, verification: 'verified' },
], [
  { motion_id: 'm1', member_id: 'a', value: 'aye' }, { motion_id: 'm1', member_id: 'b', value: 'nay' },
  { motion_id: 'm2', member_id: 'a', value: 'aye' }, { motion_id: 'm2', member_id: 'b', value: 'aye' },
], [{ id: 'a', full_name: 'Ada' }, { id: 'b', full_name: 'Ben' }], [{ id: 'minutes-1', url: 'https://example.gov/minutes.pdf' }], 'https://opencalloway.org');
assert.match(meeting, /Moved by Ada, seconded by Ben/);
assert.match(meeting, /Ada: aye, Ben: nay/);
assert.match(meeting, /individual votes not separately recorded/);
assert.equal((meeting.match(/Ada: aye/g) ?? []).length, 1);
assert.match(meeting, /Official minutes: https:\/\/example.gov\/minutes.pdf/);
console.log('brief digest: road updates, named roll call, and voice vote attribution passed');
