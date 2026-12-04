-- The Calloway Brief: sourced editorial queue, subscriptions, and issue history.
create table hub.brief_stories (
  id text primary key,
  category text not null,
  title text not null,
  published_at date not null,
  source text not null,
  source_url text not null check (source_url ~ '^https://'),
  summary text not null,
  image_url text,
  image_credit text,
  record_url text,
  featured boolean not null default false,
  priority integer not null default 50,
  status text not null default 'draft' check (status in ('draft','review','published','held','retracted')),
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'published' or (reviewed_by is not null and reviewed_at is not null))
);
create index brief_stories_published_idx on hub.brief_stories(published_at desc) where status = 'published';
alter table hub.brief_stories enable row level security;
grant usage on schema hub to anon;
create policy brief_published_read on hub.brief_stories for select to anon, authenticated using (status = 'published');
create policy brief_admin_read on hub.brief_stories for select to authenticated using (hub.is_admin());
create policy brief_admin_write on hub.brief_stories for all to authenticated using (hub.is_admin()) with check (hub.is_admin());
grant select on hub.brief_stories to anon;
grant select, insert, update, delete on hub.brief_stories to authenticated;
grant all on hub.brief_stories to service_role;

-- No public select grant: email addresses and tokens stay on the server.
create table hub.brief_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  topics text[] not null default array['County','Schools','City'],
  frequency text not null default 'weekly' check (frequency in ('weekly','monthly')),
  status text not null default 'pending' check (status in ('pending','active','unsubscribed')),
  confirmation_hash text not null,
  unsubscribe_token text not null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table hub.brief_subscribers enable row level security;
grant select, insert, update, delete on hub.brief_subscribers to service_role;
create index brief_subscribers_active_idx on hub.brief_subscribers(status, frequency);

create table hub.brief_issues (
  id uuid primary key default gen_random_uuid(),
  subject text not null,
  body text not null,
  status text not null default 'draft' check (status in ('draft','approved','sending','sent')),
  frequency text not null default 'weekly' check (frequency in ('weekly','monthly')),
  created_at timestamptz not null default now(),
  approved_by text,
  approved_at timestamptz,
  sent_at timestamptz
);
alter table hub.brief_issues enable row level security;
create policy brief_issues_admin on hub.brief_issues for all to authenticated using (hub.is_admin()) with check (hub.is_admin());
grant select, insert, update, delete on hub.brief_issues to authenticated, service_role;
create table hub.brief_deliveries (
  issue_id uuid not null references hub.brief_issues(id),
  subscriber_id uuid not null references hub.brief_subscribers(id),
  sent_at timestamptz,
  provider_id text,
  error text,
  primary key (issue_id, subscriber_id)
);
alter table hub.brief_deliveries enable row level security;
grant select, insert, update, delete on hub.brief_deliveries to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brief-images', 'brief-images', true, 5242880, array['image/webp'])
on conflict (id) do nothing;
create policy brief_images_public on storage.objects for select to anon, authenticated using (bucket_id = 'brief-images');

-- Launch links and summaries were checked against their original publisher during preview review.
insert into hub.brief_stories(id, category, title, published_at, source, source_url, summary, image_url, image_credit, record_url, featured, priority, status, reviewed_by, reviewed_at) values
('seek-funding','Schools','Both Calloway school systems face lower projected state funding','2026-10-27','WKMS','https://www.wkms.org/education/2026-10-27/analysis-finds-seek-formula-funding-is-expected-to-go-down-at-nearly-all-ky-school-districts','Preliminary SEEK estimates show projected reductions for Calloway County Schools and Murray Independent. The final state amounts are still to come.','schools-illustration.webp','AI editorial illustration',null,true,1,'published','launch editorial review',now()),
('election-2026','County','Calloway County 2026 general election results','2026-11-03','WKMS election tracker','https://www.wkms.org/interactives-tools/2026-11-03/2026-general-election-results-calloway-county','Review the county results in WKMS’s election tracker, then explore offices and leaders in the hub.','election-illustration.webp','AI editorial illustration','/leaders/elections/2026-general',true,2,'published','launch editorial review',now()),
('candidate-interviews','County','Hear from the county judge executive candidates','2026-10-13','WKMS','https://www.wkms.org/government-politics/2026-10-13/2026-calloway-county-judge-executive-general-election','Interviews with the candidates remain useful context for following their statements after the election.','candidates-illustration.webp','AI editorial illustration',null,true,3,'published','launch editorial review',now()),
('parks-2026','County','County commits $45,000 to parks through December','2026-06-24','The Murray Sentinel','https://themurraysentinel.org/imes-commits-45000-to-parks-through-december/','Background reporting on a county commitment to parks funding through 2026.','parks-illustration.webp','AI editorial illustration',null,false,9,'published','launch editorial review',now()),
('city-budget-2026','City','Murray City Council adopts budget and other ordinances','2026-06-15','The Murray Sentinel','https://themurraysentinel.org/murray-city-council-passes-budget-other-ordinances/','The city budget vote and related ordinances, reported by The Murray Sentinel.','city-budget-illustration.webp','AI editorial illustration',null,false,9,'published','launch editorial review',now())
on conflict (id) do nothing;
