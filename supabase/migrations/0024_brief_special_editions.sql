-- Separate manually approved special editions from weekly/monthly digest cutoff.
alter table hub.brief_issues drop constraint if exists brief_issues_frequency_check;
alter table hub.brief_issues add constraint brief_issues_frequency_check check (frequency in ('weekly','monthly','special'));

-- Staging remains service-only; never expose draft HTML, photographs, or schedule credentials.
create table hub.brief_special_jobs (
  issue_id uuid primary key references hub.brief_issues(id) on delete cascade,
  scheduled_at timestamptz not null,
  html_template text not null,
  lease_until timestamptz,
  attempts integer not null default 0
);
create table hub.brief_special_assets (
  issue_id uuid not null references hub.brief_special_jobs(issue_id) on delete cascade,
  key text not null check (key ~ '^[a-z_]+$'),
  content_base64 text not null,
  primary key(issue_id,key)
);
alter table hub.brief_special_jobs enable row level security;
alter table hub.brief_special_assets enable row level security;
revoke all on hub.brief_special_jobs, hub.brief_special_assets from public, anon, authenticated;
grant select, insert, update, delete on hub.brief_special_jobs, hub.brief_special_assets to service_role;

-- Dedicated token in Vault, never in repository or workflow logs.
select vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text, 'hub_brief_special_cron')
where not exists (select 1 from vault.secrets where name='hub_brief_special_cron');

create function hub.brief_special_authorize(p_token text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(length(p_token) >= 64 and exists (
    select 1 from vault.decrypted_secrets where name='hub_brief_special_cron' and decrypted_secret=p_token
  ),false)
$$;
revoke all on function hub.brief_special_authorize(text) from public, anon, authenticated;
grant execute on function hub.brief_special_authorize(text) to service_role;

-- Claim one due issue atomically; expire the lease after a failed invocation.
create function hub.brief_special_claim(p_id uuid) returns table(issue_id uuid,html_template text)
language sql security invoker set search_path='' as $$
  update hub.brief_special_jobs j set lease_until=now()+interval '4 minutes', attempts=j.attempts+1
  where j.issue_id=p_id and j.scheduled_at<=now() and now()<j.scheduled_at+interval '2 hours'
    and (j.lease_until is null or j.lease_until<now()) and j.attempts<24
    and exists(select 1 from hub.brief_issues i where i.id=j.issue_id and i.frequency='special' and i.status in ('approved','sending'))
  returning j.issue_id,j.html_template
$$;
revoke all on function hub.brief_special_claim(uuid) from public,anon,authenticated;
grant execute on function hub.brief_special_claim(uuid) to service_role;

-- Permit reading an already-published special edition while its delivery ledger finishes.
create or replace function public.brief_past_issues(p_limit int default 12)
returns table (id uuid, subject text, frequency text, sent_at timestamptz, body text, images jsonb)
language sql stable security definer set search_path = '' as $$
  select i.id, i.subject, i.frequency, i.sent_at,
         regexp_replace(i.body, '^THE CALLOWAY BRIEF — EDITORIAL DRAFT\n\nReview[^\n]*\n\n', '') as body,
         coalesce(i.images, '{}'::jsonb) - 'required' - 'context' as images
  from hub.brief_issues i
  where (i.status='sent' or (i.frequency='special' and i.status='sending')) and i.sent_at is not null
  order by i.sent_at desc limit least(greatest(coalesce(p_limit,12),1),52)
$$;
create or replace function public.brief_issue_by_id(p_id uuid)
returns table (id uuid, subject text, frequency text, sent_at timestamptz, body text, images jsonb)
language sql stable security definer set search_path = '' as $$
  select i.id,i.subject,i.frequency,i.sent_at,
         regexp_replace(i.body, '^THE CALLOWAY BRIEF — EDITORIAL DRAFT\n\nReview[^\n]*\n\n', '') as body,
         coalesce(i.images,'{}'::jsonb)-'required'-'context' as images
  from hub.brief_issues i where i.id=p_id and (i.status='sent' or (i.frequency='special' and i.status='sending')) and i.sent_at is not null
$$;
create or replace function public.brief_issue_share_index()
returns table (id uuid,subject text,sent_at timestamptz,image_url text)
language sql stable security definer set search_path='' as $$
  select i.id,i.subject,i.sent_at,i.images->>'hero' from hub.brief_issues i
  where (i.status='sent' or (i.frequency='special' and i.status='sending')) and i.sent_at is not null order by i.sent_at desc
$$;
