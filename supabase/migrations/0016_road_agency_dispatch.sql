-- Private agency correspondence; no public grants or views expose message bodies or reporter contacts.
create table hub.road_agency_dispatches (
  id uuid primary key default gen_random_uuid(),
  ticket_id text not null references hub.tickets(id) on delete cascade,
  agency text not null check (agency in ('county', 'city_murray')),
  channel text not null check (channel in ('email', 'web_form')),
  recipient text,
  reply_address text,
  provider_message_id text,
  state text not null default 'pending' check (state in ('pending', 'sent', 'failed', 'acknowledged')),
  sent_at timestamptz,
  acknowledged_at timestamptz,
  error_code text,
  created_at timestamptz not null default now(),
  unique (ticket_id, agency, channel)
);
create index road_agency_dispatch_ticket_idx on hub.road_agency_dispatches(ticket_id, created_at desc);
alter table hub.road_agency_dispatches enable row level security;
grant select, insert, update on hub.road_agency_dispatches to service_role;

create table hub.road_agency_inbound (
  provider_email_id text primary key,
  ticket_id text references hub.tickets(id) on delete set null,
  agency text check (agency in ('county', 'city_murray')),
  sender text not null,
  recipient text not null,
  sender_authenticated boolean not null default false,
  subject text,
  body text,
  state text not null default 'pending' check (state in ('pending', 'processing', 'review', 'notified', 'ignored')),
  summary text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);
create index road_agency_inbound_ticket_idx on hub.road_agency_inbound(ticket_id, received_at desc);
alter table hub.road_agency_inbound enable row level security;
grant select, insert, update on hub.road_agency_inbound to service_role;
