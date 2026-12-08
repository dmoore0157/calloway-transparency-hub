# Calloway County Transparency Hub: technical SEO audit

Baseline: December 8, 2026 (UTC), production on `opencalloway.org`, repository main at `6b1eeb2`. This work is only in the Hub repository; no DNS, Google, Supabase or editor configuration changes.

| Check | Baseline | Build change / validation |
| --- | --- | --- |
| Discovery | Both `/robots.txt` and `/sitemap.xml` returned HTTP 404 with a shell. | Generated from the same route set that writes HTML; robots points to the sitemap. Noindex on admin, utility routes, public submission details, and the existing unknown-route fallback. Public newsletter signup is included, never email action URLs. |
| Canonical / metadata | `.com` 301 to `.org`, preserving path and query; Pages sends slashless directory routes to the slash form. No canonical in raw home, Money, Local News or story HTML. Story social metadata exists. | Self-referencing canonical and Open Graph URL use the final slash path. Keep per-page descriptions, section images, and published-only story previews. |
| Heading / images | Home banner and Hero were both H1; some news cards started at H3. Opossum PNG was 3,038,404 bytes at 1536×1024. | Keep one page H1 and proper representative section ordering. Meaningful alt for the story-specific illustration and linked resident photos; empty alt for decorative topic art. Same opossum URL, dimensions and format with a smaller encoding. |
| Structured data | No JSON-LD in raw homepage. | Independent Organization and WebSite; a WebPage tied to the Hub with a citation on published story summaries. No government classification, invented author, or invented publication date. |
| Links | 15 public templates; 116 internal targets (106 2xx, two working calendar feeds, eight HTTP 404 app-fallback URLs). | Point scorecard links to their existing canonical leaders URLs. Generate non-indexed 200 shells for legacy scorecard URLs and known public ticket, idea and commitment IDs only. No report contents are fetched for these shells. |
| External sources | 65/66 links reached via at least one test. A further 60 official-record URLs returned 2xx (some overlap). | Clerk's Facebook share link not independently verified; the companion [SB 110 PDF](https://apps.legislature.ky.gov/law/acts/26RS/documents/0135.pdf) worked. Murray Ledger is subscription gated; Chamber links worked in a browser despite automated challenges. No citations changed. |
| JavaScript off | Raw home, Local News, Money, and story HTML had an empty app root. | Add server-delivered `noscript` content to eligible pages: topic summary, public links and substantive excerpts where available, including source links for articles and motions. JS app and auth/routing remain the same; this is not full SSR or a guarantee of Google indexing. |

## Performance baseline

[PageSpeed Insights report](https://pagespeed.web.dev/analysis/https-opencalloway-org/mv8mokhfmqo3dbt4fa2vig?form_factor=mobile): mobile 69, LCP 18.079 s, CLS 0.150, TBT 53 ms; desktop 78, LCP 3.212 s, CLS 0.111, TBT 0 ms. These are Lighthouse lab measurements, not field Core Web Vitals. Google had no field data on either device profile; INP is not measured by that navigation lab. The carousel image was the mobile LCP element, and the layout shifted as live sections loaded. Reserve the carousel and weather space while data loads and prioritize the first slide. Do not change rendering architecture or auth/backend behavior as part of this pass.

## Search Console

Ownership and sitemap submission were not verified: no apex TXT answer or Google verification meta observed, which does not rule out alternate ownership. In [Search Console](https://search.google.com/search-console), select the `opencalloway.org` Domain property, or add it if missing. If new, paste the exact ownership TXT into Cloudflare DNS at `@`, leave it in place, then click Verify. If already present, check **Settings → Ownership verification**. A verified property owner should use **Indexing → Sitemaps** to submit `https://opencalloway.org/sitemap.xml` and check **Success / Last read**. Use URL Inspection on home, Money, Roads and one story for Google's selected canonical. If a different owner manages the property, have them use **Settings → Users and permissions → Add user** to grant Full access to a chosen Google Account for diagnostics; the owner can submit directly. [Verification](https://support.google.com/webmasters/answer/9008080) · [Sitemaps](https://support.google.com/webmasters/answer/7451001) · [Access](https://support.google.com/webmasters/answer/7687615)

## Backlink plan

- Offer the [Calloway County Public Library](https://callowaycountylibrary.org/) and [Murray State Town & Gown](https://www.murraystate.edu/about/administration/advancement/TownAndGown/members.aspx) the [public meeting calendar](https://opencalloway.org/decisions/calendar/) or [records index](https://opencalloway.org/records/) for their community references.
- Pitch [WKMS](https://www.wkms.org/contact-wkms) and the Murray Ledger & Times one original, dated finding from the [budget dashboard](https://opencalloway.org/money/) or [recorded Fiscal Court votes](https://opencalloway.org/decisions/votes/), with the primary documents and method.
- Offer the [Murray-Calloway Chamber](https://www.mymurray.com/community-resources/) the calendar or [independent road tracker](https://opencalloway.org/roads/), clearly distinguished from the county's official intake.

Start with five personalized drafts. Log target, resource, date and placement; review referral visits and Search Console Links monthly. No paid links, mass directories, swaps or outreach conducted.
