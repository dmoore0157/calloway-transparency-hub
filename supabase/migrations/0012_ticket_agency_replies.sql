-- Keep the original correspondence private. The public timeline contains only the AI summary.
create table hub.ticket_agency_replies (
  id uuid primary key default gen_random_uuid(),
  ticket_id text not null references hub.tickets(id) on delete cascade,
  source_hash text not null,
  source_text text not null,
  sender text not null,
  received_on date not null,
  summary text not null,
  county_reference text,
  tracking_confirmed boolean not null default false,
  event_id bigint references hub.ticket_events(id),
  created_by text not null,
  created_at timestamptz not null default now(),
  unique (ticket_id, source_hash)
);
create index ticket_agency_replies_ticket_idx on hub.ticket_agency_replies(ticket_id, created_at desc);
alter table hub.ticket_agency_replies enable row level security;
grant select, insert, update, delete on hub.ticket_agency_replies to service_role;
