# Edge functions

Each folder is one Supabase Edge Function. `common.ts` is identical in every folder (shared helpers: service client,
CORS, rate limits, captcha, admin check, audit, email). Edit `submit-ticket/common.ts` and copy it to the others.

| Function | Purpose |
|---|---|
| brief-weather | Ten-minute NWS proxy for Murray forecasts, hourly periods and alerts; stale cache on upstream failure |
| brief-subscribe | Double opt-in newsletter signup, confirmation and unsubscribe. `remind_pending` (cron secret) sends each unconfirmed signup one reminder after two days |
| brief-events | Signed Resend webhook (`verify_jwt: false`) for `email.bounced`, `email.complained` and `email.suppressed`, for a plan with a second webhook endpoint. Needs `RESEND_BRIEF_WEBHOOK_SECRET`; answers 503 until it is set. On the one-endpoint plan `road-replies` receives these events and applies the same rules (`events.mjs`, identical in both folders) |
| brief-admin | Source-linked editorial queue, issue approval, and retryable email delivery |
| submit-ticket | Create a public road ticket and private contact record, verify the mapped maintainer, optionally email the responsible agency with explicit resident consent, and return an honest hand-off status |
| county-send | Editors only (`verify_jwt: true`): show where an existing County report would be emailed, then send it once from its reply address, record the dispatch and tell the reporter. Same secrets as `submit-ticket` |
| road-replies | Signed Resend `email.received` webhook: match the per-ticket reply address, privately retain the message, screen and summarize safe replies, and relay to an opted-in reporter; exceptions stay in Admin review. As the account's one webhook endpoint it also receives `email.bounced`, `email.complained` and `email.suppressed` and applies the Brief's suppression rules |
| upload-photo | Accept a photo (JPEG/PNG/WebP, ≤5 MB); remove JPEG EXIF/XMP before private storage pending review. The browser converts selected photos to JPEG first. |
| ticket-action | Resident confirmations, reporter "submitted to county", reporter edits |
| feedback | Ideas, votes, data-error flags, contact messages, official responses |
| admin-action | Editor actions: photo moderation, ticket status, ideas, flags, commitments, ratings, publish; County form helper (`docs/COUNTY_FORM.md`); private agency reply and failed dispatch queues |
| push | Optional alerts for the installable hub (Web Push, `verify_jwt: false`): `key`, `subscribe`, `status`, `unsubscribe`, `test`, and `run`, which pg_cron calls every 5 minutes (and the deploy workflow after each deploy) to alert new minutes, agendas, special meetings, sent Brief issues and status changes on followed road reports, each once. `weather`, which pg_cron calls every minute, alerts each new National Weather Service warning, watch or advisory for the Today page's forecast point once per event (updates to the same event are not re-sent; tests and cancellations never are), to devices with the Weather alerts topic (migration `0028_weather_push_alerts.sql`, which also added the topic to every device that already had alerts on). Its VAPID key pair is generated on first use and kept in `hub.push_keys`; no secrets to set. Migration `0018_web_push.sql` |
| geocode | `{lat,lng}`: the road under a pin from `hub.roads` (the state's road data; Photon/Nominatim only add an address line). `{q}`: places and addresses in Calloway County (Photon, then Nominatim) for the road finder's fallback. Both cached in `hub.geocode_cache`, 300 lookups per IP per day. Photon and Nominatim answer 403 to Supabase's edge network, so the road data is the only reliable part of the reverse answer and the site asks Photon from the browser first (`src/lib/places.ts`); failures are logged |

Secrets (set in the Supabase dashboard, Edge Functions → Secrets): `TURNSTILE_SECRET` (optional captcha),
`RESEND_API_KEY` + `EMAIL_FROM` (optional email), `ADMIN_EMAIL` (flag notifications), `SITE_URL`,
`GITHUB_DISPATCH_TOKEN` + `GITHUB_REPO` (Publish button), `TOKEN_HASH_SALT`, `ALLOWED_ORIGIN`, `ROAD_DEPT_EMAIL` (optional: once the
Road Department agrees to take reports by email, every new ticket is emailed there at once on the resident's behalf, reply-to and
copy to the resident, and the ticket is marked submitted; needs `RESEND_API_KEY` and `EMAIL_FROM`. Without it residents get the
county's web form pre-filled to paste, and the hub team can submit the form for them from Admin → Tickets with the fill bookmark; see
`docs/COUNTY_FORM.md`. That form carries Google reCAPTCHA, which the hub does not work around: a person presses Submit).
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided automatically.

### Agency road reporting and replies

Apply migration `0016_road_agency_dispatch.sql` before deploying the three changed functions and the new `road-replies` function (`verify_jwt: false`; it verifies the raw Svix webhook signature). `submit-ticket`, `ticket-action`, and `admin-action` keep JWT verification enabled. Do not set the enabling secrets until the inbound route and an end-to-end test have succeeded.

1. Set up Resend Receiving on an inbound-only domain such as `replies.opencalloway.org` (or its assigned `.resend.app` address), with an `email.received` webhook to `https://ccvfdtgjwwjfrzcvocom.supabase.co/functions/v1/road-replies`. Store the signing secret in `RESEND_WEBHOOK_SECRET`. Set `ROAD_REPLY_DOMAIN` to the exact receiving domain. Store a separate Full access key as `RESEND_INBOUND_API_KEY` for retrieving received email; the existing sending-only `RESEND_API_KEY` cannot read it. This makes a unique `roads+ct-YYYY-NNNN@domain` reply address for each ticket. A normal sending domain alone does not receive replies.
2. Confirm the County Road Department accepts emailed reports and set `ROAD_DEPT_EMAIL` to its authorized address. Until then, the hub must leave the County web form for a person to submit; its reCAPTCHA is never bypassed. The City form explicitly submits by email to `Fortis_StreetComplaint@murrayky.gov`: City emails are on by default; set `CITY_ROAD_EMAIL_ENABLED=false` to stop them.
3. Keep `RESEND_API_KEY`, `EMAIL_FROM`, `SITE_URL` configured. Test a consented County and City report with the agency or an authorized test recipient, verify the PDF fields, capture an agency reply, check the private review queue, and ensure only the reporter sees its summary. Confirm opt-out, unknown maintainer, send failure, and duplicate webhook paths.

An email provider accepting a send is logged as *emailed*, never agency acknowledgement. Replies with attachments, missing authentication evidence or uncertain AI review wait privately for an editor. The original email body and the resident contact record are never published. A failed send remains visible in Admin → Tickets. Do not treat the City's PDF Submit action as a web API; it opens an email in compatible PDF software.

Road list in the database: migration `0009_roads_from_state_data.sql` adds `hub.refresh_roads(url)`, which loads the
published `data/roads.json` into `hub.roads` and re-snaps every ticket. Run `select * from hub.refresh_roads();` as the
owner after each road-list deploy (or pass a branch's raw GitHub URL to load before the deploy).

## ask (Ask the records)

Answers residents' questions using only the hub's records. Claude (default `claude-opus-5-5`, server-side refusal
fallbacks on) runs a tool loop over the published corpus (`/data/ai-corpus.json`, built by `scripts/build-ai-corpus.mjs`
on every site build) and live views (commitments, road requests). Tools: `search_records`, `get_records`,
`query_motions` (exact counts), `calculate`, `live_commitments`, `road_requests`, and `respond` (final answer).

Guardrails enforced in code, not only in the prompt:
- An answer is shown only if every citation points to a record retrieved in that request and every figure in it
  appears in the retrieved records or a `calculate` result. One repair attempt; otherwise the answer is withheld.
- Every phone number in an answer must appear in a retrieved record, so a reporting contact is copied, never recalled.
- Out-of-scope and opinion requests return fixed hub text, never model text. Plain-text replies are never shown.
- Links to other sites and HTML are stripped. Prior turns are passed as unverified context and cannot be cited.
- Rate limits per device, per IP hash and a global daily cap (`AI_DAILY_LIMIT`, default 400). Turnstile if configured.

Who handles what: `data/service_guides.json` holds the guides the assistant uses for "who is responsible for this and
where do I report it" (state highways, county roads, city streets, litter and dumping). The corpus build turns each
into a `service_guide` record and adds the list of state-maintained routes from `data/roads.json`. To add or correct a
guide, edit that file from the agency's own page, list the page under `sources`, and update `checked`. The site deploy
publishes the corpus; the prompt and checks change only when the `ask` function is redeployed.

Secrets: `ANTHROPIC_API_KEY` (required). Optional: `AI_MODEL`, `AI_DAILY_LIMIT`, `CORPUS_URL`, `SITE_URL`
(defaults to `https://opencalloway.org`).
Tables: `hub.ai_answers` (30-day retention unless shared), `hub.ai_feedback`; public view `ai_answers_shared`.
Tests: `npm run test:ask` (offline, scripted model); `node scripts/ask-eval.mjs` (live, costs a few dollars).
