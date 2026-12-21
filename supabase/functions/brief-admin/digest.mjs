// Render only stored records. Avoid inferring individual votes from a voice vote.
const clean = (value, max = 220) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function roadDigest(tickets, events, site) {
  const byId = new Map(tickets.map((t) => [t.id, { ticket: t, events: [] }]));
  for (const event of events) {
    const item = byId.get(event.ticket_id);
    if (item) item.events.push(event);
  }
  const items = [...byId.values()].filter((x) => x.ticket.is_new || x.events.length);
  if (!items.length) return 'No new road reports or recorded updates this period.';
  return items.map(({ ticket: t, events: updates }) => {
    const latestReply = updates.filter((e) => e.kind === 'ai_agency_reply').sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const newLine = t.is_new ? `New report: ${clean(t.description, 200)} ` : '';
    const response = latestReply ? `Agency response: ${clean(latestReply.note, 550)} ` : updates.length ? `Latest update: ${clean(updates.sort((a, b) => b.created_at.localeCompare(a.created_at))[0].note || updates[0].to_status?.replace(/_/g, ' '), 260)}. ` : '';
    return `• ${clean(t.road_name || t.location_text, 80)} (${t.id}; hub status: ${t.status.replace(/_/g, ' ')}). ${newLine}${response}\nTicket and full timeline: ${site}/roads/tickets/${encodeURIComponent(t.id)}/`;
  }).join('\n\n');
}

export function meetingDigest(meetings, motions, votes, members, documents, site) {
  if (!meetings.length) return 'No newly available Fiscal Court minutes this period. Browse all meetings and votes: ' + site + '/decisions/meetings/';
  const people = new Map(members.map((m) => [m.id, m.full_name]));
  const docs = new Map(documents.map((d) => [d.id, d]));
  const votesByMotion = new Map();
  for (const v of votes) {
    if (!votesByMotion.has(v.motion_id)) votesByMotion.set(v.motion_id, []);
    votesByMotion.get(v.motion_id).push(v);
  }
  return meetings.map((meeting) => {
    const all = motions.filter((m) => m.meeting_id === meeting.id && !['rejected', 'disputed'].includes(m.verification)).sort((a, b) => a.sequence - b.sequence);
    const priority = (m) => (m.vote_method === 'roll_call' || m.vote_method === 'voice_with_nays' ? 2 : 0) + (m.is_routine ? 0 : 1);
    const selected = [...all].sort((a, b) => priority(b) - priority(a) || a.sequence - b.sequence).slice(0, 7).sort((a, b) => a.sequence - b.sequence);
    const actionLines = selected.map((m) => {
      const mover = m.mover_id ? `Moved by ${people.get(m.mover_id) ?? m.mover_id}` : 'Mover not recorded';
      const seconder = m.seconder_id ? `seconded by ${people.get(m.seconder_id) ?? m.seconder_id}` : 'seconder not recorded';
      const recorded = m.vote_method === 'roll_call' ? (votesByMotion.get(m.id) ?? []).filter((v) => ['aye', 'nay', 'abstain'].includes(v.value)).map((v) => `${people.get(v.member_id) ?? v.member_id}: ${v.value}`).join(', ') : '';
      const method = m.vote_method === 'voice_unanimous' ? 'unanimous voice vote; individual votes not separately recorded' : m.vote_method === 'roll_call' ? `roll call${recorded ? ` — ${recorded}` : '; individual votes not available'}` : clean(m.result_label || m.vote_method.replace(/_/g, ' '), 100);
      const caveat = m.verification !== 'verified' ? ' (hub extraction; check the minutes)' : '';
      return `  • ${clean(m.summary || m.text, 220)} — ${m.outcome}; ${mover}, ${seconder}. ${method}${caveat}.`;
    });
    const document = docs.get(meeting.source_doc_id);
    const source = /^https:\/\//.test(document?.url ?? '') ? `Official minutes: ${document.url}` : 'Official minutes link not yet available';
    const caveat = meeting.verification !== 'verified' ? 'Hub extraction; check the official minutes. ' : '';
    const more = all.length > selected.length ? `\n  ${all.length - selected.length} more motions in the full meeting record.` : '';
    return `• Fiscal Court ${meeting.kind} meeting, ${meeting.meeting_date}. ${caveat}${all.length} recorded motions.\n${actionLines.join('\n') || `  ${clean(meeting.summary?.[0] || 'No verified motion detail available.', 200)}`}${more}\n${source}\nFull hub record: ${site}/decisions/meetings/${encodeURIComponent(meeting.id)}/`;
  }).join('\n\n');
}
