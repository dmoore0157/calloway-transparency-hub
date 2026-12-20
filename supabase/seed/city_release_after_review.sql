-- Run only after David reviews the private City preview and the sources are rechecked.
-- This promotes the initial City snapshot; it never changes county tables.
begin;
do $$ begin
  if (select count(*) from hub.city_sources where status='review') <> 12
    or (select count(*) from hub.city_finance where status='review') <> 23
    or (select count(*) from hub.city_official_terms where status='review') <> 13
    or (select count(*) from hub.city_bodies where status='review') <> 7
    or (select count(*) from hub.city_meetings where status='review') <> 3
    or exists (select 1 from hub.city_actions where status='review') then
    raise exception 'Initial City review dataset changed; recheck before release';
  end if;
end $$;
update hub.city_sources set status='published' where status='review';
update hub.city_finance set status='published' where status='review' and source_checked_at is not null and editorial_checked_at is not null;
update hub.city_official_terms set status='published' where status='review' and source_checked_at is not null and editorial_checked_at is not null;
update hub.city_bodies set status='published' where status='review' and source_checked_at is not null and editorial_checked_at is not null;
update hub.city_meetings set status='published' where status='review' and source_checked_at is not null and editorial_checked_at is not null;
do $$ begin
  if (select count(*) from hub.city_finance where status='published') <> 23
    or (select count(*) from hub.city_official_terms where status='published') <> 13
    or (select count(*) from hub.city_bodies where status='published') <> 7
    or (select count(*) from hub.city_meetings where status='published') <> 3 then
    raise exception 'City publication incomplete; transaction rolled back';
  end if;
end $$;
commit;
