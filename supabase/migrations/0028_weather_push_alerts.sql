-- Weather alerts for the installable hub. The push function's `weather` action reads the National Weather Service
-- alerts the Today page already shows and alerts each new event once (hub.push_seen) to devices that chose the
-- Weather alerts topic. Devices that already had alerts on are opted in below (owner's decision, Dec 30, 2026); each can
-- untick the topic on the Get the app and alerts page.

-- Opt in every device that already has alerts on. Safe to run again.
update hub.push_subscriptions set topics = array_append(topics, 'weather') where not (topics @> array['weather']);

-- Check every minute. The action throttles itself to one run a minute, so a missed or doubled call does no harm.
select cron.unschedule('push-weather') where exists (select 1 from cron.job where jobname = 'push-weather');
select cron.schedule('push-weather', '* * * * *', $job$
  select net.http_post(
    url := 'https://ccvfdtgjwwjfrzcvocom.supabase.co/functions/v1/push',
    body := '{"action":"weather"}'::jsonb,
    headers := '{"Content-Type":"application/json"}'::jsonb,
    timeout_milliseconds := 30000
  );
$job$);

-- Let the Hub owner address a custom notice to the Weather alerts audience (Admin -> Notifications).
alter table hub.push_custom drop constraint if exists push_custom_audience_check;
alter table hub.push_custom add constraint push_custom_audience_check
  check (audience in ('announcements','weather','news','calendar','calendar_reminders','meetings','minutes','brief'));

-- Count the new topic on Admin -> Notifications. Same function as 0023 with 'weather' added to the topic list.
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
    'topics',(select jsonb_object_agg(t, (select count(*) from hub.push_subscriptions where topics @> array[t])) from unnest(array['announcements','weather','news','calendar','calendar_reminders','meetings','minutes','brief']) t),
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
