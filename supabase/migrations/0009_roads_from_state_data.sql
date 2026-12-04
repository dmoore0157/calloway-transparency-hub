-- hub.roads filled from the state's road data, so every ticket gets the road and maintainer the state records.
-- The site builds data/roads.json (scripts/build-roads.mjs: KYTC All Roads matched to the Kentucky 911 centerlines)
-- and publishes it; hub.refresh_roads() pulls that file into hub.roads. The existing tickets_geo trigger then snaps
-- each new ticket to the nearest road within 40 m and fills road_id, road_name and maintainer.
create extension if not exists http with schema extensions;

alter table hub.roads
  add column if not exists slug text,
  add column if not exists ref text,          -- "KY 121", "US 641" where the road is a state route
  add column if not exists town text,         -- incorporated city, else the 911 community ("New Concord")
  add column if not exists aliases text[] not null default '{}',
  add column if not exists len_m int;
create unique index if not exists roads_slug_idx on hub.roads (slug);

-- Reloads hub.roads from the published road list. Returns how many roads were loaded and the file's build date.
-- Default URL is the live site; pass another (a branch's raw file) to load before a deploy.
create or replace function hub.refresh_roads(url text default 'https://dmoore0157.github.io/calloway-transparency-hub/data/roads.json')
returns table (loaded int, built date, source text) language plpgsql security definer set search_path = hub, extensions, public as $$
declare resp extensions.http_response; doc jsonb; n int;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '60000');
  resp := extensions.http_get(url);
  if resp.status <> 200 then raise exception 'roads file: HTTP % from %', resp.status, url; end if;
  doc := resp.content::jsonb;
  if jsonb_array_length(doc->'roads') < 500 then raise exception 'roads file has only % roads; refusing to replace the table', jsonb_array_length(doc->'roads'); end if;
  -- Tickets keep their road_id; rows are replaced in place by slug so ids stay stable across refreshes.
  create temp table incoming on commit drop as
    select r->>'id' as slug, r->>'name' as name, (r->>'maintainer')::hub.road_maintainer as maintainer,
           coalesce(r->>'ref', (select a from jsonb_array_elements_text(coalesce(r->'aliases', '[]'::jsonb)) a where a ~ '^[A-Z]{2}-[0-9]' limit 1)) as route_id,
           r->>'ref' as ref, r->>'town' as town,
           coalesce(array(select jsonb_array_elements_text(coalesce(r->'aliases', '[]'::jsonb))), '{}') as aliases,
           (r->>'len')::int as len_m,
           extensions.st_setsrid(extensions.st_geomfromgeojson(jsonb_build_object('type', 'MultiLineString', 'coordinates', r->'geom')::text), 4326) as geom
    from jsonb_array_elements(doc->'roads') r;
  update hub.roads x set name = i.name, maintainer = i.maintainer, route_id = i.route_id, ref = i.ref, town = i.town, aliases = i.aliases, len_m = i.len_m, geom = i.geom, source = doc->>'source', updated_at = now()
    from incoming i where x.slug = i.slug;
  insert into hub.roads (slug, name, maintainer, route_id, ref, town, aliases, len_m, geom, source)
    select i.slug, i.name, i.maintainer, i.route_id, i.ref, i.town, i.aliases, i.len_m, i.geom, doc->>'source' from incoming i where not exists (select 1 from hub.roads x where x.slug = i.slug);
  -- Roads that left the list: detach their tickets first (a renamed road gets re-snapped by the trigger below).
  update hub.tickets t set road_id = null where road_id in (select id from hub.roads x where x.slug is null or not exists (select 1 from incoming i where i.slug = x.slug));
  delete from hub.roads x where x.slug is null or not exists (select 1 from incoming i where i.slug = x.slug);
  select count(*) into n from hub.roads;
  -- Re-snap every ticket (the geo trigger fires on an update of location).
  update hub.tickets set location = location;
  return query select n, (doc->>'built')::date, doc->>'source';
end $$;
revoke execute on function hub.refresh_roads(text) from public, anon, authenticated;

-- The road under a point, for the geocode function: name and maintainer from the state's data instead of a guess.
create or replace function hub.nearest_road(lat double precision, lng double precision, meters double precision default 40)
returns table (slug text, name text, maintainer hub.road_maintainer, ref text, town text, distance_m double precision)
language sql stable security definer set search_path = hub, extensions, public as $$
  select r.slug, r.name, r.maintainer, r.ref, r.town,
         extensions.st_distance(r.geom::extensions.geography, extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography) as distance_m
  from hub.roads r
  where extensions.st_dwithin(r.geom::extensions.geography, extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography, meters)
  order by distance_m limit 1
$$;
revoke execute on function hub.nearest_road(double precision, double precision, double precision) from public, anon, authenticated;
grant execute on function hub.nearest_road(double precision, double precision, double precision) to service_role;

-- The trigger keeps a resident's typed road name and maintainer; it fills what they left blank or 'unknown'.
-- Unchanged from 0001 except that a matched road also fills a blank road_name even when the name differs in case.
create or replace function hub.ticket_geo_enrich() returns trigger language plpgsql set search_path = hub, extensions, public as $$
declare r record;
begin
  select id into new.district_id from hub.districts d where d.boundary is not null and st_contains(d.boundary, new.location) limit 1;
  select id, name, maintainer into r from hub.roads where st_dwithin(geom::geography, new.location::geography, 40) order by st_distance(geom::geography, new.location::geography) limit 1;
  if found then
    new.road_id = r.id;
    if new.road_name is null or btrim(new.road_name) = '' then new.road_name = r.name; end if;
    if new.maintainer = 'unknown' then new.maintainer = r.maintainer; end if;
  else
    new.road_id = null;
  end if;
  return new;
end $$;

-- Public, read-only view of the road list for anyone who wants it (no geometry; the site ships its own copy).
create or replace view public.roads_public as select slug, name, maintainer, ref, town, aliases, len_m, updated_at from hub.roads;
grant select on public.roads_public to anon, authenticated;
