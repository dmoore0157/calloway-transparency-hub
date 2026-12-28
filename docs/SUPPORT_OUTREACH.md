# Asking for support: where and how

The hub asks for support only in these places, always with one short line, one link to `/support`, and the same promise: **gifts buy no say over what is published.** Push alerts never carry a donation ask; they stay records-only.

| Where | What readers see | Code |
| --- | --- | --- |
| Every page, from the 3rd view | Slim banner. Closing it hides it 45 days; tapping Support hides it 180 days. Never on /support, /admin or shared answers. | `src/components/SupportBanner.tsx` |
| Phone menu, More list | "Support the hub (keeps it free)" | `src/components/Shell.tsx` |
| Local News page, bottom | "Keep Local News and the Brief free" note | `src/pages/brief/Brief.tsx` |
| Ask the records, after an answer | "Answers like this cost money to run" note (not on shared answers) | `src/pages/ask/Ask.tsx` |
| Get the app page, bottom | "Free to install, free to use" note | `src/pages/app/GetApp.tsx` |
| Every Brief issue | Amber box above the footer, HTML and plain text | `supabase/functions/brief-admin/common.ts`, `index.ts` |
| Brief welcome email | Sent once when a reader confirms; one paragraph on how the hub stays free | `supabase/functions/brief-subscribe/index.ts` |
| Support page | 2027 budget, first funding goal with progress, and the quarterly "Money in and money out" report | `data/giving.json` |
| Print | Letter-size flyer with two QR codes (hub and /support) | `public/print/hub-flyer.pdf`, `.png` |

## Budget and goal

 `data/giving.json` holds the budget lines, the goals and the public aggregate funding snapshot. Budget lines must sum to `budget.total`. Reconcile the following amounts in dollars against the private ledgers and set `progress.as_of` together:
- `net_direct_contributions`: verified eligible successful non-test direct contributions after fees and refunds; exclude publisher test payments and merchandise payments.
- `net_merchandise_proceeds`: actual item and shipping revenue minus verified production, supplier shipping/tax, payment fees, refunds and other known merchandise costs. Do not count payout transfers as revenue, forecast margins, or duplicate sales. Record missing costs, including unallocated overhead, and adjust the next snapshot after reconciliation.
- `merchandise_pending_payout`: the portion still pending settlement, disclosed separately from cash received. `publisher_merchandise_proceeds`: proceeds from actual publisher purchases, disclosed within the merchandise total (not counted again).
- `allocated_to_prior_goals`: combined funding already allocated to completed milestones; retain cumulative contributions for annual progress. When the first goal is met, move the next one to the top of `goals` and increase this allocation by the completed goal's actual allocation.
The page **derives** the combined earned total and progress from the two net components in integer cents. Update both source totals, not a second manually entered total. Use the same reconciled figures and date in the newsletter and funding thermometer; distinguish earned proceeds from received cash, exclude test donations, never name givers or customers, and record pending settlements. When a quote comes in, replace the estimate and its `basis`.

## Quarterly report (January, April, July, October)

Add one entry to `data/giving.json` → `reports` for the quarter just ended, then push. The first one, in January 2027, covers October to December 2026:

```json
{ "year": 2026, "quarter": 4, "received": 0, "fees": 0, "refunds": 0, "net_merchandise_proceeds": 0, "merchandise_cash_received": 0, "merchandise_pending_payout": 0, "givers": 0,
  "spent": [ { "item": "Web addresses", "amount": 0 }, { "item": "Database and hosting", "amount": 0 },
             { "item": "AI for Ask the records and summaries", "amount": 0 }, { "item": "Email delivery", "amount": 0 } ],
  "note": "" }
```

`received` is before Stripe fees (Stripe dashboard → Balances → Reports, by quarter). Never name givers. Enter net merchandise proceeds (after recorded expenses and refunds) separately, report the amount actually paid out during the quarter as merchandise_cash_received (which may be for a prior quarter's sale), and disclose the amount pending at period end. Do not double-count merchandise costs or later payout transfers as earned revenue. The cash carry-forward calculation uses received direct gifts less payment fees and refunds, plus merchandise cash received, less Hub spending; earned merchandise proceeds and pending payout are informational in that cash calculation. If spending exceeds that funding, the page says the publisher paid the difference.

## Flyer

QR codes point to `https://opencalloway.org/?ref=flyer` and `https://opencalloway.org/support?ref=flyer`. Good spots: the library, the courthouse annex bulletin board, coffee shops, Fiscal Court and city council meeting handouts, MSU bulletin boards, church and civic-club newsletters.

## Social posts (drafts)

Keep them about what the hub does; ask once, at the end, and never alongside a post about a specific official.

1. **What it is.** "Calloway County's budgets, Fiscal Court votes, road reports and City of Murray records, in plain English and linked to the original documents. Free, no ads, no account: opencalloway.org"
2. **Ask the records.** "Ask a question about county or city money, votes or audits and get an answer with sources you can check. Try it: opencalloway.org/ask"
3. **The Brief.** "One email a week: local news, road-report updates, and what Fiscal Court decided, with links to the minutes. Sign up free: opencalloway.org/brief/newsletter"
4. **Support (at most once a month).** "The Transparency Hub is free for everyone and has no ads or paywall. Readers who find it useful cover the running costs: web addresses, the database, records requests. Gifts buy no say over what's published. opencalloway.org/support"
5. **Quarterly (with the report).** "Here's what the hub received from readers last quarter and what it paid for, line by line: opencalloway.org/support#report"
6. **The goal.** "Running Open Calloway in 2027 is estimated to cost $5,127. Every line is posted, including what's still an estimate. The first goal is $600, which pays for AI answers in Ask for the year. Gifts aren't tax-deductible right now, and they buy no say over what's published. opencalloway.org/support"
