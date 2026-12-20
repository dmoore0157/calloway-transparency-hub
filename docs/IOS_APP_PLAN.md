# Plan: an iPhone app for the Calloway Transparency Hub

Status: proposal, December 2026. Written so each phase can be handed to Claude Code as-is.

## 1. The recommendation in one paragraph

Build a real native app with **Expo (React Native) and TypeScript**, in a new `mobile/` folder of this repository,
reading the same public data the website already publishes. Do not ship a wrapper around the website: Apple rejects
apps that are "a repackaged website" (App Review Guideline 4.2, minimum functionality), and the website already works
well on phones. The app earns its place with the things a website does badly on an iPhone: **alerts** (a new agenda,
new minutes, your road report changed), **reporting a road problem with the camera and GPS**, a **Home Screen widget**
with the next meeting, and **working offline**. Expo builds the iOS app in the cloud, so no Mac is required, and the
code stays TypeScript like the rest of the hub, so Claude Code can reuse the hub's data types and logic.

## 2. Features

### Version 1.0 (the first App Store release)

| Feature | What residents get | Built on |
|---|---|---|
| **Today** home screen | Next public meeting with its agenda, the latest Fiscal Court decisions, open road requests near you, newest Brief stories | `data/meetings.json`, `data/motions.json`, calendar feed, `tickets_public`, `brief_stories` |
| **Alerts** (push notifications), each one opt-in | "Agenda posted for Wednesday's Fiscal Court meeting", "Minutes for Dec 16 are up", "Special meeting called", "Your road report CT-2026-0042 was sent to the county / marked fixed", weekly Calloway Brief | New `push_devices` table and `send-push` edge function (section 4) |
| **Report a road problem** | Take a photo, the app fills in the GPS location, suggests the road and magistrate district, warns about nearby duplicates, submits, and keeps the report on the phone to follow | Existing `submit-ticket`, `upload-photo`, `nearby_tickets`, `geocode`; reporter secret kept in the iOS Keychain |
| **My reports** | Status timeline for every report made from this phone, with alerts on changes | `ticket_events_public`, reporter secret |
| **Meetings and votes** | Meeting list, plain-English summaries, each motion with mover, seconder and result, link to the official minutes PDF | Same JSON the site publishes |
| **Calendar** | Public meetings and county-wide events; "Add to my calendar" with one tap | `calendar-all.ics` / `data/calendar` |
| **County and City** | The same County / Murray City split as the website | `data/city/murray.json`, `city_snapshot_public` |
| **Search** | Search across meetings, motions, budget lines, officials, audits; works offline for everything already downloaded | Search index built from the published JSON |
| **Who represents me** | Find your magistrate from your location or an address | `data/districts.json` polygons, on-device lookup |
| **Share** | Every screen has a share link that opens the same page on opencalloway.org (or in the app, if installed) | Universal links (section 4) |

### Version 1.1

- **Ask the records** inside the app, through the existing `ask` edge function, with the same citations and limits as the website.
- **Home Screen and Lock Screen widgets**: next meeting countdown, your open road reports.
- **Budget explorer**: where the money goes, budget vs. actual and line items, using the same chart rules as the website.
- **Leaders**: profiles with votes, attendance, commitments, audits and election results, under the published methodology.

### Later, only if residents use the app

- Siri / Shortcuts ("When is the next Fiscal Court meeting?").
- Live Activity on meeting day (from "meeting starts in 1 hour" to "minutes posted").
- iPad layout.
- Android: Expo builds Android from the same code, which costs about one more week.

### Deliberately left out

- **Accounts and logins.** Not needed: alerts are tied to an anonymous device code, and road reports to the secret
  the phone already keeps. No accounts also means no account-deletion feature for Apple to review, and no personal
  data to protect.
- **Editor and admin tools.** Editors keep using the website's Admin pages.
- **Ads, tracking SDKs, and any campaign or endorsement content.** The App Store privacy label can then say
  "Data Not Collected" for tracking, and the app follows the hub's rule: report what the records say, the same way
  for every official.

## 3. How it fits the existing hub

```
calloway-transparency-hub/
  src/ scripts/ data/ supabase/      website and backend (unchanged)
  mobile/                            new Expo app
    app/                             screens (Expo Router: today, meetings, roads, calendar, city, search, settings)
    src/lib/                         data loading, offline cache, push registration, Keychain for reporter secrets
    src/shared/                      types and pure helpers shared with the website (copied by a script, see below)
    app.config.ts, eas.json
```

- **Data.** The app reads the same files the website publishes at `https://opencalloway.org/data/*.json` and the
  calendar feed, and the same public Supabase views the website uses (`tickets_public`, `brief_stories`,
  `city_snapshot_public`, ...). It caches everything on the phone and refreshes in the background. Nothing about how
  data is published needs to change. The site is now behind Cloudflare, which caches these files.
- **Shared code.** Types and pure functions (vote labels, date formats, district lookup, search scoring) live in one
  place and are copied into `mobile/src/shared/` by `scripts/sync-shared.mjs`, so the website and the app can't
  drift apart. A check in CI fails if they differ.
- **Backend.** One new table, one new edge function, and small hooks in existing places (section 4).
- **Analytics.** A cookieless count like the website's (screen name, device class, app version), through the
  existing `track_view` with a `/app/...` path prefix, so the Admin traffic page shows app use next to web use.
  No third-party analytics SDK.

## 4. Backend work (Supabase and the website)

1. **Migration `0018_push_devices.sql`**:
   - `hub.push_devices`: Expo push token, topics chosen (`agendas`, `minutes`, `special_meetings`, `brief`,
     `city`), the ticket ids the device follows, created and last-seen times.
   - Row-level security on, with no direct access. The app talks to it only through `register-device`.
   - Devices not seen for 180 days are deleted by a nightly job. As with the analytics cleanup, that job's SQL
     contains deletes, so it is run once by hand in the SQL Editor.
2. **Edge function `register-device`**: saves or updates a token and its topics. It is rate-limited. To follow a
   ticket, the device must prove it holds that ticket's reporter secret.
3. **Edge function `send-push`**: callable only with the service key. It sends through Expo's push service in
   batches, drops tokens that Apple reports as invalid, and logs every send to `hub.push_log`, so editors can see
   what went out.
4. **Who triggers alerts:**
   - **Road ticket status changes:** `ticket-action` and `admin-action` already record status events. They call
     `send-push` for devices following that ticket.
   - **New minutes, agendas and special meetings:** the daily runbook (docs/RUNBOOK_MEETINGS_AND_CALENDAR.md) adds
     them to the data. A small GitHub Action compares the published data before and after each deploy and calls
     `send-push` for anything new. Alerts therefore go out only after a person has checked the record, the same
     review the website gets.
   - **Calloway Brief:** the existing Monday `brief-send` workflow also sends the "Brief is out" alert.
   - Every alert is a plain statement of what was posted, with a link to the record, and the same wording for
     every official.
5. **Universal links**:
   - Publish `/.well-known/apple-app-site-association` from `public/`. `.nojekyll` already exists, so GitHub Pages
     will serve the folder.
   - Add a Cloudflare rule that serves the file as `application/json`.
   - opencalloway.org links then open in the app when it is installed and in the browser when it is not.
6. **Website**:
   - An "Get the app" banner, using Apple's Smart App Banner meta tag.
   - A short App privacy section on the Records page.

## 5. Things only you can do (before or alongside Phase 1)

1. **Apple Developer Program enrollment** ($99 a year).
   - **As an individual:** your own name shows as the seller on the App Store.
   - **As an organization:** needs a legal entity and a free D-U-N-S number, and the store shows the
     organization's name. This fits the nonprofit plan discussed earlier, and a registered nonprofit can ask Apple
     for a fee waiver.
   - My recommendation: if the entity is coming within a couple of months, wait and enroll as the organization,
     because moving an app from a personal account to an organization later is possible but slow.
2. **An Expo account** (free) for cloud builds and push notifications. Claude Code will ask you to sign in once with
   `eas login`; never paste the password into chat.
3. **App name and icon.**
   - Apple rejects apps that look like official government apps when they aren't (Guideline 5.2). Use a name like
     **"Open Calloway: Transparency Hub"**, not "Calloway County".
   - The first screen and the store description should say the app is independent and not affiliated with
     Calloway County government or the City of Murray.
4. **A support URL and privacy policy URL.** Both can be pages on opencalloway.org; Claude Code will write them.
5. **TestFlight testers.** A handful of residents, a magistrate's office if they want, and you.

## 6. Build phases (with the prompt to give Claude Code for each)

Each phase ends with something you can install on your iPhone through TestFlight. Start every Claude Code session
in this repository so it reads this plan and the existing code.

### Phase 0: Setup (about 1 day)
> Read docs/IOS_APP_PLAN.md. Create the Expo app in `mobile/` with Expo Router and TypeScript, the hub's colors and
> fonts from `src/theme.css`, and an EAS config with development, preview and production profiles. Add
> `scripts/sync-shared.mjs` and a CI check that the shared code matches. Add `mobile/` to the CI workflow (typecheck,
> lint, tests) without changing the website's deploy. Stop when `npx expo start` runs and CI passes.

You then run `eas login` and `eas build --profile development --platform ios` once, and install the development
build on your phone.

### Phase 1: Read-only app (about 1 to 2 weeks)
> Build the Today, Meetings (list, meeting, motion), Calendar (with Add to Calendar), County and City, Who represents
> me, and Search screens from the published JSON at opencalloway.org/data, with an offline cache and background
> refresh. Every screen links to its source record and has Share. Use the website's wording and its neutrality rules.
> Add the cookieless screen count through `track_view` with an `/app` path prefix. Write tests for data loading,
> search and the district lookup. Ship a TestFlight build.

### Phase 2: Road reports with the camera (about 1 week)
> Add Report a road problem using the existing `submit-ticket`, `upload-photo`, `nearby_tickets` and `geocode` edge
> functions: camera or photo library, GPS location with a map pin to adjust, suggested road and district, the
> duplicate warning, and the same consent text as the website. If TURNSTILE_SECRET is set on the edge functions, get
> the token from Cloudflare Turnstile in a small in-app web view. Store reporter secrets in the iOS Keychain. Add My
> reports with each ticket's status timeline. Ask for camera and location permission only when the resident taps
> Report, with plain-language reasons. Ship a TestFlight build.

### Phase 3: Alerts (about 1 week)
> Add migration 0018 (push_devices, push_log), the `register-device` and `send-push` edge functions, the alert hooks
> in `ticket-action` and `admin-action`, the "new records" GitHub Action, and the Brief alert in `brief-send`. In the
> app, add an Alerts settings screen with each topic off by default and a short explanation, and follow-ticket alerts
> for My reports. Add the nightly cleanup SQL as a separate file for me to run. Test with a TestFlight build and a
> test ticket.

### Phase 4: Links and App Store submission (about 1 week, plus Apple's review, usually 1 to 3 days)
> Add universal links (apple-app-site-association in public/, the Cloudflare content-type rule, and the app's
> associated domains), the Smart App Banner on the website, and the privacy and support pages. Prepare the App Store
> listing: description, keywords, screenshots for 6.9" and 6.5" iPhones, the privacy label answers, and review notes
> that explain the hub is independent and how to test a road report without sending one to the county. Run a full
> TestFlight round, then submit.

### Phase 5 (version 1.1): Ask, widgets, budget and leaders (2 to 3 weeks)
> Add Ask the records through the existing `ask` edge function with citations and the same limits; Home Screen and
> Lock Screen widgets for the next meeting and open road reports (Expo config plugin with a small Swift widget
> extension); the budget explorer and leader profiles following the website's chart and methodology rules.

**Rough total for version 1.0:** about 4 to 6 weeks of evenings with Claude Code, plus Apple's review.

## 7. Costs

| Item | Cost |
|---|---|
| Apple Developer Program | $99 a year (fee waiver possible for a registered nonprofit) |
| Expo (cloud builds and push notifications) | Free tier covers a project this size; check Expo's current limits before Phase 0 |
| Supabase, Cloudflare, GitHub Pages | Already in place; push sends add almost nothing |
| Ask the records in the app | Same per-question AI cost as the website; it shares the existing limits |

## 8. Risks and how the plan handles them

| Risk | Handling |
|---|---|
| Apple rejects it as "just the website" | Native features in 1.0: camera and GPS reports, alerts, offline use, add-to-calendar, and widgets in 1.1 |
| Apple reads it as an official government app | Independent name, a first-run notice, the store description, and review notes |
| Too many alerts | Every topic off by default; at most one alert per record; editors can see the send log |
| App and website disagree | Shared code synced by a script and checked in CI; both read the same published data |
| Road reports from the app bypass the website's checks | The app uses the same edge functions, consent text and review queue. The functions check a Cloudflare Turnstile token whenever `TURNSTILE_SECRET` is set (it isn't yet). Once it is, the app gets a token from Turnstile shown in a small in-app web view. Apple's App Attest can be added later as a check that a request really comes from the app. |
| Personal data | No accounts. A device push token and Keychain-held reporter secrets only. The privacy label says no tracking. |

## 9. Decisions for you before Phase 0

1. Enroll with Apple as yourself now, or wait for the nonprofit entity?
2. App name. Suggested: "Open Calloway: Transparency Hub".
3. iPhone only at first, or Android in the same release (about one more week)?
4. Which alerts are on by default for new installs: none (recommended), or agendas and minutes?
