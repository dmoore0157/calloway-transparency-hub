-- A single invocation owns regular issue delivery. The lease expires after a crashed Edge worker.
alter table hub.brief_issues add column if not exists send_lease_token uuid;
alter table hub.brief_issues add column if not exists send_lease_until timestamptz;
