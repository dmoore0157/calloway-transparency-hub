# Calloway County Transparency Hub

An independent, nonpartisan public-records site for Calloway County, Kentucky: where county money comes from and
where it goes, how the Fiscal Court votes, what officials promised, and a public road-request tracker.
Every figure links to a public record. Not affiliated with Calloway County government or any candidate.

**Live site:** https://opencalloway.org/ (GitHub Pages, deployed by `.github/workflows/deploy.yml`)

## How it is built

| Layer | What | Where |
|---|---|---|
| Site | Vite + React + TypeScript, prerendered to one HTML file per route, served by GitHub Pages | `src/`, `scripts/prerender.mjs` |
| Data | Budgets, 76 meetings and 949 motions with votes (Nov 2021 to Sep 2026), grants, debt, ordinances, glossary as JSON (public, CC BY 4.0) | `data/` |
| Backend | Supabase project `calloway-transparency-hub`: Postgres + PostGIS, Row Level Security, Storage, Edge Functions, cron | `supabase/` |
| Live features | Road tickets with map and photos, idea board, data-error flags, commitments tracker, admin review queues | edge functions + `public.*_public` views |

### Local development

```bash
npm install
npm run dev          # http://localhost:5173/calloway-transparency-hub/app.html
npm run build        # typecheck, build, prerender 750+ routes into dist/
node scripts/check-data.mjs   # data contract checks (also run in CI)
```

`.env.production` holds the Supabase URL and anon key. Both are public by design; the database is protected by
Row Level Security, and the anon role can read only the `public.*_public` views.

### Deploying

Pushes to `main` build and deploy to GitHub Pages. The workflow asks GitHub to switch the Pages source to **GitHub Actions**; if that is refused, set it once under Settings → Pages → Source. Until then the repo-root `index.html` + `app.js` (the legacy site) keep serving, so nothing breaks during the switch.
A scheduled rebuild every 3 hours refreshes link previews for new tickets and keeps the Supabase project awake.
The custom domain is set in GitHub Pages settings and mirrored in `public/CNAME`. The workflow builds with `/` as its base path and uses `https://opencalloway.org` for social previews.

### Backend

- `supabase/migrations/` is the schema history applied to the project. `supabase/seed/` holds the minutes seed.
- `supabase/functions/` are the Edge Functions (see the README there for secrets).
- Editors sign in at `/admin` with an email magic link; only addresses in `hub.admins` can act, and every action is logged.

### Updating data

Edit the files in `data/` (or regenerate them), run `node scripts/check-data.mjs`, commit, push to `main`.
New meetings: transcribe the minutes PDF into the scratch JSON shape used by `scripts/merge-minutes.mjs`, run it, then load the
same rows into Supabase with the `public.load_minutes` function (grant it to a role only for the load, then revoke).
The repository history is the public change log for every number on the site.
Roads: `npm run roads` rebuilds `data/roads.json` (the county road list the report form, the map and the list search) from
the Kentucky Transportation Cabinet's "All Roads in Kentucky" (maintainer, routes; CC0) joined to the Kentucky 911 road
centerlines (names, address ranges, city limits). After the deploy, run `select * from hub.refresh_roads()` in Supabase so
tickets snap to the same list. `npm run test:roads` checks spelling tolerance, ranking, addresses and the data offline (also
run in CI); `node scripts/arcgis-describe.mjs <layer url>` prints an ArcGIS layer's fields. See `docs/ROAD_SEARCH_PLAN.md`.

Getting reports to the Road Department: its web form carries reCAPTCHA, so the hub never submits it by machine. Editors
submit it from Admin → Tickets → Send to county with the "Fill county form" bookmark (fields typed in, a person presses
Submit, one tap records it), or the hub emails the county directly once `ROAD_DEPT_EMAIL` is set. See `docs/COUNTY_FORM.md`.

## Documents

- `docs/UPGRADE_PLAN.md` — the review and plan this build follows, including the commitments-tracker rulebook
- `docs/COUNTY_FORM.md` — how reports reach the Road Department's form without the hub working around its reCAPTCHA
- `docs/backend/schema.sql`, `docs/backend/API.md` — reference design for the backend
- `index.html`, `app.js`, `404.html` at the repo root — the legacy single-bundle site, kept only until Pages serves from Actions; `legacy/legacy-data-dump.json` is the data extracted from it

## License

Code: MIT. Hub-compiled data: CC BY 4.0 (credit "Calloway County Transparency Hub"). Source documents are public
records of Calloway County and the Commonwealth of Kentucky.
