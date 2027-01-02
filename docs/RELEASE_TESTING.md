# Release gate (no additional hosting account)

PRs run the existing CI suite and **Release integration / isolated** on GitHub's standard public-repository runner. The production Pages workflow calls the same integration job before building or deploying, including scheduled rebuilds. Never use paid larger runners, production Supabase branches, or metered API providers for QA. The local stack is disposable; it has its own project ID, local keys, separate config, and no real customer data. The workflow does not inherit production secrets. All provider calls are simulated; the Deno process is only allowed to connect to loopback Supabase.

## Isolation
The runner starts a PostgreSQL 17 Supabase stack in a fresh temporary directory with no cloud link, seed import, or Edge server. Migrations are applied in order in individual transactions with every cron row disabled before commit. This is especially important for migrations 0018 and 0028, which contain production push URLs. The bridge's new outbound connections are blocked before running migrations. A missing legacy status RPC is bootstrapped using its read-only verified production definition and service-only ACL (0007 already requires it); this is a documented historical migration gap, not a production schema change. The test uses public boundary data and synthetic residents, test administrators, email responses, photo, and issues. No production keys or contact data are used.

## Release checklist
1. PR CI + integration green on the exact head; inspect evidence and no skipped/failed checks.
2. Verify browser acceptance and any outstanding coverage gaps. Do not equate mocked Resend responses with real provider acceptance, government acknowledgement or delivery.
3. If an Edge Function changed, independently deploy its exact tested bundle with existing production JWT configuration only after the gates pass. GitHub Pages does not deploy Supabase functions. Keep rollback versions. No blind production workflow testing.
4. Deploy only on passing integration and CI; inspect public production pages read-only, including canonical routes and archive.
5. A failed or canceled gate blocks promotion; no manual bypass. The weekly review remains strictly read-only.

See docs/RELEASE_QA_2027-01-01.md for feature acceptance and remaining external delivery limits.
