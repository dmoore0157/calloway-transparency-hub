-- City of Murray staging dataset. Existing Fiscal Court tables are untouched.
-- All seed rows begin in review; only published rows reach the public snapshot.
create table hub.city_sources (
  id text primary key,
  label text not null,
  url text not null check (url ~ '^https://'),
  kind text not null check (kind in ('official','news')),
  document_date date,
  checked_at date not null,
  status text not null default 'review' check (status in ('review','published','held')),
  created_at timestamptz not null default now()
);

create table hub.city_finance (
  id text primary key,
  fiscal_year int not null,
  fund text not null,
  flow text not null check (flow in ('revenue','expenditure')),
  label text not null,
  amount numeric(16,2) not null check (amount >= 0),
  basis text not null check (basis in ('audited_actual','adopted_budget','proposed_budget','amended_budget')),
  is_total boolean not null default false,
  source_id text not null references hub.city_sources(id),
  source_page int,
  source_checked_at timestamptz,
  editorial_checked_at timestamptz,
  status text not null default 'review' check (status in ('review','published','held')),
  check (status <> 'published' or (source_checked_at is not null and editorial_checked_at is not null))
);
create index city_finance_fy_idx on hub.city_finance(fiscal_year, fund, flow);

create table hub.city_bodies (
  id text primary key,
  name text not null,
  focus text not null,
  scope text not null check (scope in ('city','shared')),
  source_id text not null references hub.city_sources(id),
  source_checked_at timestamptz,
  editorial_checked_at timestamptz,
  status text not null default 'review' check (status in ('review','published','held')),
  check (status <> 'published' or (source_checked_at is not null and editorial_checked_at is not null))
);

create table hub.city_official_terms (
  id text primary key,
  full_name text not null,
  office text not null check (office in ('mayor','council')),
  term_start date,
  term_end date,
  source_id text not null references hub.city_sources(id),
  source_checked_at timestamptz,
  editorial_checked_at timestamptz,
  status text not null default 'review' check (status in ('review','published','held')),
  check (status <> 'published' or (source_checked_at is not null and editorial_checked_at is not null))
);

create table hub.city_meetings (
  id text primary key,
  body_id text not null references hub.city_bodies(id),
  meeting_date date not null,
  local_time time,
  record_state text not null check (record_state in ('calendar_listed','agenda_available','minutes_pending','minutes_verified')),
  calendar_source_id text not null references hub.city_sources(id),
  agenda_source_id text references hub.city_sources(id),
  minutes_source_id text references hub.city_sources(id),
  source_checked_at timestamptz,
  editorial_checked_at timestamptz,
  status text not null default 'review' check (status in ('review','published','held')),
  check (record_state <> 'minutes_verified' or minutes_source_id is not null),
  check (status <> 'published' or (source_checked_at is not null and editorial_checked_at is not null))
);

create table hub.city_actions (
  id text primary key,
  meeting_id text not null references hub.city_meetings(id),
  action_type text not null,
  summary text not null,
  outcome text not null check (outcome in ('proposed','adopted','rejected','tabled','unknown')),
  vote_detail jsonb,
  source_id text not null references hub.city_sources(id),
  source_page int,
  source_checked_at timestamptz,
  editorial_checked_at timestamptz,
  status text not null default 'review' check (status in ('review','published','held')),
  check (status <> 'published' or (source_checked_at is not null and editorial_checked_at is not null))
);

do $$ declare t text; begin
  foreach t in array array['city_sources','city_finance','city_bodies','city_official_terms','city_meetings','city_actions'] loop
    execute format('alter table hub.%I enable row level security', t);
    execute format('grant select, insert, update, delete on hub.%I to authenticated, service_role', t);
    execute format('create policy city_admin_only on hub.%I for all to authenticated using (hub.is_admin()) with check (hub.is_admin())', t);
  end loop;
end $$;

-- The view is deliberately owner-executed: raw tables have no anon grant.
-- Every subquery filters to published rows and joins to a published source.
create view public.city_snapshot_public as
select jsonb_build_object(
  'government', 'City of Murray',
  'checkedAt', (select max(checked_at)::text from hub.city_sources where status = 'published'),
  'sources', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'url', url, 'kind', kind, 'checkedAt', checked_at) order by id)
    from hub.city_sources where status = 'published'), '[]'::jsonb),
  'facts', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'label', f.label, 'value', f.amount, 'unit', 'USD', 'period', 'FY' || f.fiscal_year || ' actual', 'source', f.source_id, 'flow', f.flow, 'fund', f.fund, 'basis', f.basis, 'sourcePage', f.source_page, 'isTotal', f.is_total) order by f.id)
    from hub.city_finance f join hub.city_sources s on s.id = f.source_id and s.status = 'published' where f.status = 'published'), '[]'::jsonb),
  'council', jsonb_build_object(
    'mayor', (select full_name from hub.city_official_terms where status = 'published' and office = 'mayor' order by term_end desc nulls last limit 1),
    'members', coalesce((select jsonb_agg(full_name order by full_name) from hub.city_official_terms where status = 'published' and office = 'council'), '[]'::jsonb),
    'termEnds', (select max(term_end)::text from hub.city_official_terms where status = 'published'),
    'source', 'council'),
  'boards', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'focus', b.focus, 'source', b.source_id) order by b.name)
    from hub.city_bodies b join hub.city_sources s on s.id = b.source_id and s.status = 'published' where b.status = 'published' and b.id <> 'council'), '[]'::jsonb),
  'meetings', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'body', m.body_id, 'date', m.meeting_date, 'time', m.local_time, 'status', m.record_state, 'source', m.calendar_source_id) order by m.meeting_date desc)
    from hub.city_meetings m join hub.city_bodies b on b.id = m.body_id and b.status = 'published' join hub.city_sources s on s.id = m.calendar_source_id and s.status = 'published' where m.status = 'published'), '[]'::jsonb),
  'actions', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'meeting', a.meeting_id, 'type', a.action_type, 'summary', a.summary, 'outcome', a.outcome, 'vote', a.vote_detail, 'source', a.source_id, 'sourcePage', a.source_page) order by a.id)
    from hub.city_actions a join hub.city_meetings m on m.id = a.meeting_id and m.status = 'published' join hub.city_sources s on s.id = a.source_id and s.status = 'published' where a.status = 'published'), '[]'::jsonb)
) as payload;
grant select on public.city_snapshot_public to anon, authenticated;

-- Initial reviewed source data are inserted below by the deterministic seed generator.

create temporary table city_seed_payload (payload jsonb) on commit drop;
insert into city_seed_payload values ($city${"government":"City of Murray","checkedAt":"2026-12-19","sources":[{"id":"budget","label":"City budget and audit library","url":"https://www.murrayky.gov/Blog/38/budget-audit","kind":"official","checkedAt":"2026-12-19"},{"id":"audit2025","label":"FY2025 audited financial statements, page 55","url":"https://www.murrayky.gov/assets/files/uploads/_20260618093209648_22346e3e1d434a4a96ea1223dddc439e.pdf#page=63","kind":"official","checkedAt":"2026-12-19"},{"id":"council","label":"City Council membership and meeting schedule","url":"https://www.murrayky.gov/Blog/30/city-council","kind":"official","checkedAt":"2026-12-19"},{"id":"calendar","label":"City calendar","url":"https://www.murrayky.gov/FullCalendar","kind":"official","checkedAt":"2026-12-19"},{"id":"clerk","label":"City Clerk and public records","url":"https://www.murrayky.gov/Blog/29/city-clerk","kind":"official","checkedAt":"2026-12-19"},{"id":"minutes","label":"City agendas and minutes","url":"https://www.murrayky.gov/agendaminutes","kind":"official","checkedAt":"2026-12-19"},{"id":"boards","label":"Boards and commissions directory","url":"https://www.murrayky.gov/Blog/27/boards-commissions","kind":"official","checkedAt":"2026-12-19"},{"id":"planning","label":"Planning Commission","url":"https://www.murrayky.gov/Blog/67/planning-commission","kind":"official","checkedAt":"2026-12-19"},{"id":"zoning","label":"Zoning rules and resources","url":"https://www.murrayky.gov/Blog/138/zoning","kind":"official","checkedAt":"2026-12-19"},{"id":"code","label":"Code of ordinances and recently published ordinances","url":"https://www.murrayky.gov/Blog/78/code-of-ordinances","kind":"official","checkedAt":"2026-12-19"},{"id":"parks","label":"Murray–Calloway County Parks Board","url":"https://www.murrayky.gov/Blog/66/park-board","kind":"official","checkedAt":"2026-12-19"},{"id":"fy2027","label":"FY2027 City budget document","url":"https://www.murrayky.gov/assets/files/uploads/_20260617145347289_0d6b44124102428da1fc42560e00d9ee.pdf","kind":"official","checkedAt":"2026-12-19"}],"facts":[{"id":"general-revenue","label":"General Fund revenue","value":16997880,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"revenue","isTotal":true},{"id":"general-spending","label":"General Fund expenditures","value":13857142,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"expenditure","isTotal":true},{"id":"police","label":"Police department","value":3585947,"unit":"USD","period":"FY2025 actual expenditure","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"expenditure","isTotal":false},{"id":"fire","label":"Fire department","value":4577637,"unit":"USD","period":"FY2025 actual expenditure","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"expenditure","isTotal":false},{"id":"streets","label":"Street department","value":1085035,"unit":"USD","period":"FY2025 actual expenditure","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"expenditure","isTotal":false},{"id":"planning","label":"Planning and zoning","value":332465,"unit":"USD","period":"FY2025 actual expenditure","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"expenditure","isTotal":false},{"id":"property-taxes","label":"Property taxes","value":4405138,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"revenue","isTotal":false},{"id":"insurance-tax","label":"Insurance tax","value":2631527,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"revenue","isTotal":false},{"id":"occupational-tax","label":"Occupational tax","value":5254711,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"revenue","isTotal":false},{"id":"franchise-taxes","label":"Franchise taxes","value":193403,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"revenue","isTotal":false},{"id":"business-licenses","label":"Occupational business licenses","value":371165,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"revenue","isTotal":false},{"id":"payments-in-lieu","label":"Payments in lieu of taxes","value":59954,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"revenue","isTotal":false},{"id":"bank-shares","label":"Bank shares","value":238582,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"revenue","isTotal":false},{"id":"permits","label":"Licenses and permits","value":49499,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"revenue","isTotal":false},{"id":"fines-fees","label":"Fines and fees","value":157937,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"revenue","isTotal":false},{"id":"intergovernmental","label":"Intergovernmental revenue","value":18645,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"revenue","isTotal":false},{"id":"interest-revenue","label":"Interest","value":861874,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"revenue","isTotal":false},{"id":"misc-income","label":"Miscellaneous income","value":260136,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"revenue","isTotal":false},{"id":"contributions","label":"Contributions","value":321787,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"revenue","isTotal":false},{"id":"grants-received","label":"Grant funds received","value":2173522,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"revenue","isTotal":false},{"id":"general-government","label":"General government","value":3842165,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"expenditure","isTotal":false},{"id":"debt-principal","label":"Debt service: principal","value":359868,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"expenditure","isTotal":false},{"id":"debt-interest","label":"Debt service: interest","value":74025,"unit":"USD","period":"FY2025 actual","source":"audit2025","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"fund":"General Fund","basis":"audited_actual","sourcePage":55,"flow":"expenditure","isTotal":false}],"council":{"mayor":"Bob Rogers","members":["Jeremy Bell","Johnny Bohannon","Wesley Bolin","Linda Cherry","Joe Darnall","Bonnie Higginson","Thomas Hornbuckle Jr.","Danny Hudspeth","Monty McCuiston","Rose Ross","Alice Rouse","Terry Strieter"],"termEnds":"2026-12-31","source":"council","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"}},"boards":[{"id":"planning","name":"Planning Commission","focus":"Land use, zoning and development recommendations","source":"planning"},{"id":"zoning","name":"Board of Zoning Adjustments","focus":"Variances and conditional uses","source":"boards"},{"id":"parks","name":"Murray–Calloway County Parks Board","focus":"Parks and recreation; shared city and county interest","source":"parks"},{"id":"electric","name":"Electric Plant Board","focus":"Municipal electric system oversight","source":"boards"},{"id":"housing","name":"Housing Authority","focus":"Public housing governance","source":"boards"},{"id":"hospital","name":"Murray–Calloway County Hospital Board","focus":"Hospital governance; shared city and county appointments","source":"boards"}],"review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"},"meetings":[{"id":"council-2026-12-10","body":"council","date":"2026-12-10","time":"18:00","status":"calendar_listed","source":"calendar","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"}},{"id":"planning-2026-12-15","body":"planning","date":"2026-12-15","time":"16:30","status":"calendar_listed","source":"calendar","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"}},{"id":"zoning-2026-12-16","body":"zoning","date":"2026-12-16","time":"16:30","status":"calendar_listed","source":"calendar","review":{"source":"passed","editorial":"passed","checkedAt":"2026-12-19"}}]}$city$::jsonb);

insert into hub.city_sources(id,label,url,kind,checked_at)
select id,label,url,kind,"checkedAt" from jsonb_to_recordset((select payload->'sources' from city_seed_payload))
  as s(id text,label text,url text,kind text,"checkedAt" date)
on conflict (id) do nothing;

insert into hub.city_finance(id,fiscal_year,fund,flow,label,amount,basis,is_total,source_id,source_page,source_checked_at,editorial_checked_at)
select f.id,2025,f.fund,f.flow,f.label,f.value,f.basis,f."isTotal",f.source,f."sourcePage",
  (f.review->>'checkedAt')::timestamptz,(f.review->>'checkedAt')::timestamptz
from jsonb_to_recordset((select payload->'facts' from city_seed_payload))
  as f(id text,label text,value numeric,fund text,flow text,basis text,"isTotal" boolean,source text,"sourcePage" int,review jsonb)
on conflict (id) do nothing;

insert into hub.city_bodies(id,name,focus,scope,source_id,source_checked_at,editorial_checked_at)
values ('council','City Council','Elected city legislative body','city','council','2026-12-19','2026-12-19')
on conflict (id) do nothing;
insert into hub.city_bodies(id,name,focus,scope,source_id,source_checked_at,editorial_checked_at)
select b.id,b.name,b.focus,case when b.id in ('parks','hospital') then 'shared' else 'city' end,b.source,'2026-12-19','2026-12-19'
from jsonb_to_recordset((select payload->'boards' from city_seed_payload))
  as b(id text,name text,focus text,source text)
on conflict (id) do nothing;

insert into hub.city_official_terms(id,full_name,office,term_end,source_id,source_checked_at,editorial_checked_at)
select 'mayor-2026',payload->'council'->>'mayor','mayor','2026-12-31','council','2026-12-19','2026-12-19'
from city_seed_payload on conflict (id) do nothing;
insert into hub.city_official_terms(id,full_name,office,term_end,source_id,source_checked_at,editorial_checked_at)
select 'council-2026-' || ordinality,name,'council','2026-12-31','council','2026-12-19','2026-12-19'
from city_seed_payload, jsonb_array_elements_text(payload->'council'->'members') with ordinality as member(name,ordinality)
on conflict (id) do nothing;

insert into hub.city_meetings(id,body_id,meeting_date,local_time,record_state,calendar_source_id,source_checked_at,editorial_checked_at)
select m.id,m.body,m.date,m.time::time,m.status,m.source,
  (m.review->>'checkedAt')::timestamptz,(m.review->>'checkedAt')::timestamptz
from jsonb_to_recordset((select payload->'meetings' from city_seed_payload))
  as m(id text,body text,date date,time text,status text,source text,review jsonb)
on conflict (id) do nothing;
