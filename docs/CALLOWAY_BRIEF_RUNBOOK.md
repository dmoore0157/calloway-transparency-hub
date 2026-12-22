# The Calloway Brief: release and editorial runbook

## Release order

1. Review the landing page, news archive, images, and admin queue in the feature branch. Rebase if the road map or reporting work has changed Home.tsx, App.tsx, or Shell.tsx.
2. The Brief schema in `supabase/migrations/0011_brief.sql` is already applied to the Calloway Supabase project. In another environment, apply it after `0010_county_consent.sql`. Confirm hub is an exposed API schema (the existing admin already uses it).
3. Deploy brief-weather, brief-subscribe, and brief-admin with verify_jwt=false as specified in supabase/config.toml. Each function checks its own authorization where necessary. Do not advertise newsletter signup until its function and email settings are ready.
4. Configure Edge Function secrets: NWS_USER_AGENT (a truthful contact address for NWS requests), SITE_URL=https://opencalloway.org, ALLOWED_ORIGIN=https://opencalloway.org, RESEND_API_KEY, EMAIL_FROM (verified sender), BRIEF_POSTAL_ADDRESS (the mailing address required in messages), BRIEF_CRON_SECRET (long random value), and optionally OPENAI_API_KEY for illustrations. Existing SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are supplied by Supabase. Keep keys server side.
5. Add the same BRIEF_CRON_SECRET as a GitHub Actions repository secret. The brief-send.yml schedule calls the function Monday at 7 a.m. Central to create a weekly draft and again at noon Central to send only that Monday's approved weekly issue. Cubit's Monday editorial task reviews sources and all changes since the last sent issue, publishes verified stories, removes unchanged repeats, and approves the current weekly issue. If the review does not approve it, nothing is sent. Monthly issues remain a manual option.
6. Merge the feature branch only after a working backend test. The existing main workflow then publishes the site. Check both domains, weather states, admin, signup confirmation, and unsubscribe. Send a small internal issue first.

## Editorial process

- Discover a candidate from a local newsroom or public notice. Record the original HTTPS URL, publisher, original date, a short original summary, category, and linked public record in Admin → The Brief. Drafts are invisible to the public.
- Check the original source and date. Prefer a licensed image with an explicit credit. If none is available, save the draft and select **Generate labeled AI illustration**. This uses the OpenAI API only when configured; it never publishes automatically. Review for invented people, signage, data, or documentary implications, then publish.
- The home page and recent board show only the last three months. Older published stories remain in the searchable archive. Retract or correct a story through its editor status; the publisher remains credited.
- A newsletter draft is assembled from published stories. Cubit checks the previous sent issue and the intervening records, verifies links and material updates, adjusts priority, adds meeting context, and approves only after review. Delivery is batched at up to 90 new messages per call for a low volume sender. Successes are recorded per recipient; the next scheduled run resumes partial delivery. Review sender limits before the audience exceeds 90/day or 1,000 recipients.
- Subscriber emails, confirmation tokens, and deliveries are private server tables. Signup is double opt-in. Every issue includes an unsubscribe link and mailing address.

## Unconfirmed signups, bounces and complaints

Migration `0022_brief_subscriber_hygiene.sql`. Rules live in `supabase/functions/brief-subscribe/hygiene.mjs`; `npm run test:brief` checks them.

- **Statuses.** `pending` (signed up, not confirmed), `active`, `unsubscribed`, `bounced` (the mailbox permanently rejected mail), `complained` (the reader marked a message as spam). Issues go only to `active`.
- **One reminder.** `brief-reminders.yml` calls `brief-subscribe` with `{"action":"remind_pending"}` once a day, using the same `BRIEF_CRON_SECRET` as the Monday send. A signup still pending two days after its confirmation email gets a single reminder; none is sent for a signup older than 21 days. Run the workflow by hand to send due reminders now.
- **Links keep working.** A reminder or a repeat signup issues a new link, and the link in the earlier email still confirms. Confirmation emails to one address are capped at three a day.
- **Cleanup.** The nightly database job `brief-purge-unconfirmed` runs `hub.purge_stale_brief_signups()`: a signup never confirmed within 30 days of its last confirmation email is deleted, including one that bounced. A former reader who asked to rejoin and never confirmed is closed as unsubscribed instead, which keeps their delivery history. The signup page and the reminder state the 30 days, so change all three together.
- **Bounces and complaints.** Resend's free plan allows one webhook endpoint, and that endpoint is the road replies webhook. Its event list includes `email.bounced`, `email.complained` and `email.suppressed`, and `road-replies` applies the Brief's rules to them after checking the signature with `RESEND_WEBHOOK_SECRET`. No second webhook or secret is needed. A temporary bounce is ignored. A reader marked `complained` is not emailed again, even after a new signup. A `bounced` reader can sign up again, and opening a confirmation link clears the flag. `brief-events` holds the same rules for a plan with a second endpoint (it needs `RESEND_BRIEF_WEBHOOK_SECRET` and answers 503 without it). The rules live in `events.mjs`, kept identical in both function folders.
- **Checking the list.** `select status, count(*) from hub.brief_subscribers group by 1;` and, for a bounce, `suppressed_reason`. Confirmation still happens when the link is opened; a mail scanner that opens links can confirm on a reader's behalf, which a confirm button on the hub would prevent if it ever matters.

## Limits and follow-up

- Local news intake is a human curated queue. There is no dependable licensed feed configured for local publishers, and no article is auto published. A source feed or publisher agreement can later populate drafts without relaxing editorial review.
- Forecast data comes from the National Weather Service, cached for ten minutes with a stale fallback. If the function or NWS is down, readers get a link to the official forecast.
- AI illustration requests incur API usage fees. They are optional, editor initiated, and never described as a photo from the event. Launch illustrations are included as static assets.
- The existing cookieless trackView still counts route changes. Weather refreshes and carousel movement do not add page views; the brief and newsletter pages are ordinary navigations.
