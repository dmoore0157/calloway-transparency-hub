-- The site moved from dmoore0157.github.io/calloway-transparency-hub to opencalloway.org. hub.refresh_roads() still
-- defaulted to the old address, which only answers with a redirect. This re-creates the function from migration 0009
-- unchanged except for the default URL. Privileges are kept by create or replace; the revoke is repeated to be safe.
create or replace function hub.refresh_roads(url text default 'https://opencalloway.org/data/roads.json')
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
