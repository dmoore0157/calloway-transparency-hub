-- Keep the reporter's district selection when no official district geometry is available.
-- A verified boundary takes precedence once boundaries have been loaded.
create or replace function hub.ticket_geo_enrich() returns trigger
language plpgsql set search_path = hub, extensions, public as $$
declare r record; matched_district smallint;
begin
  select d.id into matched_district from hub.districts d
    where d.boundary is not null and st_contains(d.boundary, new.location) limit 1;
  if matched_district is not null then new.district_id = matched_district; end if;

  select id, name, maintainer into r from hub.roads
    where st_dwithin(geom::geography, new.location::geography, 40)
    order by st_distance(geom::geography, new.location::geography) limit 1;
  if found then
    new.road_id = r.id;
    if new.road_name is null or btrim(new.road_name) = '' then new.road_name = r.name; end if;
    if new.maintainer = 'unknown' then new.maintainer = r.maintainer; end if;
  else
    new.road_id = null;
  end if;
  return new;
end $$;
