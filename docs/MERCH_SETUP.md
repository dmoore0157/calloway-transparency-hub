# Open Calloway merch integration (Dec 24, 2026 CT)

## Active channel: Printify Pop-Up Store
- Pop-Up store **30246945**, Open Calloway, https://open-calloway.printify.me/; created in Printify. The previous API store **30243107** remains intact as the legacy draft source. Its card/balance and standalone Stripe Checkout requirements are superseded, not carried forward.
- Pop-Up buyer pays Printify at checkout. Printify deducts production, shipping, applicable supplier taxes and refunds and sends earnings via Stripe payout. US payout cycle generally 15th for prior month's eligible earnings, subject to verification/holds. David remains the merchant of record and must address applicable sales and income tax obligations; do not treat Pop-Up as a marketplace facilitator or promise tax collection.
- No products published yet. 26 existing products submitted for copy (23 then 3); old text-only cap and duplicate-titled Meet Me on the Square sticker held in legacy. Verify destination count/titles after asynchronous copy and review any missing items, inventory, variants, descriptions and print placement before retrying. No opossum artwork.
- Printify generated a local-heritage themed storefront; fabricated testimonial and generic social-icon block were removed. Verify any photo/location claims before launch.
- Custom domain shop.opencalloway.org is intended; Printify requires Stripe payout verification first. Use exact provider DNS instructions only, never change the main hub records.
- Stripe onboarding (identity/tax/business/bank) must be completed by David securely inside Printify. No bank data in chat, code, ledger or logs; no buyer payment integration or own Stripe Checkout required.

## Integration
- Encrypted secrets PRINTIFY_CATALOG_TOKEN (shops/catalog/products/providers read) and PRINTIFY_DRAFT_TOKEN (same reads plus products.write and uploads.read/write). No order, payment, webhook, shop-management or user-info scopes. Do not expose secrets.
- merch-catalog v4 default source 30246945, explicit legacy source only for admin request; rejects opossum products and old cap. Admin-only, no checkout/order permissions. **Pop-Up API read access still needs end-to-end verification**. Never represent legacy inventory as actual live sales inventory. 
- merch-draft-pilot remains read-only legacy quarter-zip verifier; no writes.
- hub.merch_ledger protected by admin RLS, append-only, no fabricated transactions. Reconcile actual sales, costs, supplier taxes and refunds against Printify Wallet → Pop-Up Transactions and settlement statements. Avoid double-counting a payout as revenue. 
- Admin dashboard/staged storefront are on merch/integration-staging only; changes not deployed or build-tested. Catalog estimates use configurable extra deduction and reserve, no assumed standalone Stripe fee. Reserve is illustrative and not a verified tax rate.

## Verified legacy pilot
Original quarter-zip 6b2df38e27c5adb0f804f36b, Sport-Tek ST357, Printify Choice blueprint 1106 provider 99, DTF printed left chest (not embroidery), True Navy and Black XS–4XL (16 variants). Supplier prices $24.47 XS–XL, $26.29 2XL, $29.90 3XL, $31.70 4XL; original retail drafts $40.99/$43.99/$48.99/$51.99. First-item US shipping then $3.99; verify Pop-Up variant costs, shipping, customer price and actual deductions anew. Source mockup previously reviewed visually; physical proof recommended. No sample order placed.

## Remaining launch work
1. Complete David's Stripe identity and bank payout verification; ensure seller business/merchant and sales tax obligations are addressed with appropriate advice.
2. Confirm copy completion; reconcile titles and destination product IDs, verify all details, prices and stock. More apparel and seasonal designs need verified print files and mockups. Exclude rejected cap, duplicate titles and opossum designs.
3. Configure branded domain from exact Printify records after verification; preserve original API store.
4. Confirm margin estimates and actual payout reporting; track real expenses and transactions separately. No standalone Stripe direct checkout or live API order permissions.
5. Build/typecheck staging storefront, link to verified Pop-Up destination after verification and launch review. No main site deployment or live checkout while pending.
6. Review publish readiness including taxes, refund policy, product shipping and quality; no promotional posts or paid orders until ready.

Official references:
- https://help.printify.com/hc/en-us/articles/12051908094993-How-will-my-Pop-Up-Store-earnings-be-paid-out
- https://help.printify.com/hc/en-us/articles/12051129478417-What-is-Printify-Pop-Up-Store
- https://help.printify.com/hc/en-us/articles/4483608076945-How-do-I-set-up-sales-tax-through-my-sales-channel
