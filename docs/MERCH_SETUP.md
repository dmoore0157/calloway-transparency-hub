# Open Calloway merchandise setup — Dec 24, 2026 CT

## Active channel
- Printify Pop-Up Store: https://open-calloway.printify.me/. Original API store remains intact as a legacy draft source.
- Customers pay Printify; fulfillment, applicable deductions and refunds are handled through the Pop-Up transaction model. Earnings are paid via Stripe after verification. Printify's US payout cycle is generally the 15th of the following month for eligible earnings. David remains the merchant of record; confirm applicable sales and income tax obligations before launch.
- 26 migrated drafts verified unpublished; 62 enabled variants, all available at verification. 12 supplier/blueprint shipping profiles returned. Old text-only cap and a duplicate-titled sticker remain in legacy; no opossum products. Printify-generated storefront was cleaned of an unverifiable testimonial and generic social links.
- 25 draft prices reset to a roughly 40% **gross product margin**; future default margin set to 40%. Quarter-zip's existing 39–40% gross margin preserved. Gross margin is before shipping differences, taxes, refunds and other costs; not net earnings. The actual catalog and costs are admin-only, not embedded in storefront source.
- Manual approval selected, but Printify may automatically submit a paid Pop-Up order after its documented deadline. This is not a substitute for keeping products unpublished during launch review.
- Stripe identity and bank verification must be completed directly by David; no financial or identity information in chat, code, ledger or logs. Custom domain and live collections remain blocked by verification and first publication respectively. No DNS changes made.

## Integration
- Encrypted catalog and draft tokens remain scoped; no order, payment, webhook, shop-management or user-info permissions. Do not expose secrets or rotate without a verified replacement.
- merch-catalog v4 tested against the Pop-Up destination: unauthorized public-key request returned 403; authorized server-only request returned 200 with 26 products/62 available variants. Explicit legacy option only for administrator use. API visible flag is not proof of a public listing; Printify UI confirmed all 26 unpublished.
- merch-draft-pilot is a read-only legacy verifier. No new orders, charges or samples placed.
- Admin ledger is protected by admin RLS and append-only. Reconcile real sales, production, shipping, applicable taxes and refunds against Printify Wallet → Pop-Up Transactions and payout statements; do not count the payout as a second sale. No actual transactions fabricated. Price planning uses an editable illustrative reserve, zero unverified additional deduction, and the live supplier costs; not realized net profit.
- Storefront on merch/integration-staging only; public-facing data shows verified draft retail ranges, point-in-time availability, supplier average production, estimates and seasonal concept labels. Artwork placements are illustrations until supplier proof is reviewed. Quarter-zip Sport-Tek ST357 in black and true navy (XS–4XL) is a DTF print, not embroidery. Typical US planning delivery is 4–12 business days standard, 6–15 economy if offered, after production submission; not guaranteed. Actual destination quote and tax pending; holiday delays may apply.
- No public checkout URLs; no main branch update or frontend deployment.

## Launch checklist
1. David completes Stripe human verification, required entity/identity/tax and bank details inside Printify. Confirm merchant tax obligations before selling.
2. Confirm exact Printify instructions for shop.opencalloway.org; add only exact subdomain DNS once available, preserving main-site records.
3. Review all print proofs, product descriptions, size/color options, customer total (especially low-priced items with shipping), refunds and true net economics. Concept-only additional shirts, hoodies, caps and seasonal designs need approved product-specific proofs; excluded designs stay excluded. 
4. Review draft storefront and approve launch. Only then publish selected products, create live collections, verify buyer checkout and delivery quotes, link the branded destination, and deploy the hub integration.
5. Reconcile first real transactions; record actual costs and refunds, compare to estimated margin, then adjust based on evidence. Merch automation remains review-only until authorized for live operations.

Official references:
- https://help.printify.com/hc/en-us/articles/12051908094993-How-will-my-Pop-Up-Store-earnings-be-paid-out
- https://help.printify.com/hc/en-us/articles/12051129478417-What-is-Printify-Pop-Up-Store
- https://help.printify.com/hc/en-us/articles/4483608076945-How-do-I-set-up-sales-tax-through-my-sales-channel

Validation: targeted TypeScript check passed for the storefront and admin merchandise module. A full repository production build has not been verified; run the complete build before launch.
