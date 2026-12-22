# Runbook: City of Murray documents, agendas and minutes

A scheduled check runs this twice a week. Each step is safe to repeat: nothing is added twice.
Stay neutral: report what the City's documents say, in plain words, with no judgments of people.
Writing style for anything shown on the site: short plain sentences, no em-dashes.

Before starting: `git fetch origin main && git merge --no-edit origin/main` on the working branch. Never force-push.

## Access rules

- The City website blocks direct requests from this sandbox (403). Do not use curl, WebFetch or changed headers on
  murrayky.gov. Use Firecrawl only.
- `https://www.murrayky.gov/agendaminutes` shows "No results found" until its search form is submitted. A plain scrape
  will not list documents. Use `firecrawl_agent` (below) to submit the form.
- If `firecrawl_agent` is not available in the session (it was missing on December 22, 2026), the form cannot be
  submitted. Skip step 1, change nothing in `index.json`, never treat documents as removed, do steps 3 and 4, and say
  in the reply that the index step was skipped and why. A `firecrawl-gov-index` search with `domain: murrayky.gov`
  finds City pages but not the AgendaMinutes PDFs, so it is no substitute.
- Since late 2026 the City's menus link "Meeting Agendas & Minutes" to a newer portal, https://documents.murrayky.gov/
  (an OnBase Public Access app whose search service is `OBS-WEBSERVER.murrayky.gov/PublicAccessServer/api`). On
  December 22, 2026 it showed "Loading..." with no results through Firecrawl. Each run, try it once with
  `firecrawl_agent` ("open the portal, search City Council minutes from April 2024 to today, list every document with
  its date and link"). If it starts returning documents, treat them as a second index: add them the same way and record
  the portal's document links. Do not probe its API directly.
- An open records request for the missing 2024 to 2026 minutes is drafted in
  `docs/records-requests/2026-12-city-clerk-council-minutes.md`. Records received that way go through step 2 the same
  way, with `minutes_url` set to where the hub publishes them and a note saying they came from a records request.
- Document links look like `https://www.murrayky.gov//assets/AgendaMinutes/<HASH>.pdf`. Always store them with one slash:
  `https://www.murrayky.gov/assets/AgendaMinutes/<HASH>.pdf`.

## 1. Agendas and minutes index

Categories on the form: 1 City Council, 2 Architectural Review, 3 Board of Zoning Adjustments, 4 Code Enforcement,
5 Human Rights Commission, 6 Planning Commission.

1. Run `firecrawl_agent` with a prompt like: "Go to https://www.murrayky.gov/agendaminutes. For each category
   (City Council, Planning Commission, Board of Zoning Adjustments, Architectural Review, Code Enforcement, Human Rights
   Commission) set the start date to 01/01/2022 and the end date to today, press Search, and list every result: meeting
   date, and each document's label and PDF URL. Page through all results." Ask for JSON in the shape of
   `scripts/city_minutes/index.json` (`categories[].category`, `meetings[].meeting_date` as MM/DD/YYYY,
   `meetings[].documents[]` with `label`, `type` ("Agenda" or "Meeting Minutes"), `url`).
   Wait for the result with `firecrawl_agent_status`; if that tool errors, the result also arrives as a task notification.
2. Compare it with `scripts/city_minutes/index.json`, by document hash:
   - **New document**: a hash not in the index. New Council minutes are the main thing to catch.
   - **Replaced document**: same meeting date and type, different hash. Treat it as a correction and re-read it.
   - **Removed document**: a hash no longer listed. Do not delete hub data. Keep the link, and note it in the report.
   - **Date fixes**: the portal has mislabeled dates before (see `portal_notes` in `data/city/minutes.json`). If the
     portal corrects one, update the note.
3. If the agent's listing looks incomplete (for example fewer Council meetings than the index already has), do not
   treat missing items as removed. Run the agent again for that category, or report the gap and stop.
4. Save the merged listing over `scripts/city_minutes/index.json` (keep every document seen before).

## 2. New or corrected City Council minutes

1. Read each new or replaced Council minutes PDF to markdown with Firecrawl (`firecrawl_scrape`, `parsers: ["pdf"]`,
   `maxAge: 0`; for three or more, `firecrawl_job_create` with scrape items). Save each as
   `scripts/city_minutes/txt/<HASH>.md`. Commit these files: they are the source text the parser re-reads.
2. Run `cd scripts/city_minutes && python3 parse.py > out.txt`. Read the new meetings in `out.txt`:
   - date, kind (regular or special), present and absent members;
   - every motion: mover, seconder, method (`all_present`, `roll_call`, `tally`, `unclear`), outcome;
   - any roll call where the listed names do not match the stated tally.
3. Member names: `MEMBERS` and `ALIAS` in `parse.py`. New members who took office in 2025 or later (for example
   Thomas Hornbuckle Jr., Linda Avery, Futrell, Cunha, Claud) must be added to `MEMBERS` with the same ids used in
   `data/city/council_2027.json` (`avery`, `hornbuckle`, `futrell`, `cunha`, `claud`). If an unknown name appears,
   add it; never guess which member it is.
4. Fix problems in `build.py`, never by editing `data/city/minutes.json` by hand:
   - `ITEM_FIX` when the item text is garbled or is not the question voted on;
   - `NOTES` for anything a reader needs (names listed twice, a member left out, no vote recorded);
   - `MEETING_NOTES` for attendance or date problems.
   Keys are `(date, index)` with a 0-based index into that meeting's motions in `parsed.json`.
   Record votes only as the minutes record them. A member present but missing from a roll call is "not listed".
5. Run `python3 build.py ../../data/city/minutes.json` (from `scripts/city_minutes`), then `node scripts/check-city.mjs`
   from the repo root. The gate fails when a roll call does not match the stated tally and there is no note: add a note.
6. When minutes after April 2024 appear for the first time, update the wording that says the City has posted no later
   minutes:
   - `coverage.note` in `build.py`;
   - `record_check.note` in `data/city/council_2027.json`;
   - the "no council minutes after April 2024" lines in `scripts/build-ai-corpus.mjs` and the matching test in
     `scripts/test-ask.mjs`;
   - the person-page lists in `src/pages/city/cityVotes.tsx` (`PEOPLE`) and `scripts/build-ai-corpus.mjs` (member pages)
     if a new member now has votes.
7. Campaign statements in `data/city/council_2027.json` that are claims about the record (kind `claim`, for example
   property tax claims by Higginson, McCuiston and Ross) can be rated only when minutes cover the period they describe.
   When they do, add a short factual note listing the matching motion ids. Do not call a statement true or false;
   say what the minutes show.

## 3. Planning Commission, BZA and other boards

`build.py` turns the Planning Commission and Board of Zoning Adjustments listings into link lists on /city/decisions.
New documents there need only the index update and a rebuild. If Architectural Review, Code Enforcement or Human Rights
Commission documents start appearing, list them in the report; adding them to the page needs a small change to
`board()` in `build.py` and `CityVotes` in `src/pages/city/cityVotes.tsx`.

## 4. Other City pages

`scripts/city_minutes/city_pages.json` holds what the hub last saw on each watched page.

1. Scrape each page in `pages` with Firecrawl (`formats: ["links", "markdown"]`, `onlyMainContent: true`, `maxAge: 0`).
2. Budget & Audit page: any PDF link not in `documents` is new. Read it (Firecrawl, `parsers: ["pdf"]`). Typical cases:
   - a new audit (for example FY2026): add it to `data/city/money.json` the way FY2021 to FY2025 are stored, and to
     `sources`; the city money gate in `scripts/check-city.mjs` must still pass;
   - a new or amended budget: update the budget data and say which document it came from;
   - anything else: record it in the report.
   Also work through `pending_review`. Remove an item once it is read and either used or judged not needed (say which).
3. City Council page: compare the member table. A change (new member, resignation, appointment) goes into
   `data/city/council_2027.json` only with the City page as the source, and in the report.
4. Update `city_pages.json` (`checked` date, links and text seen).

## 5. Publish

Only if something changed:

```
npm run build
node scripts/check-data.mjs && node scripts/check-city.mjs && node scripts/test-ask.mjs dist/data/ai-corpus.json \
  && node scripts/check-theme.mjs && node scripts/test-brief-digest.mjs && npx tsc -b --noEmit
git checkout tsconfig.tsbuildinfo
git add -A && git commit -m "<what changed>"   # with the session's Co-Authored-By and Claude-Session trailers
git fetch -q origin main && git merge -q --no-edit FETCH_HEAD \
  && git push -q -u origin claude/calloway-hub-improvements-aou06k && git push -q origin HEAD:main
```

Wait for the "Build and deploy to GitHub Pages" run to succeed (`gh api repos/dmoore0157/calloway-transparency-hub/actions/runs?per_page=3`),
then check https://opencalloway.org/city/decisions with a Firecrawl scrape (`maxAge: 0`).

## 6. Report

If nothing changed: one line saying so, with the newest Council minutes date the City lists.
Otherwise a short list: new meetings and minutes added, corrections picked up, split votes found, City page changes,
and anything left for a person to decide.
