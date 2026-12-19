# Murray City section: sources and release process

The `/city` routes use `data/city/murray.json`. They are separate from the county budget, Fiscal Court votes and county road tickets. Murray Independent Schools, Murray State and shared boards are labeled as distinct institutions.

## First release

The City budget page links to the City's FY2027 budget library but makes no adopted-budget claim until the final ordinance and amendments can be checked. Its figures are FY2025 General Fund actuals from the City's audit, statement of revenues, expenditures and changes in fund balance, printed page 55 (PDF page 63). Department figures are selected lines and do not add to a citywide total. The Council roster is the City's term ending December 2026, not the incoming January 2027 administration. The city agendas/minutes search returned no results on December 19; the UI does not invent motions or votes.

## Ongoing agent review

1. **Discover:** Check the City Clerk, Council, calendar, budget/audit library, Planning and board pages, code, official video and state records. Newsrooms can be leads, but keep original publisher and clearly label news-only claims.
2. **Source review:** Record the original URL, publication or meeting date, document status, relevant page/time, and when it was checked. Verify numbers and names against the original record. Avoid treating a proposed ordinance, agenda or draft budget as adopted.
3. **Editorial review:** Independently reread each claim against the record; check the government body, fiscal period, arithmetic, duplicate entries, corrections, and whether wording overstates the evidence. Rereading one source is a quality check, not independent corroboration.
4. **Release:** Add only verified facts to `data/city/murray.json`, marking `source` and `editorial` passed on the fact and the dataset. `npm run check:city` blocks a build if a fact lacks its original city source, valid date or both checks. Put unresolved items in a separate working note or review queue, never in published data. Open a PR, run CI, inspect the mobile and desktop preview, then merge to publish. The original City section release is held for David's review; routine later updates may be merged by the authorized agent after the checks pass.
5. **After release:** Verify live routes and links; send David a concise change log with sources and any held items. Correct errors in the next release and link the public correction log.

This build gate checks structured evidence and recorded review states. It cannot determine whether a reviewer truly read a document or whether a source changed after the checked date. A blocked or missing source remains on hold, with a request to the City Clerk where appropriate. Never infer an affirmative vote from a video clip or news summary without a verifiable complete record.

## Scope and next datasets

- Add the final FY2027 adopted budget and amendments only after obtaining the signed council record. Keep General, special revenue and utility funds separate, with budget versus actual labels.
- Add Council and board meeting records with agenda, minutes, video, action, individual vote and source location. Publish a vote only when the official record supports it.
- Recheck the January 2027 mayor and council roster after terms begin; retain historical terms instead of overwriting them.
- Add city street request routing only after confirming street ownership and an official intake path. Never send a city issue to the county Road Department by default.
