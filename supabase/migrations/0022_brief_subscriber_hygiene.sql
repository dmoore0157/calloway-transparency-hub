-- The Calloway Brief: follow-up for unconfirmed signups.
-- 1. One reminder two days after signup (sent by brief-subscribe, action remind_pending).
-- 2. Hard bounces and spam complaints from the email provider stop further mail (brief-events).
-- 3. Signups never confirmed are removed after 30 days, so the list holds no address its owner did not confirm.
alter table hub.brief_subscribers
  add column if not exists previous_confirmation_hash text,
  add column if not exists confirmation_sent_at timestamptz,
  add column if not exists reminder_sent_at timestamptz,
  add column if not exists suppressed_at timestamptz,
  add column if not exists suppressed_reason text;

-- Existing rows: the last signup attempt is the best record of when the confirmation went out.
update hub.brief_subscribers set confirmation_sent_at = updated_at where confirmation_sent_at is null;
alter table hub.brief_subscribers alter column confirmation_sent_at set default now();
alter table hub.brief_subscribers alter column confirmation_sent_at set not null;

-- bounced: the mailbox permanently rejected mail. complained: the reader marked a message as spam.
-- Issues go only to 'active', so neither receives another one.
alter table hub.brief_subscribers drop constraint if exists brief_subscribers_status_check;
alter table hub.brief_subscribers add constraint brief_subscribers_status_check
  check (status in ('pending','active','unsubscribed','bounced','complained'));

create index if not exists brief_subscribers_previous_hash_idx on hub.brief_subscribers(previous_confirmation_hash) where previous_confirmation_hash is not null;
create index if not exists brief_subscribers_confirmation_hash_idx on hub.brief_subscribers(confirmation_hash);
create index if not exists brief_subscribers_pending_idx on hub.brief_subscribers(confirmation_sent_at) where status = 'pending';
create index if not exists brief_deliveries_provider_idx on hub.brief_deliveries(provider_id) where provider_id is not null;

-- Removes signups that were never confirmed: still pending, or bounced before anyone confirmed, 30 days after the
-- last confirmation email. A reader who was confirmed once and asked to rejoin keeps their delivery history, so
-- that row is closed as unsubscribed instead of deleted.
create or replace function hub.purge_stale_brief_signups(max_age interval default interval '30 days')
returns integer language plpgsql security definer set search_path = hub, pg_temp as $$
declare removed integer;
begin
  update hub.brief_subscribers s set status = 'unsubscribed', updated_at = now()
   where s.status = 'pending' and s.confirmation_sent_at < now() - max_age
     and (s.confirmed_at is not null or exists (select 1 from hub.brief_deliveries d where d.subscriber_id = s.id));
  delete from hub.brief_subscribers s
   where s.status in ('pending','bounced') and s.confirmed_at is null and s.confirmation_sent_at < now() - max_age
     and not exists (select 1 from hub.brief_deliveries d where d.subscriber_id = s.id);
  get diagnostics removed = row_count;
  return removed;
end $$;
revoke all on function hub.purge_stale_brief_signups(interval) from public, anon, authenticated;
grant execute on function hub.purge_stale_brief_signups(interval) to service_role;

-- Nightly, 4:40 a.m. Central in winter. Safe to run again: it replaces the job.
select cron.unschedule('brief-purge-unconfirmed') where exists (select 1 from cron.job where jobname = 'brief-purge-unconfirmed');
select cron.schedule('brief-purge-unconfirmed', '40 10 * * *', $$ select hub.purge_stale_brief_signups(); $$);
