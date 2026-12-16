# Synthetic CSV import and dashboard history

Visit `/overview/history` from the Overview link. This is a durable, authenticated slice, not an extension of the in-memory demo. Use Supabase data mode with an existing active Admin/CFO membership and MFA. A password-only session, other roles, disabled app access, and other tenants cannot read or import this company-wide data.

An Admin/CFO first explicitly approves `usd-over-100-v1`. The immutable policy stores a USD 10000-cent threshold and approving user/time. A transaction strictly above that threshold is pending review. Exactly $100.00 is not flagged. `unknown` category always requires review. Each imported row stores the evaluated policy version, explanation, review state, actor and time. These advisory flags do not authorize, block, or initiate payments.

## Format v1

Download `/samples/synthetic-transactions.csv`. UTF-8, optional BOM, LF or CRLF, exact header:

```csv
transaction_id,posted_on,merchant,amount,currency,category
syn-001,2026-12-01,Synthetic Supply,24.99,USD,supplies
syn-002,2026-12-01,Synthetic Supply,24.99,USD,supplies
syn-003,2026-12-02,Synthetic Travel,125.00,USD,travel
syn-004,2026-12-03,Synthetic Unknown,12.00,USD,unknown
```

This deliberately restricted CSV dialect does not support quoting, embedded commas/newlines, or extra columns. Maximum 100 KB and 500 rows. Dates must be valid ISO dates in 2020–2100. USD amounts require exactly two decimal places, positive and at most $1,000,000.00. Categories: `supplies`, `travel`, `unknown`. Merchant labels must start with `Synthetic ` followed by 1–60 ASCII letters/spaces. IDs must be `syn-` followed by 1–60 letters, digits, underscores or hyphens. Never include real hotel, person, account, card or secret data.

`lib/imports/csv.ts` translates decimal strings into exact integer cents and the canonical shape: source, source_id, posted_on, merchant, amount_cents, currency, category. A future provider adapter can target this shape, but must introduce its own trusted source namespace and validation; Plaid is not enabled.

Identity is `(company_id, source, source_id)`, never merchant/date/amount. Preserve source IDs across overlapping exports. Distinct purchases must have distinct IDs, even when all other fields match. Re-uploading unchanged IDs inserts zero rows. A changed payload under an existing ID rejects the entire batch, including new rows earlier in that batch. Do not invent new IDs to evade a conflict. Reversals/corrections need a future explicit workflow. Duplicate IDs within a CSV are rejected before submission. Unique constraints serialize competing inserts; the RPC is one transaction.

## Storage and reuse

Additive migration: `20261216051007_dashboard_csv_import.sql`. New `spend.import_policies` and `spend.import_transactions` are a staging/history boundary, separate from posted card/payment ledgers. RLS and invoker SQL enforce active membership, app access, admin/CFO role and MFA even for direct API calls. The insert trigger computes evaluation fields rather than trusting caller-provided flags. Authenticated clients cannot update/delete rows. Existing membership, MFA, audit and append-only functions are reused. Existing invoice approvals and receipt reconciliation remain intact; importing does not manufacture cards, ledger entries, receipt matches or invoice approvals.

PR #3 (`backend-phase-2`) and #5 (`refactor-actions-approvals`) are already ancestors of `my-redesign` at `4bba6c0`; no cherry-picks or changes to those PRs are needed. #6 is merged into `my-redesign`; #2 is merged into `update-2`, not `main`. #4 is UI scope.

## Local validation only

Do not use hosted Supabase for this slice's validation. Create a separate disposable local Supabase project with a unique project ID/ports, disable seed, and apply all migrations in filename order. Do not reset an existing developer database. No hosted credentials are needed. Run `supabase/tests/csv-import.sql` with `psql -v ON_ERROR_STOP=1` against that disposable database. It creates only synthetic fixtures inside a rolled-back transaction and checks idempotency, distinct purchases, atomic conflict rollback, approval prerequisite, threshold boundary, unknown categorization, authoritative trigger fields, RLS tenant isolation, roles, MFA, app access and anonymous denial.

Run the parser tests with `npx vitest run __tests__/csv-import.test.ts`. Existing PGlite schema suites are intentionally excluded from this task because migration validation was authorized only on disposable local Supabase. For an interactive local check, configure `NEXT_PUBLIC_DATA_SOURCE=supabase`, the local API URL and local publishable key, provision synthetic memberships through existing auth setup, sign in with MFA, approve the policy, upload the sample twice and confirm four rows with two review flags remain after reload.

## Remaining scope

History shows the latest 100 rows, ordered by date and ID. No pagination, review resolution/editing, policy editing/revocation, multi-currency/refunds, reconciliation execution, raw-file retention, provider integration, model calls, Stripe, payment authorization blocking or deployment. Categories are validated source labels, not inferred accounting mappings. Approval is a single authorized admin/CFO acknowledgment, not a multi-party policy change process. Production onboarding, authenticated browser E2E, and broader reconciliation belong in follow-up work.

## Verification on this branch

- All existing migrations plus the new migration applied successfully to disposable local Supabase Postgres 17; 20 SQL assertions passed. The local database and volumes were deleted afterward.
- Local `supabase db advisors --type security --level warn`: no issues found.
- Parser and server-action tests: 16 passed. Updated route/public-asset link check: 1 passed.
- `next build --webpack`: passed, including build TypeScript validation.
- Changed-file ESLint and `git diff --check`: passed.
- Broader non-PGlite test run: 545 passed, 12 failed initially. The introduced public CSV link-check failure was fixed and rerun successfully. The remaining 11 failures across 8 suites reproduced on a separate untouched `my-redesign` worktree at `4bba6c0` (copy, figure, frosted, nav, overview, photos, properties-page, recurring-page).
- Full ESLint: 7 errors / 4 warnings in unchanged files, also present on untouched `my-redesign`. Standalone `tsc --noEmit` reports existing test typing errors; output matched the untouched day-one checkout exactly. Build's TypeScript check passes.
- Not run: existing PGlite migration suites, authenticated browser E2E, hosted checks or deployment. No hosted database was connected to, queried, seeded or modified.
