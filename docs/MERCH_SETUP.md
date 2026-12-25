# Open Calloway merch integration (Dec 24, 2026 CT)

## Status
- Printify API store ID 30243107, name Open Calloway. Manual order approval. Free plan.
- Separate encrypted Edge Function secrets: PRINTIFY_CATALOG_TOKEN (shops/catalog/products/providers read) and PRINTIFY_DRAFT_TOKEN (same reads plus products.write and uploads.read/write). Neither has orders, payment, webhook, shop-management, or user-info scopes. Do not expose secrets to browser or logs. Rotate before token expiration.
- merch-catalog deployed and independently tested: anonymous access denied, authorized read succeeded. Catalog is inventory/cost information only, not a list of public products.
- merch-draft-pilot deployed version 4, read-only verifier for the existing pilot: no upload, create, update, publish, or order endpoint. Previous bounded create and reprice calls completed and verified.
- Actual transaction ledger hub.merch_ledger is protected by admin RLS, no anon access, append-only, no fake transactions; separate estimated pricing model.
- Admin dashboard, navigation and source on merch/integration-staging only; no frontend deployment and build not yet verified.

## Verified pilot
Printify product ID 6b2df38e27c5adb0f804f36b: Open Calloway Civic Badge | Sport-Tek Performance Quarter-Zip. Supplier Printify Choice, ST357, blueprint 1106 provider 99, DTF printed left chest (not embroidery), True Navy and Black XS–4XL, 16 variants in stock during verification, visible false, no publish call. Printify-generated mockup reviewed visually. User-owned artwork from Open-Calloway-Apparel-Artwork.zip, Open-Civic.png (1536 × 1024 RGBA). The original embroidery-style design is visually textured; physical proof is still required before publishing.

| Size | production | proposed retail | estimated contribution |
| --- | ---: | ---: | ---: |
| XS–XL | $24.47 | $40.99 | $12.87 |
| 2XL | $26.29 | $43.99 | $13.81 |
| 3XL | $29.90 | $48.99 | $14.80 |
| 4XL | $31.70 | $51.99 | $15.77 |

Actual supplier US first-item shipping at verification $3.99 and provider average production 4 business days, shipping handling profile 10 days. Not guaranteed. Model: standard domestic Stripe card fee estimate 2.9% + $0.30 on total, 5% reserve on item revenue, 30% target contribution as fraction of item price, buyer pays actual shipping separately. This is an estimate (not a reported sale or realized profit). Printify's own pricing benchmark may display a different target.

## Launch blockers
1. David must add a payment card or sufficient balance to Printify. Account had no saved card and $0 balance; manual approval remains on.
2. More apparel/seasonal drafts: use verified supplier-specific print files, exact positions and enabled variants. Simplify embroidery-style artwork to flat thread colors and confirm digitized proofs for caps and embroidered quarter-zip. Do not use rejected original hat, duplicate existing titles, or include opossum designs.
3. Review actual mockups, size/color availability and per-variant economics; choose what to publish. Do not assume Printify visible=true means public listing.
4. Stripe sandbox Checkout: confirm tax configuration and business registrations; create server-only restricted test credentials; verified signed webhooks (checkout.session.completed / async_payment_succeeded only when paid, async_payment_failed), idempotency and order reconciliation. Do not enable live checkout or submit real orders until verified. Separate order-scoped credentials and explicit authorization are required. No automatic fulfillment.
5. Build/typecheck staging admin and storefront before merging. Never deploy checkout or promote products without verified pricing, tax, shipping, and checkout.
6. Customer support, refunds and promotional posts remain review-only until authorized. Do not use personal data in ledger notes.
