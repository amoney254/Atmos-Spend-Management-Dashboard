# Day-one launch scope

Base: `my-redesign` at `6367dc7` (Dashboard redesign). This is the redesign posted after the Dec 5 Jam, as identified in the request. Its parent is `0bd6a6c`, the head of PR #5 (approval/action fixes), on top of backend phase 2 (#3), foundation (#2), update-2 (#1), and main. PR #4 (`ui-polish-experiment`) is a separate design experiment and is not included. This PR is stacked directly on my-redesign; merging it alone into main would pull the entire unfinished stack. No merge/deployment is performed.

## Page and entry-point audit

Audit performed before edits using every `app/**/page.tsx`, the associated view components, navigation configuration, command search, home shortcuts, notification/live-alert links, assistant links, nested property tabs, embedded receipt-agent controls and payment method selectors. No supplier marketplace or separate onboarding route exists in this tree.

| Routes / entry points | Day-one decision and reason |
| --- | --- |
| `/`, `/overview` | Keep landing redirect and redesigned balance/attention tiles, receipt/expense/bill/transaction shortcuts and recent activity. Defer cash forecast, property portfolio table, deep spend insights and monthly recap on home. |
| `/card/transactions` | Keep table, filters, receipt/memo/coding controls and transaction detail drawer. Move existing basic card + invoice MTD comparison here, explicitly labeled by sources. |
| `/card/cards`, `/card/cards/[cardId]` | Keep physical/virtual card controls, limits, requests and card activity logs. |
| `/card/statements`, `/card/policies` | Keep statements, repayment entry and essential policy context. |
| `/card/analytics`, `/card/rewards` | Defer standalone advanced analytics and rewards/tier upsells. Server layout gates block direct URLs. |
| `/expenses`, `/expenses/[expenseId]`, `/expenses/receipts` | Keep expense review, existing submission paths, receipt capture/matching, coding context, policy evaluation and approvals. Receipt uploads start from an existing expense detail; the inbox matches uploaded receipts. No standalone create/submit-expense form exists in this base, and none is invented here. |
| `/expenses/recurring`, `/expenses/reimbursements`, `/expenses/policies` | Keep existing expense workflow continuity. Recurring and policy edits remain local/demo where not wired. |
| `/billpay/drafts`, `/billpay/approvals`, `/billpay/bills/[billId]` | Keep vendor invoice drafting, coding, approval routing, detail and audit trail. Hide new FlexPay choices; historical financing labels remain truthful. |
| `/billpay/payments-out` | Keep transaction/payment ledger and useful filters, including existing historical financing entries. Historical financing rows link to their invoice rather than the deferred credit screen. |
| `/billpay/vendors`, `/billpay/vendors/[vendorId]`, `/billpay/vendors/approvals` | Keep vendor records and approvals required by bill pay; this is not a supplier marketplace. |
| `/billpay/recurring`, `/billpay/workflows`, `/billpay/roles`, `/billpay/settings` | Keep existing invoice lifecycle, approval/routing configuration and role safeguards. Do not widen access or rewrite authorization. |
| `/billpay/connections` | Keep existing redirect to Settings connections; disclose that integrations are simulated. |
| `/payments`, `/payments/new`, `/payments/autopay` | Keep card repayment summary, ACH demo form and card autopay setting; clearly distinguish from BillPay. Ignore legacy `?flexpay=` launch entry, hide financing choices. |
| `/payments/history`, `/payments/bank-accounts` | Keep payment history, funding/routing account context. Historical financing is not deleted or rewritten. No live money movement or bank connection added. |
| `/accounting`, `/accounting/accounts`, `/accounting/usali`, `/accounting/log` | Keep as a supporting section: coding references, validation/sync status and sync logs are used by invoice workflows. All remain demo-only; not an advanced reporting product. |
| `/properties`, `/properties/[code]` (including all nested query tabs) | Defer standalone portfolio/property screens. Core views already expose property filters, allocations and context. Keep Settings read-only property reference and shared property model. |
| `/agents` and embedded agent controls in home/expense/card views | Defer standalone and embedded automation surfaces, preserve source/history. Manual receipt capture remains available. |
| Ask Atmos chat | Keep existing access and data sources; disclose local rule-based demo, no AI service. Filter future links and route spend answers to retained transaction/vendor views. No new permission or data fetch. |
| `/settings` (company, members, properties, departments, connections, notifications, appearance, security), `/team` | Keep account/company/access configuration and existing controls. Appearance exposes only light/dark/system; saved wallpaper/glass choices cannot reactivate them. |
| `/login`, `/login/mfa`, `/auth/callback` | Keep sign-in, invite callback, company membership, MFA and session behavior unchanged. No new signup/onboarding bypass. |
| Desktop/mobile nav, account menu, command search | Use shared launch route policy. No credit/property/agents/advanced analytics/rewards entry. Entity search drops deferred results. |
| Notifications and live alerts | Preserve notification history; deferred destinations go to home, card-limit alert goes to Cards. |

## Actual behavior vs demo / wiring gaps

- Default seed mode uses sample data and in-memory actions. A persistent app notice discloses demo/preview status, simulated payments/banking/autopay and local-rule chat.
- In configured Supabase mode, existing auth/session/MFA, company/member access, RLS, invoice decisions, card requests/controls and expense decisions/receipt storage remain wired as documented in `BACKEND.md`. No authorization code, server actions, SQL, migrations, schema or repository enforcement is removed.
- Payments/ledger/banking, recurring workflows, vendor administration, integration connections, notifications, settings/policy edits and portions of coding/draft submission remain local-only. Chat is deterministic client-side rules, not an LLM. Issuing a card remains a request pending an issuer integration. No external payment/AI calls added.
- Existing seeded-client hydration, static property/company references and mixed real/demo stores are inherited limitations, not production readiness claims. Scoped backend authorization needs a separate real integration acceptance pass before launch.
- Historical FlexPay amounts remain in invoices, ledger and payment history so totals/audit records are not erased. New financing choices and standalone credit access are deferred. The shared financing engine and source code remain intact for future work.
- Borderline choices: retain Accounting solely for coding/log context, recurring expense/invoice workflows for continuity, approval/roles settings for safeguards, read-only property reference for allocations, and system theme alongside light/dark. Hide standalone property administration and rewards.

## Validation

All checks use seed/local data; no hosted database credentials, migrations, production data, real payments, external AI or deployment are used.

- `npm run build`: passes, including Next application type checking and prerender.
- Full `npm test`: 667 passed / 8 failed. Pristine `my-redesign`: 658 passed / 21 failed. All eight remaining failures also occur on the base: copy (1), Figure (2), frosted contrast (1), photo invariants (2), property search total label (1), recurring-expense header (1).
- Final focused reruns pass: 73 navigation/financing/launch tests, then 14 launch/home checks after the receipt shortcut clarification. Future financing implementation tests explicitly enable the future feature; separate default-off tests exercise launch behavior.
- Standalone `npx tsc --noEmit`: 747 inherited test diagnostics (base: 753), no new diagnostics. These concern missing Vitest globals / JSON narrowing, rather than application code. Next's application type check passes.
- `npm run lint`: two inherited errors (Obsidian motion effect, live-alert render ref), two inherited unused-variable warnings. Base had three errors / two warnings.
- Local Chrome against a production seed build: all retained non-parameterized pages render; eight direct/nested deferred URLs show the not-found screen (Next streaming can return HTTP 200; verified screen content, not status alone). No retained rendered anchors lead to deferred paths.
- Local interactions: receipt upload to existing expense and approval, card freeze/unfreeze, simulated $25 ACH card repayment (legacy `?flexpay=` cannot select financing), invoice coding/approval/audit presence, transaction search + period comparison, local-rule chat answer, dark mode and old decoration reset. Desktop and mobile screenshots inspected; no browser runtime errors. Supabase live sign-in is not browser-tested; auth/RLS tests run in the existing local test suite.
- Diff review confirms no changes to actions, auth, repositories, SQL, schema or existing records. Original main checkout edits and PR #4 checkout remain unchanged. Temporary smoke server is shut down after checks.
