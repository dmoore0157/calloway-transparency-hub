# Murray City Council minutes

Builds `data/city/minutes.json` from the City's approved Council minutes.

1. The City's page https://www.murrayky.gov/agendaminutes only lists documents after a form search, and the City blocks direct downloads from this environment. Use Firecrawl: an agent run that submits the search (category, start date, end date) for the index, then a batch scrape of each minutes PDF to markdown.
2. Save the index as `index.json` (same shape as the one here) and each minutes PDF's markdown as `txt/<PDF HASH>.md` in this folder. The `txt/` files are committed so the parser can always re-read every meeting; `parsed.json` is not.
3. `python3 parse.py` reads the markdown and writes `parsed.json`.
4. `python3 build.py ../../data/city/minutes.json` applies the hand fixes (ITEM_FIX, NOTES, MEETING_NOTES) and writes the hub data.
5. `node scripts/check-city.mjs` checks every roll call against the tally the minutes state.

Known City page date errors and minutes quirks are listed in `portal_notes` and the meeting and motion notes in the output.
6. The full routine, including other City pages, is in docs/RUNBOOK_CITY_RECORDS.md.
