# Open Calloway merchandise setup — updated Dec 25, 2026 CT

## Active channel
- Printify Pop-Up Store: https://open-calloway.printify.me/. Original API store remains intact as a legacy draft source.
- Customers pay Printify; fulfillment, applicable deductions and refunds are handled through the Pop-Up transaction model. Earnings are paid via Stripe after verification. Printify's US payout cycle is generally the 15th of the following month for eligible earnings. David remains the merchant of record; seller tax obligations have not been independently verified; David should confirm them.
- 26 migrated products are Published as of Dec 25; 62 enabled variants, all available at supplier verification. 12 supplier/blueprint shipping profiles returned. Old text-only cap and a duplicate-titled sticker remain in legacy; no opossum products. Printify-generated storefront was cleaned of an unverifiable testimonial and generic social links.
- 25 draft prices reset to a roughly 40% **gross product margin**; future default margin set to 40%. Quarter-zip's existing 39–40% gross margin preserved. Gross margin is before shipping differences, taxes, refunds and other costs; not net earnings. The actual catalog and costs are admin-only, not embedded in storefront source.
- Manual approval selected, but Printify may automatically submit a paid Pop-Up order after its documented deadline. This is not a substitute for keeping products unpublished during launch review.
- Printify displays account verified and ready for transactions and payouts. David completed verification directly; no bank details were accessed. The exact Printify-directed DNS-only CNAME for shop.opencalloway.org points at custom-domains-cname-target.printify.me (TTL 300). Printify marked the domain Active; initial HTTPS browsing and checkout worked, but the branded hostname later returned HTTP 500. Use the verified Printify hostname until the branded hostname is reliable. No main-site DNS changed.

## Integration
- Encrypted catalog and draft tokens remain scoped; no order, payment, webhook, shop-management or user-info permissions. Do not expose secrets or rotate without a verified replacement.
- merch-catalog v4 tested against the Pop-Up destination: unauthorized public-key request returned 403; authorized server-only request returned 200 with 26 products/62 available variants. Explicit legacy option only for administrator use. API visible flag is not proof of a public listing; Printify UI confirmed all 26 Published and the quarter-zip was independently verified on the public Printify hostname.
- merch-draft-pilot is a read-only legacy verifier. No new orders, charges or samples placed.
- Admin ledger is protected by admin RLS and append-only. Reconcile real sales, production, shipping, applicable taxes and refunds against Printify Wallet → Pop-Up Transactions and payout statements; do not count the payout as a second sale. No actual transactions fabricated. Price planning uses an editable illustrative reserve, zero unverified additional deduction, and the live supplier costs; not realized net profit.
- Storefront on merch/integration-staging only; public-facing data shows verified retail ranges, point-in-time availability, supplier average production, estimates and seasonal concept labels. Artwork placements are illustrations; see Printify for actual mockups. Quarter-zip Sport-Tek ST357 in black and true navy (XS–4XL) is a DTF print, not embroidery. Typical US planning delivery is 4–12 business days standard, 6–15 economy if offered, after production submission; not guaranteed. Actual destination quote and tax pending; holiday delays may apply.
- Staged catalog has checkout URLs to the verified Printify hostname for the 26 published items. Thirty additional concepts remain non-orderable. No main branch update or frontend deployment.

## Dec 25 launch and follow-up
- David explicitly authorized all 26 verified products at their configured prices. Printify confirmed publication; the quarter-zip was separately authorized without a physical sample. Its public description explicitly states DTF (not embroidery), digital mockups and no physical sample review. No sample or paid test order placed.
- Live store: https://open-calloway.printify.me/. Branded domain configured but intermittent HTTP 500; monitor before advertising it. Checkout reached the contact-information step with a $21.08 white/L tee, $4.39 estimated shipping and $25.47 before tax; test cart cleared. No payment, order or buyer details entered. Actual delivery and tax vary by checkout.
- Valentine's Day collection is published, not yet featured on home/navigation. The acrylic keychain public image is missing despite supplier mockup sync; investigate. No opossum designs, rejected hat or duplicate sticker released.
- Confirm seller tax responsibilities and monitor live orders, customer support, production and shipping. Reconcile real Pop-Up transactions and net earnings; no invented margins. Review additional design concepts and physical proof before any further launch, except where David expressly waives review. Merch's daily operating instructions updated; prior approval limits remain.
- Stage-only changes: do not deploy the main Transparency Hub or merge the staging branch without express authorization. Full production build remains unverified.

Official references:
- https://help.printify.com/hc/en-us/articles/12051908094993-How-will-my-Pop-Up-Store-earnings-be-paid-out
- https://help.printify.com/hc/en-us/articles/12051129478417-What-is-Printify-Pop-Up-Store
- https://help.printify.com/hc/en-us/articles/4483608076945-How-do-I-set-up-sales-tax-through-my-sales-channel

Validation: prior targeted TypeScript check passed for the storefront and admin merchandise module. December 25 live link mapping validated against the 26 catalog records; rerun full TypeScript and production build before deployment.
