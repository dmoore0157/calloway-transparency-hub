# County turnover, January 4, 2027

New county terms start Monday, January 4, 2027 (first Monday in January).

## What changes

- Paul Rister becomes Judge/Executive. His magistrate record stays on his page.
- Cole Houston (District 3) and Darrell Beane (District 4) join the Fiscal Court.
- Kenny Imes and Don Cherry move to "Former members". Their records stay.
- Jailer: Bradley Wayne Rowland succeeds Kenneth Claud.
- District Judge: Chris Hendricks succeeds Randall Hutchens.

## Steps (on or after January 4, Central time)

1. `node scripts/turnover-2027.mjs`
   - It refuses to run before January 4, and it refuses to run twice.
   - It edits data/members.json and data/officials.json.
   - It prints the SQL for the Supabase mirror.
2. Run the printed SQL once on project ccvfdtgjwwjfrzcvocom.
3. Run the checks: `npm run build`, `node scripts/check-data.mjs`, `node scripts/check-city.mjs`, `npx tsc -b --noEmit`, `node scripts/test-ask.mjs dist/data/ai-corpus.json`.
4. Commit and push to the branch and to main.
5. After the deploy, check these live pages:
   - /leaders
   - /leaders/rister
   - /leaders/houston
   - /leaders/office/jailer

## How the pages follow the data

- A member with a `term_start` and no minutes from that date on shows "Took office ...". Votes appear once the first minutes from the new term are posted. This is `noRecordYet` in src/lib/data.ts.
- `prior_title` and `role_since` mark Rister's move from magistrate to Judge/Executive.
- An office with `previous` shows who held it before.

When the first January minutes are merged, the new members get rosters and scores automatically. No code change is needed.
