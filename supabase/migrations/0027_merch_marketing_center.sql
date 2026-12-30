-- Private, manual-only merchandise marketing workspace.
-- Existing hub.is_admin() is the same allowlist used by the merchandise ledger.
create table hub.merch_campaigns (
 id uuid primary key default gen_random_uuid(),
 source_key text not null unique check (length(source_key) between 1 and 220),
 campaign text not null check (length(trim(campaign)) between 1 and 120),
 title text not null check (length(trim(title)) between 1 and 180),
 channel text not null check (channel in ('Facebook Page','Facebook Group','Personal Facebook','Instagram','Stories','Short video','Calloway Brief','Website banner','Push','Email','Other','Planning')),
 planned_date date not null,
 planned_time time,
 copy text not null default '' check (length(copy)<=16000),
 destination text not null default '' check (length(destination)<=2000 and (destination='' or destination ~ '^https://(opencalloway[.]org|shop[.]opencalloway[.]org|open-calloway[.]printify[.]me)(/|$)')),
 asset_url text not null default '' check (asset_url='' or asset_url ~ '^https://chatgpt[.]com/library[?]file_id=libfile[_-][a-zA-Z0-9-]+&account_id=personal$'),
 asset_label text not null default '' check (length(asset_label)<=250),
 preview_file text not null default '' check (preview_file='' or preview_file ~ '^[a-zA-Z0-9][a-zA-Z0-9-]*[.]webp$'),
 notes text not null default '' check (length(notes)<=4000),
 status text not null default 'draft' check (status in ('draft','approved','scheduled','published','archived')),
 revision integer not null default 1 check (revision>0),
 version integer not null default 1 check (version>0),
 approved_revision integer,
 approved_by uuid,
 approved_at timestamptz,
 published_at timestamptz,
 publication_ref text not null default '' check (length(publication_ref)<=1500),
 created_by uuid default auth.uid(),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check (status not in ('approved','scheduled','published') or (approved_revision is not null and approved_revision=revision and approved_by is not null and approved_at is not null)),
 check (status <> 'published' or (published_at is not null and length(trim(publication_ref))>0)),
 check (status <> 'scheduled' or planned_time is not null)
);
create index merch_campaigns_calendar_idx on hub.merch_campaigns(planned_date, planned_time);
alter table hub.merch_campaigns enable row level security;
revoke all on hub.merch_campaigns from public, anon, authenticated;
grant select on hub.merch_campaigns to authenticated;
grant insert (source_key,campaign,title,channel,planned_date,planned_time,copy,destination,asset_url,asset_label,preview_file,notes) on hub.merch_campaigns to authenticated;
grant update (campaign,title,channel,planned_date,planned_time,copy,destination,asset_url,asset_label,preview_file,notes,status,published_at,publication_ref) on hub.merch_campaigns to authenticated;
create policy merch_campaign_admin_select on hub.merch_campaigns for select to authenticated using ((select hub.is_admin()) and (select auth.uid()) is not null);
create policy merch_campaign_admin_insert on hub.merch_campaigns for insert to authenticated with check ((select hub.is_admin()) and created_by=(select auth.uid()) and status='draft');
create policy merch_campaign_admin_update on hub.merch_campaigns for update to authenticated using ((select hub.is_admin()) and (select auth.uid()) is not null) with check ((select hub.is_admin()) and (select auth.uid()) is not null);

-- Lock approval to the exact content revision. Update is intentionally invoker-only.
create function hub.merch_campaign_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare changed boolean;
begin
 if auth.uid() is null or not hub.is_admin() then raise exception 'An authenticated merchandise admin is required' using errcode='42501'; end if;
 if old.status='published' then raise exception 'Published records are immutable; make a new draft for a correction'; end if;
 new.version := old.version+1;
 new.updated_at := now();
 changed := row(new.campaign,new.title,new.channel,new.planned_date,new.planned_time,new.copy,new.destination,new.asset_url,new.asset_label,new.preview_file,new.notes)
 is distinct from row(old.campaign,old.title,old.channel,old.planned_date,old.planned_time,old.copy,old.destination,old.asset_url,old.asset_label,old.preview_file,old.notes);
 if changed then
   new.revision := old.revision+1;
   new.status := 'draft';
   new.approved_revision := null; new.approved_by := null; new.approved_at := null;
   new.published_at := null; new.publication_ref := '';
 elsif new.status in ('draft','archived') then
   new.approved_revision := null; new.approved_by := null; new.approved_at := null;
   new.published_at := null; new.publication_ref := '';
 elsif new.status='approved' and old.status='draft' then
   if new.channel='Planning' or length(trim(new.copy))=0 then raise exception 'Add channel-specific copy before approving'; end if;
   new.approved_revision := old.revision; new.approved_by := auth.uid(); new.approved_at := now();
   new.published_at := null; new.publication_ref := '';
 elsif new.status='scheduled' and old.status in ('approved','scheduled') then
   if new.planned_time is null or (new.planned_date+new.planned_time) <= (now() at time zone 'America/Chicago') then raise exception 'Select a future Central Time date and time, then reapprove'; end if;
   new.published_at := null; new.publication_ref := '';
 elsif new.status='published' and old.status in ('approved','scheduled') then
   if new.published_at is null or new.published_at>now() or length(trim(new.publication_ref))=0 then raise exception 'Record an actual publication timestamp and source reference'; end if;
 else
   raise exception 'Invalid campaign status transition';
 end if;
 return new;
end $$;
revoke all on function hub.merch_campaign_guard() from public, anon, authenticated;
create trigger merch_campaign_guard before update on hub.merch_campaigns for each row execute function hub.merch_campaign_guard();

-- Source-based snapshots, not synthetic conversions. Append-only; no buyer details.
create table hub.merch_campaign_metrics (
 id uuid primary key default gen_random_uuid(),
 campaign_id uuid not null references hub.merch_campaigns(id),
 observed_on date not null,
 source text not null check (length(trim(source)) between 1 and 500),
 impressions integer check (impressions>=0),
 clicks integer check (clicks>=0),
 attributed_orders integer check (attributed_orders>=0),
 attributed_revenue_cents integer check (attributed_revenue_cents>=0),
 spend_cents integer check (spend_cents>=0),
 notes text not null default '' check (length(notes)<=1000),
 recorded_by uuid default auth.uid(),
 created_at timestamptz not null default now(),
 check (impressions is not null or clicks is not null or attributed_orders is not null or attributed_revenue_cents is not null or spend_cents is not null),
 unique(campaign_id,observed_on,source)
);
alter table hub.merch_campaign_metrics enable row level security;
revoke all on hub.merch_campaign_metrics from public, anon, authenticated;
grant select on hub.merch_campaign_metrics to authenticated;
grant insert(campaign_id,observed_on,source,impressions,clicks,attributed_orders,attributed_revenue_cents,spend_cents,notes) on hub.merch_campaign_metrics to authenticated;
create policy merch_metrics_admin_read on hub.merch_campaign_metrics for select to authenticated using ((select hub.is_admin()) and (select auth.uid()) is not null);
create policy merch_metrics_admin_insert on hub.merch_campaign_metrics for insert to authenticated with check ((select hub.is_admin()) and recorded_by=(select auth.uid()) and observed_on <= (now() at time zone 'America/Chicago')::date and exists(select 1 from hub.merch_campaigns c where c.id=campaign_id and c.status='published'));

-- Reuse the existing protected, bot-filtered analytics API. Return ONLY the shop section,
-- not civic referrers, questions or visitor identifiers. No new analytics access grants.
create function hub.merch_campaign_summary(p_days integer default 30) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare days integer := greatest(1,least(coalesce(p_days,30),90)); since date; summary jsonb; views bigint; sales bigint; costs bigint; units bigint;
begin
 if auth.uid() is null or not hub.is_admin() then raise exception 'not authorized' using errcode='42501'; end if;
 since := (now() at time zone 'America/Chicago')::date-days+1;
 summary := public.analytics_summary(days)::jsonb;
 select coalesce(sum((s->>'views')::bigint),0) into views from jsonb_array_elements(coalesce(summary->'sections','[]'::jsonb)) s where s->>'section'='shop';
 select coalesce(sum(item_revenue_cents::bigint+shipping_revenue_cents),0),
        coalesce(sum(production_cost_cents::bigint+shipping_cost_cents+payment_fee_cents+refund_cents+other_expense_cents),0),
        coalesce(sum(quantity) filter(where event_type='sale'),0)
 into sales,costs,units from hub.merch_ledger where occurred_on>=since and occurred_on <= (now() at time zone 'America/Chicago')::date;
 return jsonb_build_object('since',since,'shop_views',views,'recorded_revenue_cents',sales,'recorded_expenses_cents',costs,'recorded_units',units);
end $$;
revoke all on function hub.merch_campaign_summary(integer) from public, anon, authenticated;
grant execute on function hub.merch_campaign_summary(integer) to authenticated;
notify pgrst, 'reload schema';
