-- Owner-only notification broadcasts and aggregate adoption metrics. No new visitor identifiers.
create table if not exists hub.push_custom (
  id uuid primary key default gen_random_uuid(),
  actor_email text not null,
  audience text not null check (audience in ('announcements','news','calendar','calendar_reminders','meetings','minutes','brief')),
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 200),
  url text not null,
  recipients integer not null check (recipients >= 0),
  delivered integer,
  removed integer,
  status text not null default 'draft' check (status in ('draft','sending','sent','uncertain')),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
alter table hub.push_custom enable row level security;
revoke all on hub.push_custom from public, anon, authenticated;
grant select,insert,update,delete on hub.push_custom to service_role;

-- Feature interactions use the existing daily anonymous visitor code and bot filtering.
-- No URLs, message contents, ticket IDs, search terms or recipient identities are stored here.
create table if not exists hub.tool_events (
  day date not null default (now() at time zone 'America/Chicago')::date,
  minute timestamptz not null default date_trunc('minute',now()),
  visitor text not null,
  kind text not null check(kind in ('share','calendar_export','calendar_subscribe','data_download','story_save')),
  primary key(day,minute,visitor,kind)
);
alter table hub.tool_events enable row level security;
revoke all on hub.tool_events from public, anon, authenticated;
create or replace function public.track_tool(p_kind text)
returns void language plpgsql security definer set search_path = pg_catalog, hub as $$
declare v text;
begin
  if p_kind is null or p_kind not in ('share','calendar_export','calendar_subscribe','data_download','story_save') then return; end if;
  v := hub.visitor_hash();
  if v is null then return; end if;
  insert into hub.tool_events(visitor,kind) values(v,p_kind) on conflict do nothing;
end $$;
revoke all on function public.track_tool(text) from public;
grant execute on function public.track_tool(text) to anon, authenticated;
select cron.schedule('tool-events-purge','27 5 * * *',$job$delete from hub.tool_events where day < (now() at time zone 'America/Chicago')::date - 90; delete from hub.push_custom where status='draft' and created_at < now()-interval '1 day';$job$);

-- Deliberately expose only aggregates to the service-role edge function. Raw analytics
-- tables are not granted to service_role; the restricted definer runs the same bot filter.
create or replace function hub.admin_push_dashboard(p_days integer default 30)
returns jsonb language sql stable security definer set search_path = pg_catalog, hub as $$
  with bounds as (
    select (now() at time zone 'America/Chicago')::date - greatest(least(coalesce(p_days,30),90),1) + 1 as since
  ), auto as (select * from hub.automated_visitor_days((select since from bounds))),
  pv as (
    select p.* from hub.page_views p, bounds
    where p.day >= bounds.since and p.path !~* '\.[a-z0-9]{2,5}$' and p.path !~ '(^|/)admin(/|$)'
    and not exists (select 1 from auto a where a.visitor=p.visitor and a.day=p.day)
  ), feature_views as (
    select case
      when path='/decisions/calendar' or path like '/decisions/calendar/%' then 'Calendar'
      when path='/brief' or path like '/brief/%' then 'Local news & Brief'
      when path='/app' or path like '/app/%' then 'Install & alerts'
      when path='/ask' or path like '/ask/%' then 'Ask the records'
      when path='/roads/report' or path like '/roads/report/%' then 'Road reporting form'
      when path='/roads' or path like '/roads/%' then 'Road tracker & maps'
      when path='/feedback' or path like '/feedback/%' then 'Feedback & ideas'
      when section='city' then 'City of Murray'
      when section='decisions' then 'Meetings & votes'
      when section='money' then 'Budgets & spending'
      when section='leaders' then 'Officials & promises'
      when section='records' then 'Public records'
      when section='home' then 'Home'
      else 'Other public pages' end as tool, visitor, day from pv
  ), log_window as (
    select * from hub.push_log where created_at >= ((select since from bounds)::timestamp at time zone 'America/Chicago')
  ), search_final as (
    select s.* from hub.site_searches s, bounds where s.day>=bounds.since
    and not exists (select 1 from auto a where a.visitor=s.visitor and a.day=s.day)
    and not exists (select 1 from hub.site_searches l where l.visitor=s.visitor and l.day=s.day and l.term<>s.term and l.term like s.term || '%')
  )
  select jsonb_build_object(
    'since',(select since from bounds),
    'subscriptions',(select count(*) from hub.push_subscriptions),
    'installed',(select count(*) from hub.push_subscriptions where installed),
    'topics',(select jsonb_object_agg(t, (select count(*) from hub.push_subscriptions where topics @> array[t])) from unnest(array['announcements','news','calendar','calendar_reminders','meetings','minutes','brief']) t),
    'road_followers',(select count(*) from hub.push_subscriptions where cardinality(tickets)>0),
    'platforms',(select coalesce(jsonb_object_agg(platform,n),'{}') from (select coalesce(platform,'other') platform,count(*) n from hub.push_subscriptions group by 1) p),
    'delivery',(select coalesce(jsonb_agg(r),'[]') from (select topic,count(*) notices,coalesce(sum(recipients),0) recipients,coalesce(sum(delivered),0) delivered,coalesce(sum(removed),0) removed from log_window group by topic order by topic) r),
    'recent',(select coalesce(jsonb_agg(r order by r.created_at desc),'[]') from (select id,created_at,topic,title,recipients,delivered,removed from log_window order by created_at desc limit 50) r),
    'features',(select coalesce(jsonb_agg(r order by r.views desc),'[]') from (select tool,count(*) views,count(distinct (visitor,day)) visitor_days from feature_views group by tool) r),
    'actions',jsonb_build_object(
      'app_opens',(select count(*) from pv where referrer='installed-app'),
      'searches',(select count(*) from search_final),
      'questions',(select count(*) from hub.ai_answers where created_at >= ((select since from bounds)::timestamp at time zone 'America/Chicago')),
      'road_reports',(select count(*) from hub.tickets where created_at >= ((select since from bounds)::timestamp at time zone 'America/Chicago')),
      'ideas',(select count(*) from hub.ideas where created_at >= ((select since from bounds)::timestamp at time zone 'America/Chicago')),
      'newsletter_active',(select count(*) from hub.brief_subscribers where status='active'),
      'shares',(select count(*) from hub.tool_events e where kind='share' and day >= (select since from bounds) and not exists(select 1 from auto a where a.visitor=e.visitor and a.day=e.day)),
      'calendar_exports',(select count(*) from hub.tool_events e where kind='calendar_export' and day >= (select since from bounds) and not exists(select 1 from auto a where a.visitor=e.visitor and a.day=e.day)),
      'calendar_subscribe_clicks',(select count(*) from hub.tool_events e where kind='calendar_subscribe' and day >= (select since from bounds) and not exists(select 1 from auto a where a.visitor=e.visitor and a.day=e.day)),
      'data_downloads',(select count(*) from hub.tool_events e where kind='data_download' and day >= (select since from bounds) and not exists(select 1 from auto a where a.visitor=e.visitor and a.day=e.day)),
      'story_saves',(select count(*) from hub.tool_events e where kind='story_save' and day >= (select since from bounds) and not exists(select 1 from auto a where a.visitor=e.visitor and a.day=e.day)),
      'newsletter_new',(select count(*) from hub.brief_subscribers where status='active' and confirmed_at >= ((select since from bounds)::timestamp at time zone 'America/Chicago'))
    )
  );
$$;
revoke all on function hub.admin_push_dashboard(integer) from public, anon, authenticated;
grant execute on function hub.admin_push_dashboard(integer) to service_role;
