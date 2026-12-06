# Edge functions

Each folder is one Supabase Edge Function. `common.ts` is identical in every folder (shared helpers: service client,
CORS, rate limits, captcha, admin check, audit, email). Edit `submit-ticket/common.ts` and copy it to the others.

| Function | Purpose |
|---|---|
| brief-weather | Ten-minute NWS proxy for Murray forecasts, hourly periods and alerts; stale cache on upstream failure |
| brief-subscribe | Double opt-in newsletter signup, confirmation and unsubscribe |
| brief-admin | Source-linked editorial queue, issue approval, and retryable email delivery |
| submit-ticket | Create a public road ticket plus private contact record; return the county hand-off packet |
| upload-photo | Accept a photo (JPEG/PNG/WebP, ≤5 MB); remove JPEG EXIF/XMP before private storage pending review. The browser converts selected photos to JPEG first. |
| ticket-action | Resident confirmations, reporter "submitted to county", reporter edits |
| feedback | Ideas, votes, data-error flags, contact messages, official responses |
| admin-action | Editor actions: photo moderation, ticket status, ideas, flags, commitments, ratings, publish; `county_packet` and `county_submitted` for the Send-to-county helper (`docs/COUNTY_FORM.md`) |
| geocode | `{lat,lng}`: the road under a pin from `hub.roads` (the state's road data; Photon/Nominatim only add an address line). `{q}`: places and addresses in Calloway County (Photon, then Nominatim) for the road finder's fallback. Both cached in `hub.geocode_cache`, 300 lookups per IP per day. Photon and Nominatim answer 403 to Supabase's edge network, so the road data is the only reliable part of the reverse answer and the site asks Photon from the browser first (`src/lib/places.ts`); failures are logged |

Secrets (set in the Supabase dashboard, Edge Functions → Secrets): `TURNSTILE_SECRET` (optional captcha),
`RESEND_API_KEY` + `EMAIL_FROM` (optional email), `ADMIN_EMAIL` (flag notifications), `SITE_URL`,
`GITHUB_DISPATCH_TOKEN` + `GITHUB_REPO` (Publish button), `TOKEN_HASH_SALT`, `ALLOWED_ORIGIN`, `ROAD_DEPT_EMAIL` (optional: once the
Road Department agrees to take reports by email, every new ticket is emailed there at once on the resident's behalf, reply-to and
copy to the resident, and the ticket is marked submitted; needs `RESEND_API_KEY` and `EMAIL_FROM`. Without it residents get the
county's web form pre-filled to paste, and the hub team can submit the form for them from Admin → Tickets with the fill bookmark; see
`docs/COUNTY_FORM.md`. That form carries Google reCAPTCHA, which the hub does not work around: a person presses Submit).
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided automatically.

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
- Out-of-scope and opinion requests return fixed hub text, never model text. Plain-text replies are never shown.
- Links to other sites and HTML are stripped. Prior turns are passed as unverified context and cannot be cited.
- Rate limits per device, per IP hash and a global daily cap (`AI_DAILY_LIMIT`, default 400). Turnstile if configured.

Secrets: `ANTHROPIC_API_KEY` (required). Optional: `AI_MODEL`, `AI_DAILY_LIMIT`, `CORPUS_URL`, `SITE_URL`.
Tables: `hub.ai_answers` (30-day retention unless shared), `hub.ai_feedback`; public view `ai_answers_shared`.
Tests: `npm run test:ask` (offline, scripted model); `node scripts/ask-eval.mjs` (live, costs a few dollars).
