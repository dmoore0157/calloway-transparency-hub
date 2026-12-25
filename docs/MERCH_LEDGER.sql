-- Merchandise ledger: admin-only, append-only; no customer personal information.
create table if not exists hub.merch_ledger (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 occurred_on date not null default current_date,
 event_type text not null check (event_type in ('sale','refund','expense','adjustment')),
 reference text not null unique check (length(reference) between 1 and 120),
 product text not null default '' check (length(product)<=200),
 quantity integer not null default 0 check (quantity between 0 and 10000),
 item_revenue_cents integer not null default 0 check (item_revenue_cents>=0),
 shipping_revenue_cents integer not null default 0 check (shipping_revenue_cents>=0),
 production_cost_cents integer not null default 0 check (production_cost_cents>=0),
 shipping_cost_cents integer not null default 0 check (shipping_cost_cents>=0),
 payment_fee_cents integer not null default 0 check (payment_fee_cents>=0),
 refund_cents integer not null default 0 check (refund_cents>=0),
 other_expense_cents integer not null default 0 check (other_expense_cents>=0),
 note text not null default '' check (length(note)<=500),
 recorded_by uuid default auth.uid()
);
alter table hub.merch_ledger enable row level security;
revoke all on hub.merch_ledger from anon, authenticated;
grant select, insert on hub.merch_ledger to authenticated;
create policy merch_ledger_admin_read on hub.merch_ledger for select to authenticated using ((select hub.is_admin()));
create policy merch_ledger_admin_insert on hub.merch_ledger for insert to authenticated with check ((select hub.is_admin()) and recorded_by=(select auth.uid()));
comment on table hub.merch_ledger is 'Append-only actual merchandise cash ledger; use distinct source references and correcting entries. Excludes sales tax collected/remitted; do not store customer personal data. No automated payment or fulfillment.';
create index if not exists merch_ledger_occurred_idx on hub.merch_ledger(occurred_on desc);