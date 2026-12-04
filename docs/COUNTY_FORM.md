# Sending reports to the Road Department

The county takes road concerns on a web form: <https://callowaycountyky.gov/calloway-county-road-concern/> (WPForms
form 3078). Residents report to the hub first, because the hub posts the problem publicly, tracks it and compares
districts. The county still needs its own copy. This page is how that copy gets there.

## Why the hub does not submit the form itself

The form runs Google reCAPTCHA v3 (invisible, scores each submission on browser signals and behaviour), carries two
honeypot fields that flag a submission as spam when filled, and uses a per-page anti-spam token. These exist to stop
automated submissions. A headless browser scores low and is rejected; getting past that would mean stealth patches,
proxies and solver services, which is evading a government site's anti-abuse controls. The hub does not do that. The
county has not enabled WPForms "dynamic field population", so the form cannot be pre-filled from a link either.

## What happens instead

Three paths, in the order the hub tries them:

1. **Email, when the county agrees.** With the `ROAD_DEPT_EMAIL` secret set on the Edge Functions (plus
   `RESEND_API_KEY` and `EMAIL_FROM`), `submit-ticket` emails every new report to the Road Department at once on the
   resident's behalf, reply-to and copy to the resident, and marks the ticket submitted. Nothing else to do. Ask the
   Road Department for an intake address, or to turn on dynamic field population (then the hub can open their form
   filled and the resident only presses Submit).
2. **The hub team submits the form, without typing.** Admin → Tickets → **Send to county** opens the county's form
   with the ticket's fields encoded after the `#` in the link (a URL fragment never leaves the browser; the county's
   server does not see it). On that page the editor taps the **Fill county form** bookmark. It loads
   `public/county-fill.js` from this site, types every field in, picks the magistrate and severity, never touches the
   honeypot fields, and stops. The editor reads the form and presses *Submit Concern*. When the county's thank-you
   appears, the banner's link returns to Admin → Tickets, where **Yes, mark as submitted** records the hand-off:
   public status "submitted to county", today's date, the county's confirmation number if there was one, and a
   timeline entry. Every submission is a real person's, in a real browser, so reCAPTCHA behaves.
3. **The resident does it.** The hand-off page after a report lists the form's fields in its order with a copy button
   each, and a "mark as sent" box. This is the fallback when neither of the above happens.

### Consent

The report form's contact step has a ticked-by-default box: "The hub team may send this report to the Road Department
for me, with these contact details". Stored as `hub.ticket_contacts.share_with_county` (migration 0010). When a
resident unticks it, the packet carries the problem only; the fill script leaves the contact fields blank and tells
the editor to enter the hub team's own details.

### Setting up the bookmark (once per device)

- Computer: Admin → Tickets → open "Sending reports to the county" and drag **Fill county form** to the bookmarks bar.
- Phone: tap **Copy the bookmark code**, bookmark any page, edit that bookmark and paste the code in place of its
  address; name it "Fill county form". On the county's page, type the name in the address bar and choose it.

The bookmark is only a loader (`src/lib/county.ts`, `bookmarklet()`), so changes to the fill script ship with the
site; nobody re-saves the bookmark.

### Pieces

| Piece | Where |
|---|---|
| Fill script run on the county's page | `public/county-fill.js` (plain JS, no build step) |
| Packet, link and bookmarklet builders | `src/lib/county.ts` |
| Admin flow: Send to county, confirm on return, setup card | `src/pages/admin/Admin.tsx` (`AdminTickets`, `CountySent`, `CountySetup`) |
| Server: `county_packet` (fields in the form's order, contact only with consent), `county_submitted` | `supabase/functions/admin-action/index.ts`; constants in `common.ts` |
| The form's field ids, option strings and saved markup | `public/county-fill.js` (`FIELDS`), `common.ts` (`MAGISTRATES`, `COUNTY_SEVERITIES`), `scripts/fixtures/county-form.html` |
| Test | `node scripts/test-county-fill.mjs` (Playwright; fills the fixture, checks honeypots untouched, nothing posted, confirmation detected, label fallback when ids change) |

### When the county changes its form

Re-save the fixture from the live page, run the test, and update `FIELDS` in `public/county-fill.js` and the option
strings in `common.ts`. The script already falls back to matching labels when field ids move, and reports in its
banner anything it could not fill, so an editor sees the problem on the first use rather than sending a half-filled
form.
