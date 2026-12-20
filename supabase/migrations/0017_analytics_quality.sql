-- Traffic counts: keep crawlers, file paths and editor screens out of the visitor report.
--
-- What the first six weeks of data showed (2026-11-08 to 2026-12-20):
--   * On Dec 6 and 7, ten "visitors" each opened 19 to 240 different motion and meeting pages, one after another,
--     never returning to any page. Those are crawlers running a real browser, so the user-agent filter in
--     hub.visitor_hash() did not catch them. They made up 659 of the 913 page views on those two days.
--   * Files and editor screens were counted as pages: /robots.txt, /sitemap.xml, /sitemap-index.xml, an image under
--     /brief-images/ and /brief/admin (only paths starting with /admin were skipped).
--   * The hub reloading itself after a new version is published counted as another view of the same page.
--
-- Changes (no rows are deleted; the report filters instead, so it also cleans up the days already recorded):
--   1. page_views.entry: whether the view was a full page load (true) or a link followed inside the hub (false).
--      Crawlers load every page directly; residents mostly follow links. Null on rows recorded before this change.
--   2. track_view() takes p_entry and skips file paths and any /admin screen. The old three-argument call from
--      browsers still running the previous build keeps working through the default.
--   3. More crawler and automation user agents are dropped.
--   4. hub.automated_visitor_days(): visitor-days that look automated:
--        - 15 or more views on the day and at least 90% of them different pages (reading straight through the site), or
--        - 8 or more direct page loads recorded with the entry flag, and at least 80% of that visitor's views loaded
--          directly instead of by following links.
--      analytics_summary() leaves those out, leaves out file paths and editor screens, and reports what it left out.
-- The browser side (src/lib/track.ts) also stops counting automated browsers (navigator.webdriver), signed-in
-- editors, the hub's own reloads, and pages opened in a background tab or closed within a second.

alter table hub.page_views add column if not exists entry boolean;

create or replace function hub.visitor_hash() returns text
language plpgsql security definer set search_path = hub, extensions, public as $$
declare
  h json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  ua text := coalesce(h->>'user-agent', '');
  ip text := coalesce(nullif(split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1), ''), h->>'cf-connecting-ip', h->>'x-real-ip', '');
  d date := (now() at time zone 'America/Chicago')::date;
  s bytea;
begin
  if ua = '' or ua ~* '(bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|embedly|whatsapp|curl|wget|python|node-fetch|axios|go-http|java/|okhttp|monitor|uptime|pingdom|scan|phantom|electron|playwright|puppeteer|selenium|webdriver|cypress|scrapy|httpclient|libwww|firecrawl|apify|googleother|inspectiontool|google-read-aloud|feedfetcher|validator|checker|archiver|ia_archiver|semrush|ahrefs|mj12|dataforseo|seranking|screaming frog|siteaudit|chrome-lighthouse|gtmetrix|pagespeed|daum|yeti|petal|bytespider|perplexity|anthropic|claude|gptbot|chatgpt|oai-search|cohere|diffbot|ccbot|meta-external)' then
    return null;
  end if;
  insert into hub.analytics_salts (day) values (d) on conflict (day) do nothing;
  select salt into s from hub.analytics_salts where day = d;
  return encode(extensions.digest(s || convert_to(ip || '|' || ua, 'UTF8'), 'sha256'), 'hex');
end $$;
revoke all on function hub.visitor_hash() from public, anon, authenticated;

drop function if exists public.track_view(text, text, text);
create or replace function public.track_view(p_path text, p_referrer text default null, p_device text default 'desktop', p_entry boolean default null)
returns void language plpgsql security definer set search_path = hub, public as $$
declare v text := hub.visitor_hash(); clean text; sec text; ref text; dev text;
begin
  if v is null then return; end if;
  clean := left(regexp_replace(coalesce(p_path, '/'), '[?#].*$', ''), 200);
  if clean = '' or clean !~ '^/' then clean := '/' || clean; end if;
  if clean <> '/' then clean := regexp_replace(clean, '/+$', ''); end if;  -- "/money/" and "/money" are one page
  if clean ~* '\.[a-z0-9]{2,5}$' or clean ~ '(^|/)admin(/|$)' then return; end if;  -- files and editor screens
  sec := coalesce(nullif(split_part(clean, '/', 2), ''), 'home');
  ref := nullif(left(lower(regexp_replace(coalesce(p_referrer, ''), '^www\.', '')), 120), '');
  dev := case when p_device in ('phone', 'tablet', 'desktop') then p_device else 'desktop' end;
  insert into hub.page_views (path, section, referrer, device, visitor, new_visit, entry)
  values (clean, sec, ref, dev, v, not exists (select 1 from hub.page_views pv where pv.visitor = v and pv.ts > now() - interval '30 minutes'), p_entry)
  on conflict do nothing;
end $$;
revoke all on function public.track_view(text, text, text, boolean) from public;
grant execute on function public.track_view(text, text, text, boolean) to anon, authenticated;

create or replace function hub.automated_visitor_days(p_since date)
returns table (visitor text, day date) language sql stable set search_path = hub, public as $$
  select pv.visitor, pv.day from hub.page_views pv
  where pv.day >= p_since
  group by pv.visitor, pv.day
  having (count(*) >= 15 and count(distinct pv.path) >= 0.9 * count(*))
      or (count(*) filter (where pv.entry) >= 8
          and count(*) filter (where pv.entry) >= 0.8 * count(*) filter (where pv.entry is not null))
$$;
revoke all on function hub.automated_visitor_days(date) from public, anon, authenticated;

create or replace function public.analytics_summary(p_days int default 30)
returns json language plpgsql stable security definer set search_path = hub, public as $$
declare since date := (now() at time zone 'America/Chicago')::date - greatest(least(coalesce(p_days, 30), 400), 1) + 1; out json;
begin
  if not hub.is_admin() then raise exception 'not authorized' using errcode = '42501'; end if;
  with auto as (select * from hub.automated_visitor_days(since)),
  raw as (select * from page_views where day >= since),
  pv as (
    select r.* from raw r
    where r.path !~* '\.[a-z0-9]{2,5}$' and r.path !~ '(^|/)admin(/|$)'
      and not exists (select 1 from auto a where a.visitor = r.visitor and a.day = r.day)
  ),
  -- a search counts once per visitor per day, as the longest term typed ("brid", "bridg", "bridge" is one search for "bridge")
  searches_final as (
    select s.* from site_searches s where s.day >= since
      and not exists (select 1 from site_searches l where l.visitor = s.visitor and l.day = s.day and l.term <> s.term and l.term like s.term || '%')
      and not exists (select 1 from auto a where a.visitor = s.visitor and a.day = s.day)
  )
  select json_build_object(
    'since', since,
    'totals', (select json_build_object('views', count(*), 'visitors', count(distinct (visitor, day)), 'visits', count(*) filter (where new_visit)) from pv),
    'today', (select json_build_object('views', count(*), 'visitors', count(distinct visitor)) from pv where day = (now() at time zone 'America/Chicago')::date),
    'excluded', json_build_object(
      'views', (select count(*) from raw) - (select count(*) from pv),
      'visitors', (select count(*) from auto)),
    'daily', (select coalesce(json_agg(r order by r.day), '[]') from (select day, count(*) as views, count(distinct visitor) as visitors from pv group by day) r),
    'pages', (select coalesce(json_agg(r), '[]') from (select path, count(*) as views, count(distinct (visitor, day)) as visitors from pv group by path order by 2 desc limit 40) r),
    'sections', (select coalesce(json_agg(r), '[]') from (select section, count(*) as views, count(distinct (visitor, day)) as visitors from pv group by section order by 2 desc) r),
    'referrers', (select coalesce(json_agg(r), '[]') from (select referrer, count(*) filter (where new_visit) as visits from pv where referrer is not null group by referrer order by 2 desc limit 20) r),
    'devices', (select coalesce(json_agg(r), '[]') from (select device, count(distinct (visitor, day)) as visitors from pv group by device order by 2 desc) r),
    'searches', (select coalesce(json_agg(r), '[]') from (select term, count(*) as times, min(results) as results from searches_final group by term order by 2 desc, 1 limit 40) r),
    'no_result_searches', (select coalesce(json_agg(r), '[]') from (select term, count(*) as times from searches_final where results = 0 group by term order by 2 desc, 1 limit 20) r),
    'questions', (select coalesce(json_agg(r), '[]') from (select left(question, 200) as question, status, created_at from ai_answers where created_at >= since order by created_at desc limit 40) r)
  ) into out;
  return out;
end $$;
revoke all on function public.analytics_summary(int) from public, anon;
grant execute on function public.analytics_summary(int) to authenticated;
