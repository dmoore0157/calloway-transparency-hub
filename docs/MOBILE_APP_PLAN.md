# Plan: iPhone and Android apps for the Calloway Transparency Hub

Status: proposal, December 2026. Written so each phase can be handed to Claude Code as-is.
(This replaces the earlier iPhone-only plan, `docs/IOS_APP_PLAN.md`.)

**Step zero, done December 2026: the installable website.** Before paying for either store, the hub itself became
installable for free: a Home Screen icon (`scripts/brand/app-icon.svg`), offline use through a service worker
(`scripts/build-sw.mjs`), and opt-in alerts through Web Push (`src/lib/pwa.ts`, `supabase/functions/push`, migration
`0018_web_push.sql`), all explained at opencalloway.org/app. Visits from the Home Screen icon show up as
"installed-app" in Admin → Traffic, and `hub.push_subscriptions` counts alert sign-ups. Use those numbers to decide
whether the store apps below are worth building. Fresh alert setup preselects all general topics, while existing subscriptions retain their saved choices. New stories and calendar listings are alerted once, with a separate upcoming-event reminder about 24 hours before the event. The first backend scan seeds existing stories and calendar entries without sending old announcements. If they are, the push backend here is reused: the store apps add
Expo push tokens next to the Web Push addresses.

## 1. The recommendation in one paragraph

Build one real native app with **Expo (React Native) and TypeScript**, in a new `mobile/` folder of this repository,
and ship it to **both the App Store and Google Play from the same code**. It reads the same public data the website
already publishes. Do not ship a wrapper around the website: Apple rejects apps that are "a repackaged website" (App
Review Guideline 4.2, minimum functionality), Google Play has a similar rule for webview-only apps, and the website
already works well on phones. The app earns its place with the things a website does badly on a phone: **alerts** (a
new agenda, new minutes, your road report changed), **reporting a road problem with the camera and GPS**, a **Home
Screen widget** with the next meeting, and **working offline**. Expo builds both apps in the cloud, so no Mac is
required, and the code stays TypeScript like the rest of the hub, so Claude Code can reuse the hub's data types and
logic. About 95% of the code is shared; the Android-only work is store setup, push credentials, link verification,
a few permission screens and, later, the widget.

## 2. Features

### Version 1.0 (the first store release, iPhone and Android together)

| Feature | What residents get | Built on |
|---|---|---|
| **Today** home screen | Next public meeting with its agenda, the latest Fiscal Court decisions, open road requests near you, newest Brief stories | `data/meetings.json`, `data/motions.json`, calendar feed, `tickets_public`, `brief_stories` |
| **Alerts** (push notifications), each one opt-in | "Agenda posted for Wednesday's Fiscal Court meeting", "Minutes for Dec 16 are up", "Special meeting called", "Your road report CT-2026-0042 was sent to the county / marked fixed", weekly Calloway Brief | New `push_devices` table and `send-push` edge function (section 4). Expo's push service delivers through Apple (APNs) and Google (Firebase Cloud Messaging) |
| **Report a road problem** | Take a photo, the app fills in the GPS location, suggests the road and magistrate district, warns about nearby duplicates, submits, and keeps the report on the phone to follow | Existing `submit-ticket`, `upload-photo`, `nearby_tickets`, `geocode`; reporter secret kept in the iOS Keychain or Android Keystore (`expo-secure-store` covers both) |
| **My reports** | Status timeline for every report made from this phone, with alerts on changes | `ticket_events_public`, reporter secret |
| **Meetings and votes** | Meeting list, plain-English summaries, each motion with mover, seconder and result, link to the official minutes PDF | Same JSON the site publishes |
| **Calendar** | Public meetings and county-wide events; "Add to my calendar" with one tap (Apple Calendar or Google Calendar) | `calendar-all.ics` / `data/calendar` |
| **County and City** | The same County / Murray City split as the website | `data/city/murray.json`, `city_snapshot_public` |
| **Search** | Search across meetings, motions, budget lines, officials, audits; works offline for everything already downloaded | Search index built from the published JSON |
| **Who represents me** | Find your magistrate from your location or an address | `data/districts.json` polygons, on-device lookup |
| **Share** | Every screen has a share link that opens the same page on opencalloway.org (or in the app, if installed) | Universal links on iPhone, App Links on Android (section 4) |

### Version 1.1

- **Ask the records** inside the app, through the existing `ask` edge function, with the same citations and limits as the website.
- **Home Screen widgets**: next meeting countdown, your open road reports. Widgets are native code on each platform:
  a small Swift extension on iPhone (plus a Lock Screen widget) and a separate Android widget
  (`react-native-android-widget`). Build the iPhone one first, then the Android one.
- **Budget explorer**: where the money goes, budget vs. actual and line items, using the same chart rules as the website.
- **Leaders**: profiles with votes, attendance, commitments, audits and election results, under the published methodology.

### Later, only if residents use the app

- Siri / Shortcuts on iPhone and Google Assistant App Actions on Android ("When is the next Fiscal Court meeting?").
- Live Activity on iPhone on meeting day (from "meeting starts in 1 hour" to "minutes posted"); on Android, an
  ongoing notification does the same job.
- Tablet layouts (iPad and Android tablets).

### Deliberately left out

- **Accounts and logins.** Not needed: alerts are tied to an anonymous device code, and road reports to the secret
  the phone already keeps. No accounts also means no account-deletion feature for Apple or Google to review, and no
  personal data to protect.
- **Editor and admin tools.** Editors keep using the website's Admin pages.
- **Ads, tracking SDKs, and any campaign or endorsement content.** The App Store privacy label and the Google Play
  Data safety form can then both say no data is used for tracking or shared, and the app follows the hub's rule:
  report what the records say, the same way for every official.

## 3. How it fits the existing hub

```
calloway-transparency-hub/
  src/ scripts/ data/ supabase/      website and backend (unchanged)
  mobile/                            new Expo app (one codebase for iPhone and Android)
    app/                             screens (Expo Router: today, meetings, roads, calendar, city, search, settings)
    src/lib/                         data loading, offline cache, push registration, secure storage for reporter secrets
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
- **Platform differences stay small.** Screens are shared. Where the platforms differ (the Android back button,
  notification channels, permission wording, the share sheet), the code uses Expo's built-in handling or a
  `Platform.OS` branch, not a second set of screens.
- **Backend.** One new table, one new edge function, and small hooks in existing places (section 4). The backend
  does not care which platform a device is on; it stores the platform only to report counts.
- **Analytics.** A cookieless count like the website's (screen name, device class, app version, platform), through
  the existing `track_view` with an `/app/...` path prefix, so the Admin traffic page shows app use next to web use.
  No third-party analytics SDK (including no Firebase Analytics, even though Firebase is used for Android push).

## 4. Backend work (Supabase and the website)

1. **Migration `0018_push_devices.sql`**:
   - `hub.push_devices`: Expo push token, platform (`ios` or `android`), topics chosen (`agendas`, `minutes`,
     `special_meetings`, `brief`, `city`), the ticket ids the device follows, created and last-seen times.
   - Row-level security on, with no direct access. The app talks to it only through `register-device`.
   - Devices not seen for 180 days are deleted by a nightly job. As with the analytics cleanup, that job's SQL
     contains deletes, so it is run once by hand in the SQL Editor.
2. **Edge function `register-device`**: saves or updates a token and its topics. It is rate-limited. To follow a
   ticket, the device must prove it holds that ticket's reporter secret.
3. **Edge function `send-push`**: callable only with the service key. It sends through Expo's push service in
   batches (Expo hands each message to Apple or Google), drops tokens that Apple or Google report as invalid, and
   logs every send to `hub.push_log`, so editors can see what went out.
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
   - **Android notification channels:** one channel per topic (Agendas, Minutes, Special meetings, Road reports,
     Brief), so residents can also turn each one off in Android's own settings.
5. **Links that open in the app:**
   - **iPhone (universal links):** publish `/.well-known/apple-app-site-association` from `public/`.
   - **Android (App Links):** publish `/.well-known/assetlinks.json` from `public/`, holding the app's package name
     (for example `org.opencalloway.hub`) and the SHA-256 fingerprint of the app signing key. Google Play signs the
     app, so the fingerprint comes from the Play Console (App integrity page) after the first upload; EAS can print
     it too. The file must list that Play key, or links fall back to the browser.
   - `.nojekyll` already exists, so GitHub Pages will serve the `.well-known` folder. Add a Cloudflare rule that
     serves both files as `application/json` and never redirects them.
   - opencalloway.org links then open in the app when it is installed and in the browser when it is not.
6. **Website**:
   - "Get the app": Apple's Smart App Banner meta tag on iPhone; on Android, a small dismissible banner with the
     Google Play link (Android has no built-in equivalent for store apps), shown only to Android browsers.
   - A short App privacy section on the Records page, covering both apps.

## 5. Things only you can do (before or alongside Phase 1)

1. **Apple Developer Program enrollment** ($99 a year).
   - **As an individual:** your own name shows as the seller on the App Store.
   - **As an organization:** needs a legal entity and a free D-U-N-S number, and the store shows the
     organization's name. This fits the nonprofit plan discussed earlier, and a registered nonprofit can ask Apple
     for a fee waiver.
2. **Google Play Console account** ($25, one time). Google's rules differ from Apple's in one way that matters:
   - **As a personal account:** Google requires new personal accounts to run a **closed test with at least 12
     testers who stay opted in for 14 days in a row** before the app can go to production. You also verify your
     identity (legal name and address from a Google payments profile), verify your email and phone with one-time
     codes, and **prove you have a real Android phone** by signing in to the Play Console app on it. The developer
     name on the listing can be "Open Calloway", but Google also shows your legal name, your country and the
     developer email address. A personal account can be converted to an organization account later.
   - **As an organization:** no 12-tester requirement, but it needs the same D-U-N-S number and legal entity as
     Apple, and the organization's website must be verified.
   - My recommendation for both stores: if the entity is coming within a couple of months, wait and enroll both as
     the organization. Moving an app from a personal account to an organization later is possible on both stores
     but slow. If you enroll as yourself, start recruiting the 12 Android testers early (section 6).
   - Check both stores' current rules when you enroll; Google in particular has changed its tester numbers before.
3. **An Expo account** (free) for cloud builds and push notifications. Claude Code will ask you to sign in once with
   `eas login`; never paste the password into chat.
4. **A Firebase project** (free) for Android push. Android notifications go through Google's Firebase Cloud
   Messaging. You create the project in the Firebase console, download the FCM v1 service-account key, and upload it
   to Expo yourself (`eas credentials`, or the Expo website). Never paste the key into chat or commit it. Only
   Firebase Cloud Messaging is used: no Firebase Analytics, Crashlytics or other Firebase SDKs.
5. **App name and icon.**
   - Apple rejects apps that look like official government apps when they aren't (Guideline 5.2), and Google Play's
     impersonation and misrepresentation policy treats a false government affiliation the same way. Use a name like
     **"Open Calloway: Transparency Hub"**, not "Calloway County".
   - The first screen and both store descriptions should say the app is independent and not affiliated with
     Calloway County government or the City of Murray.
   - Android also needs an adaptive icon (a foreground layer on a plain background) and a 1024 × 500 feature
     graphic for the Play listing; Claude Code can make both from the iPhone icon.
6. **A support URL and privacy policy URL.** Both stores need them. Both can be pages on opencalloway.org; Claude
   Code will write them.
7. **Testers.**
   - iPhone: a handful of residents through TestFlight, a magistrate's office if they want, and you.
   - Android: at least 12 people with Android phones for the closed test if you enroll as a person (a Google Group
     or a list of their Gmail addresses), opted in for 14 straight days. Fewer are fine for an organization account.
   - **You need an Android phone.** For a personal Google account it is required: Google checks that you have one
     through the Play Console app before you can publish. It is also the only good way to check the camera, GPS and
     notifications. A used Pixel is the most predictable choice.

## 6. Build phases (with the prompt to give Claude Code for each)

Each phase ends with something you can install: on iPhone through TestFlight, on Android through a Play internal test
(or by opening the build link from Expo on an Android phone). Start every Claude Code session in this repository so it
reads this plan and the existing code. Every phase builds and checks both platforms unless it says otherwise.

### Phase 0: Setup (about 1 to 2 days)
> Read docs/MOBILE_APP_PLAN.md. Create the Expo app in `mobile/` with Expo Router and TypeScript, the hub's colors and
> fonts from `src/theme.css`, the iOS bundle id and Android package name `org.opencalloway.hub`, an adaptive Android
> icon, and an EAS config with development, preview and production profiles for both platforms. Add
> `scripts/sync-shared.mjs` and a CI check that the shared code matches. Add `mobile/` to the CI workflow (typecheck,
> lint, tests) without changing the website's deploy. Stop when `npx expo start` runs and CI passes.

You then run `eas login`, `eas build --profile development --platform ios` and
`eas build --profile development --platform android` once, and install the development builds on your iPhone and on
the Android phone or emulator.

### Phase 1: Read-only app (about 1 to 2 weeks)
> Build the Today, Meetings (list, meeting, motion), Calendar (with Add to Calendar for Apple and Google calendars),
> County and City, Who represents me, and Search screens from the published JSON at opencalloway.org/data, with an
> offline cache and background refresh. Every screen links to its source record and has Share. Use the website's
> wording and its neutrality rules. Handle the Android back button and edge-to-edge display. Add the cookieless screen
> count through `track_view` with an `/app` path prefix and the platform. Write tests for data loading, search and
> the district lookup. Ship a TestFlight build and a Play internal-test build.

**If you enrolled with Google as a person, start the 14-day closed test at the end of this phase** with the 12
testers, using this build and each later one. The clock then runs while Phases 2 to 4 are built, so it doesn't add
time at the end. Testers must stay opted in for all 14 days.

### Phase 2: Road reports with the camera (about 1 week)
> Add Report a road problem using the existing `submit-ticket`, `upload-photo`, `nearby_tickets` and `geocode` edge
> functions: camera or photo library, GPS location with a map pin to adjust, suggested road and district, the
> duplicate warning, and the same consent text as the website. If TURNSTILE_SECRET is set on the edge functions, get
> the token from Cloudflare Turnstile in a small in-app web view. Store reporter secrets with expo-secure-store
> (Keychain on iPhone, Keystore on Android). Add My reports with each ticket's status timeline. Ask for camera and
> location permission only when the resident taps Report, with plain-language reasons; on Android use the system
> photo picker so no storage permission is needed, and ask only for approximate or precise location as the resident
> chooses. Ship TestFlight and Play test builds.

### Phase 3: Alerts (about 1 week)
> Add migration 0018 (push_devices with platform, push_log), the `register-device` and `send-push` edge functions,
> the alert hooks in `ticket-action` and `admin-action`, the "new records" GitHub Action, and the Brief alert in
> `brief-send`. In the app, add an Alerts settings screen with each topic off by default and a short explanation, and
> follow-ticket alerts for My reports. On Android, create one notification channel per topic and ask for the
> notification permission (Android 13 and later) only when the resident turns on a topic. Add the nightly cleanup SQL
> as a separate file for me to run. Test on both platforms with a test ticket. I will have uploaded the Firebase FCM
> key to Expo before this phase.

### Phase 4: Links and store submission (about 1 to 1.5 weeks, plus review: Apple usually 1 to 3 days, Google a few hours to about a week)
> Add universal links (apple-app-site-association) and Android App Links (assetlinks.json with the Play app-signing
> SHA-256) in public/, the Cloudflare content-type rule for both, and the app's associated domains and intent filters.
> Add the Smart App Banner and the Android Get-it-on-Google-Play banner on the website, and the privacy and support
> pages. Prepare both listings:
> - App Store: description, keywords, screenshots for 6.9" and 6.5" iPhones, the privacy label answers, and review
>   notes.
> - Google Play: short and full description, phone screenshots, the feature graphic, the Data safety form answers,
>   the content rating questionnaire, the target audience (not for children), and the app access notes.
> Both review notes explain that the hub is independent and how to test a road report without sending one to the
> county. Run a full test round on both platforms, then submit to both stores.

Google only lets you apply for production access once the closed test has run its 14 days (personal accounts). If
the test is still running when Phase 4 is done, ship iPhone first and Android when the test completes.

### Phase 5 (version 1.1): Ask, widgets, budget and leaders (3 to 4 weeks)
> Add Ask the records through the existing `ask` edge function with citations and the same limits; Home Screen
> widgets for the next meeting and open road reports (on iPhone, an Expo config plugin with a small Swift widget
> extension plus a Lock Screen widget; on Android, react-native-android-widget); the budget explorer and leader
> profiles following the website's chart and methodology rules.

**Rough total for version 1.0 on both platforms:** about 5 to 7 weeks of evenings with Claude Code (about one more
week than iPhone alone), plus store review. For a personal Google account, the 14-day closed test runs alongside
Phases 2 to 4, so it adds nothing if you start it on time.

## 7. Costs

| Item | Cost |
|---|---|
| Apple Developer Program | $99 a year (fee waiver possible for a registered nonprofit) |
| Google Play Console | $25 once |
| Firebase (Cloud Messaging only) | Free |
| Expo (cloud builds and push notifications) | Free tier covers a project this size, though two platforms use build minutes twice as fast; check Expo's current limits before Phase 0 |
| An Android phone (required for a personal Google account) | About $100 to $200 for a used Pixel |
| Supabase, Cloudflare, GitHub Pages | Already in place; push sends add almost nothing |
| Ask the records in the app | Same per-question AI cost as the website; it shares the existing limits |

## 8. Risks and how the plan handles them

| Risk | Handling |
|---|---|
| Apple or Google rejects it as "just the website" | Native features in 1.0: camera and GPS reports, alerts, offline use, add-to-calendar, and widgets in 1.1 |
| Either store reads it as an official government app | Independent name, a first-run notice, both store descriptions, and review notes |
| Google's 12-tester, 14-day closed test (personal accounts) delays Android | Recruit testers before Phase 1 ends and start the test then; or enroll as the organization, which skips it; or ship iPhone first |
| Android phones vary more than iPhones | Test on one real Android phone plus the emulator at a small and a large screen size; Play's pre-launch report also runs the app on several devices automatically |
| Too many alerts | Every topic off by default; at most one alert per record; Android channels let residents mute a topic in system settings; editors can see the send log |
| App and website disagree | Shared code synced by a script and checked in CI; both read the same published data |
| Road reports from the app bypass the website's checks | The app uses the same edge functions, consent text and review queue. The functions check a Cloudflare Turnstile token whenever `TURNSTILE_SECRET` is set (it isn't yet). Once it is, the app gets a token from Turnstile shown in a small in-app web view. Apple's App Attest and Google's Play Integrity can be added later as checks that a request really comes from the app. |
| Personal data | No accounts. A device push token and securely stored reporter secrets only. The privacy label and the Data safety form both say no tracking and no data sold or shared. |
| Android links open in the browser instead of the app | assetlinks.json lists the Play signing key (not only the upload key); Phase 4 checks it with Google's link verification tool before release |

## 9. Decisions for you before Phase 0

1. Enroll with Apple and Google as yourself now, or wait for the nonprofit entity? (As yourself, Google adds the
   12-tester, 14-day closed test.)
2. App name. Suggested: "Open Calloway: Transparency Hub".
3. Both platforms in the same release (recommended: about one more week), or iPhone first and Android a few weeks
   later?
4. Which alerts are on by default for new installs: none (recommended), or agendas and minutes?
5. An Android phone: buy a used one or borrow one? (Required for a personal Google account.)
6. A dedicated contact email for both stores, such as apps@opencalloway.org forwarded to your inbox, so your
   personal address isn't shown on the listings.
