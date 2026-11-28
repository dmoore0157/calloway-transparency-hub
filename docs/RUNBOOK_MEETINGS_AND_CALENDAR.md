# Runbook: new minutes, special meetings, agendas and calendar events

The scheduled check runs this daily. Each step is safe to repeat: nothing is added twice.
Stay neutral throughout: report what the documents say, in plain words, with no judgments of people.

Before starting: `git fetch origin main && git merge --no-edit origin/main` on the working branch (never force-push).

## 1. New Fiscal Court minutes

1. Read the minutes index, https://callowaycountyky.gov/meeting-minutes/ (the county site blocks direct downloads from the
   sandbox; read it with the Firecrawl scrape tool, `formats: ["links"]`, `maxAge: 0`).
2. Compare the PDF links with `minutes_url` in `data/meetings.json`. Any link not there is a new meeting.
3. Read each new PDF with Firecrawl (`parsers: ["pdf"]`, `maxAge: 0`). Write one JSON file per meeting in a scratch folder
   in the format below, then run `node scripts/merge-minutes.mjs <folder>` and `node scripts/check-data.mjs`.
4. Copy the meeting into Supabase: `node scripts/minutes-sql.mjs <meeting-id> ...` prints SQL (inserts only); run it with the
   Supabase `execute_sql` tool on project `ccvfdtgjwwjfrzcvocom`. Check the counts afterwards.

Meeting JSON (ids: `YYYY-MM-DD` for regular meetings, `YYYY-MM-DD-special` for special meetings; member ids are in `data/members.json`):

```json
{"id":"2026-10-21","date":"2026-10-21","kind":"regular","url":"<minutes PDF>",
 "present":["imes","cherry","rister","crutcher","stewart"],"absent_other":[],
 "summary":["3 to 6 plain-English bullets of what was decided"],
 "vote_notes":["only for split, roll-call or unusual votes, stated factually"],
 "motions":[
  {"m":"rister","s":"crutcher","a":"to approve ...","r":"unanimous"},
  {"a":"to approve the second reading of ...","r":"roll_call","ayes":["cherry","rister"],"nays":["imes"],"note":"Mover and seconder not recorded in the minutes."},
  {"m":"rister","s":"stewart","a":"to ...","r":"not_recorded"}
 ]}
```

`r` values: `unanimous` ("all voted aye"), `roll_call` (with `ayes`/`nays`), `nay` (voice vote with `nays`), `abstain` (with
`abstains`), `no_second` (died), `not_recorded` (the minutes record the motion but no vote). Never assume a vote the
minutes do not record. Check the categories and `dollar_amount` the merge script guesses, and correct them in
`data/motions.json` when they are wrong (for example "amendments" is not a budget item; a dollar figure that is not the
amount being decided should be null).

Minutes are usually posted a month or more after the meeting, once the court approves them at its next meeting.

## 2. Special meetings and agendas

Sources, in order:
- The county's calendar is pulled automatically at every build (`scripts/update-calendar.mjs`); nothing to do for
  regular sessions, work sessions, committee meetings or office closures.
- The Murray Sentinel calendar, Public Meetings: https://themurraysentinel.org/calendar/ (it lists Fiscal Court sessions
  and work sessions and often posts the agenda in the listing; open the Fiscal Court stories near the meeting date).
- The county website home page and https://www.facebook.com/callowaycountyfiscalcourt (if it can be read) for special
  meeting notices. Kentucky requires 24 hours' notice of a special meeting (KRS 61.823).
- Local news (Murray Ledger & Times, WKMS, The Murray Sentinel) for special meeting notices and agenda previews.

Record them in `data/calendar/added.json`:
- A special meeting: an entry in `events` with `"kind": "special_meeting"`, Central time with the offset written out
  (`-06:00` in winter, `-05:00` in summer), location, and a `source_url` a reader can check.
- An agenda: an entry in `agendas`: `{"date":"2026-12-16","kind":"fiscal_court","url":"<agenda PDF or listing>","label":"Agenda","source_label":"The Murray Sentinel"}`
  (use `"kind":"work_session"` or `"committee"` for those meetings). Prefer the county's own PDF when one exists.
- Update `"updated"` to today's date.

## 3. Community events

Keep about the next 60 days filled from the Murray-Calloway County Chamber (https://business.mymurray.com/calendar), the
Murray CVB (https://www.tourmurray.com/events) and The Murray Sentinel calendar, following the `policy` in
`data/calendar/added.json`: county-wide events open to the public and other public meetings; no business promotions,
ribbon cuttings, religious services, campaign or party events. Do not add an event twice (check `id`, title and date).
Ids are `YYYY-MM-DD-short-slug`.

## 4. Optional: refresh the saved copy of the county calendar

The build refreshes it, but the saved copy is what local builds use. To refresh it from the sandbox, read the feed URL
in `scripts/update-calendar.mjs` with Firecrawl (`formats: ["rawHtml"]`), save the text to a file, and run
`node scripts/update-calendar.mjs --file <file>`.

## 5. Publish

`npm run build`, then `node scripts/check-data.mjs`, `node scripts/test-ask.mjs dist/data/ai-corpus.json` and
`node scripts/check-theme.mjs`. Commit with a message that lists what was added, push to the working branch, then
`git push origin HEAD:main`. If a push is rejected, fetch and merge `origin/main`, rebuild, recheck, and push again.

If nothing new turned up, change nothing and report that in one line.
