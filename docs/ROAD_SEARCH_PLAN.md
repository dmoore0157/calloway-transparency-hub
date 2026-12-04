# Report a road problem: find the road by name

> **Status (Dec 4, 2026): all four phases built.** Phase 1 shipped on the recommended defaults in section 7 (bundled
> road list, 60 m snap, midpoint fallback). Phases 2 to 4 followed the same day, with one change of plan: the road list
> now comes from the state's own data (KYTC All Roads joined to the Kentucky 911 centerlines) instead of OpenStreetMap,
> which gives every road its recorded maintainer, its 911 address ranges and its town. What shipped: `scripts/build-roads.mjs`
> and the committed `data/roads.json`; `src/lib/roads.ts` (normalizing, MiniSearch index, geometry, house-number
> placement); `src/lib/places.ts` and the forward mode of the `geocode` function (places and addresses, county only);
> `src/pages/roads/RoadSearch.tsx` (one combobox for roads, house numbers and places, used by the report form, the map
> and the list); `setRoadHighlight` in `MapView.tsx`; `?road=` deep links on `/roads` and `/roads/report`;
> "Report another problem on this road" and "All requests on this road" on ticket pages; migration
> `0009_roads_from_state_data.sql` (`hub.refresh_roads()` loads the published list into `hub.roads`, `hub.nearest_road()`
> serves the geocoder, the ticket trigger fills road and maintainer from it); and `scripts/test-roads.mjs` in CI.
> Section 8 has what was learned.

## 1. The problem

Step 1 of `/roads/report` ("Where is the problem?") opens a map of the whole county at zoom 10.5 and offers three ways
to place the pin: tap the map, press the locate button, or add a photo with GPS in it. None of them helps a resident who
is at home and knows only that the pothole is "on Doores Trail past the culvert". They have to pan and zoom the map by
hand until the road label appears, or already know where the road is. On a phone, with a 360 px tall map and a county
roughly 30 miles across, that takes a dozen gestures and often ends with the pin on the wrong road.

The code that would make this easy is mostly already in place:

- `hub.roads` exists in the schema (`supabase/migrations/0001_init.sql`, line 40) with a `maintainer` column and a
  trigger (`hub.ticket_geo_enrich`) that snaps every new ticket to the nearest road within 40 m and fills `road_id`,
  `road_name` and `maintainer`. The table is empty, so the trigger never fires.
- `minisearch` is already a dependency and powers site search (`src/lib/search.ts`).
- The `geocode` edge function already caches lookups in `hub.geocode_cache` and talks to Photon and Nominatim, but only
  in reverse (pin to road name), never forward (name to place).
- The upgrade plan (`docs/UPGRADE_PLAN.md`, section 8 and line 465) already lists county road centerlines with a
  maintainer attribute as a data need.

## 2. What the resident should experience

The step keeps everything it does today and adds one thing at the top: a search box.

```
1. Where is the problem?

[ 🔍 Type a road, highway, address or place                        ]
   Doores Trail                         County road
   Doores Trail Road                    County road
   KY 121 (Mayfield Highway)            State route (KYTC)
   1204 Doores Trail, Murray            Address

[ map ]
```

1. **Type two or more letters** and suggestions appear under the box, roads first, then addresses and places. Matching
   is forgiving: "dores trail", "doores tr", "121", "hwy 94", "94 east", "coles camp" all find what they mean. Each
   suggestion shows the road name, the maintainer badge the hub already uses (County road, State route, City of Murray
   street) and, for state routes, the local name.
2. **Pick a road** and the map flies to fit the whole road, draws its centerline in amber, and the helper text changes
   to "Now tap the spot on Doores Trail where the problem is. Drag the pin to adjust." The Road name field fills in,
   the maintainer chips preselect, and a `Change road` link appears next to the name. Tapping within about 60 m of the
   highlighted road snaps the pin onto it. Tapping elsewhere still works; the road name simply updates from reverse
   geocoding as it does today.
3. **Pick an address or place** and the map zooms to it with the pin already placed; the existing reverse geocode fills
   the rest. This covers private drives and subdivision streets missing from the road list.
4. **Can't place a pin?** (screen reader users, people who do not recognize the area from the air): after picking a
   road, a small button offers "I can't point to it: put the pin at the middle of Doores Trail and I'll describe the
   spot in words". That satisfies the step's location requirement and moves the detail into the existing "Describe the
   spot" field, which becomes required in that case.
5. **Nothing found** shows a plain sentence, not an empty list: "No road called 'Dorres Lane' in Calloway County. Try the
   nearest highway or an address, or tap the map." Searches that find nothing are counted (count only, never the text
   tied to a person) so aliases can be added later.
6. **Nearby duplicates** still appear once the pin is down, exactly as today.

Everything stays on one screen. On phones the suggestion list is part of the page flow (not a floating popover over the
map) so it never hides the map or fights with the keyboard. Picking a suggestion closes the keyboard and scrolls the map
into view.

### Accessibility

The box follows the WAI-ARIA combobox pattern: `role="combobox"`, `aria-expanded`, `aria-controls` to a `role="listbox"`,
`aria-activedescendant` for the highlighted option, Up/Down/Enter/Escape on the keyboard, and a live region that
announces "4 roads found" as results change. Tap targets are at least 44 px tall. Colors come from the existing theme
tokens and are checked by `scripts/check-theme.mjs` in both the dark and light themes.

## 3. Where the road list comes from

Two sources, used in two phases.

**Phase A, OpenStreetMap through Overpass.** One query returns every named `highway=*` way inside the Calloway County
boundary (admin level 6). Ways are grouped by name plus `ref`, their geometry merged and simplified (about 20 m
tolerance), and each group gets a bounding box, aliases and a maintainer guess (US and KY refs are state; ways inside
Murray's city boundary are city; the rest county; `access=private` or `highway=service` with a name is private). This
is enough to search by name and highlight the road. Expect roughly 1,000 to 2,000 named roads and a committed JSON file
in the low hundreds of kilobytes after gzip. The container used to write this plan could not reach Overpass or Photon,
so those numbers need checking in the first implementation step.

**Phase B, KYTC maintenance responsibility.** The Kentucky Transportation Cabinet publishes road centerlines with a
government level (state, county, city, private) on its open data portal, and the Division of Geographic Information
publishes statewide 911 road centerlines on KyGeoNet. Either gives the maintainer as a fact rather than a guess, and
either fills `hub.roads` so the server-side snap trigger works. Verify the exact layer names and licenses before use;
both are expected to be open government data. OSM names stay as aliases because residents use them.

The script is `scripts/build-roads.mjs`, run by hand like `scripts/fetch-krs.mjs`, and it writes `data/roads.json`,
which is committed so builds never depend on Overpass being up. A GitHub Actions workflow can refresh it monthly.

### `data/roads.json`

```json
{
  "built": "2026-12-04",
  "source": "OpenStreetMap contributors (ODbL), KYTC",
  "roads": [
    { "id": "doores-trail", "name": "Doores Trail", "aliases": ["Doores Tr", "Doores Trail Rd"], "ref": null,
      "maintainer": "county", "town": null, "bbox": [-88.31, 36.58, -88.29, 36.60],
      "geom": [[[-88.3101, 36.5812], [-88.3087, 36.5831]]] }
  ]
}
```

`geom` is a MultiLineString in plain arrays, simplified for display only. Attribution ("© OpenStreetMap contributors")
is added to the map's attribution control whenever a road is highlighted.

## 4. How the pieces fit

| Piece | Where | What it does |
|---|---|---|
| `src/lib/roads.ts` | new | Lazily fetches `data/roads.json` (dynamic import so Vite hashes and splits it), builds a MiniSearch index over `name`, `aliases`, `ref`, `town` with prefix and fuzzy matching, and exposes `searchRoads(q)` and `normalize(q)` (expands Rd, Ln, Dr, Hwy, N, S, E, W, St, Ct, Cir, Trl; strips "the", punctuation; maps "121" and "hwy 121" to `ref` KY 121). |
| `src/pages/roads/RoadSearch.tsx` | new | The combobox. Props: `onRoad(road)`, `onPlace({lng,lat,label})`. Debounces 150 ms, searches the local index first and, when fewer than three road hits, asks the backend for places. |
| `src/pages/roads/Report.tsx` | edit | Adds `RoadSearch` above the map in step 0; new `selectedRoad` state; `highlightRoad(m, road)` adds or replaces a `road-highlight` GeoJSON source and line layer in amber, `fitBounds` to the bbox with padding; `place()` snaps to the nearest point on the highlighted road when within 60 m (small point-to-segment helper, no new dependency); "Change road" and "middle of the road" controls. |
| `supabase/functions/geocode/index.ts` | edit | Accepts `{ q }` as well as `{ lat, lng }`. Forward mode queries Photon with a bounding box of the county and a location bias, falls back to Nominatim with `viewbox` and `bounded=1`, returns up to five `{ label, lng, lat, kind }`, caches under `fwd:<normalized q>` in `hub.geocode_cache`, and uses the existing per-IP limit. |
| `src/theme.css` | edit | `.combobox`, `.combobox-list`, `.combobox-option[aria-selected]`, light-theme variants. |
| `scripts/build-roads.mjs` | new | Overpass fetch, merge, simplify, alias generation, maintainer guess, writes `data/roads.json`. Phase B adds KYTC join and emits `supabase/seed/0002_roads.sql` for `hub.roads`. |
| `src/lib/search.ts` | edit (optional) | Add roads to site search as type "Road" linking to `/roads/report?road=doores-trail`. |

The Report page reads `?road=<id>` on load so other pages can deep link: a ticket page can offer "Report another
problem on this road", and the road list on `/roads/list` can be filtered by road with the same component.

## 5. Phases and effort

| Phase | Scope | Effort |
|---|---|---|
| **1. Road search on the report page** | `build-roads.mjs` (OSM), `data/roads.json`, `roads.ts`, `RoadSearch.tsx`, step 1 changes (fly-to, highlight, snap, prefill, "middle of the road"), styles, keyboard and screen reader behaviour, no-results state | 2 days |
| **2. Address and place fallback** | Forward mode in `geocode`, cache, UI merge of road and place results, county-only filter | half a day |
| **3. Maintainer facts and server snap** | KYTC or KyGeoNet join, `hub.roads` seed, confirm the trigger fills `road_id` and `maintainer`, remove the client-side guess where the fact exists | 1 day |
| **4. Reuse** | Same box on `/roads` map and `/roads/list` filter, `?road=` deep links, "Road" type in site search, monthly refresh workflow | half a day |

Phase 1 alone fixes the reported problem. Phases 2 to 4 are independent of each other.

## 6. Checks before calling it done

- Unit test for `normalize` and matching in `scripts/test-roads.mjs` (same style as `test-ask.mjs`): the twelve query
  spellings in section 2 each return the intended road first.
- Manual run on a 375 px wide phone viewport: type, pick, pin, drag, Change road, continue to step 2.
- Keyboard only and VoiceOver or NVDA pass through the combobox and the "middle of the road" path.
- `npm run check:theme` passes with the new styles in both themes; Lighthouse accessibility stays at 95 or above on
  `/roads/report`.
- `data/roads.json` under 400 KB before gzip; the report page's first load does not fetch it until the search box is
  focused or `?road=` is present.
- Attribution shows "© OpenStreetMap contributors" when a road is highlighted.

## 7. Decisions to confirm

1. **Bundle the road list (recommended) rather than query the backend per keystroke.** It works offline, costs nothing
   per search, and keeps Photon and Nominatim traffic to the rare address fallback. The cost is a few hundred kilobytes
   fetched once, only on the report page, only when the box is used.
2. **Snap the pin to the chosen road within 60 m.** Keeps pins on the road residents named; a tap farther away is taken
   as intentional and the road name updates from reverse geocoding. Alternative: never snap, only highlight.
3. **"Middle of the road" fallback.** Lets people who cannot use the map finish the form. The ticket shows the full
   description so a crew can still find it. Alternative: keep the pin mandatory.
4. **Phase B source.** KYTC open data if its government-level field is current for Calloway County, otherwise the
   KyGeoNet 911 centerlines. To verify once network access to those portals is available.

## 8. Notes from building phase 1

- **Overpass from a cloud container.** `overpass-api.de` resets connections from some cloud networks, so the script
  tries `overpass.kumi.systems` and `overpass.private.coffee` after it. Public instances also go down for minutes at a
  time with a database error, which is why the road list is committed rather than fetched at build time. `--save` keeps
  the raw reply so the grouping can be reworked offline with `--from`.
- **Road inventory codes.** OpenStreetMap carries the 911 system's codes for many county roads ("CR-1349", city streets
  "CS-1265"), sometimes as the only name. The script uses a real name where one exists, keeps the code as a searchable
  alias, and treats CR and CS codes as a maintainer signal alongside the Murray city limits.
- **Routes versus streets.** US 641 runs along 12th Street and Main Street inside Murray. The list carries one entry
  for the route (aliases: its street names) and one for each street (its route number only where most of the street is
  the route), so "641", "12th st" and "main street" each find what the resident means.

## 9. Notes from building phases 2 to 4

- **Source switch.** Every public Overpass instance was down for the whole working day (a database error on the mirrors,
  connection resets on the main instance), and OpenStreetMap could only ever guess the maintainer. The Kentucky
  Transportation Cabinet publishes "All Roads in Kentucky" (CC0, weekly) with the government level that maintains each
  segment, and the state's 911 program publishes the road centerlines with names, address ranges and city limits. The
  script now downloads both for Calloway County, matches each 911 piece to the nearest KYTC segment (five sample points,
  25 m, majority vote), and writes one road per 911 name, split where two unconnected roads share a name ("Main Street"
  in Murray, Hazel and Kirksey), plus one entry per KY or US route and the KYTC-only roads the 911 system has not named.
  `--save` and `--from` keep the raw downloads for offline reruns. Both portals need to be reachable from wherever the
  script runs; GitHub Actions can reach them.
- **What the state data adds.** The maintainer is a fact (county 1,064 roads, Murray 322, private 279, state 101), the
  911 address ranges let "1204 Doores Trl" put the pin about where that number falls, and the town disambiguates split
  names. Hazel's streets are listed with their town and an unknown maintainer because the hub has no contact for Hazel.
- **One list, two consumers.** `data/roads.json` is the single artifact. The site bundles it; the database loads it with
  `select * from hub.refresh_roads()` (the `http` extension fetches the published file, so nothing large passes through a
  migration), re-snapping every ticket afterwards. Run that after each `npm run roads` deploy. The `geocode` function
  answers a pin with the road from `hub.roads` and uses Photon or Nominatim only for a readable address line.
- **Places are a fallback, not the first answer.** The box searches the local list first. It asks the geocoder for
  places only when fewer than three roads match, or the query looks like an address with no listed range, so the typical
  search never leaves the browser and the Photon and Nominatim usage policies are respected.
- **The edge functions cannot reach the OpenStreetMap geocoders.** Photon and Nominatim answer 403 to requests from
  Supabase's edge network (they did before this work too; the function now logs it). So the browser asks Photon directly
  (it allows cross-origin calls and serves residential clients), with the function's forward mode as the fallback, and the
  reverse answer for a pin comes from `hub.roads`: road, maintainer and town, which is what the form needs.
