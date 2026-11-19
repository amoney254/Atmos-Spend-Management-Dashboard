# Atmos Payments Dashboard

Bills, payments, card and credit for Hotelify Group, a US hotel management company with 12 properties. Atmos connects to each hotel's PMS (Opera Cloud or Mews), POS (Micros), payroll (ADP) and GL (Sage Intacct), so every bill, payment and number is shown next to the operating facts behind it: occupancy, occupied room nights, groups on the books, covers and headcount.

This is a sibling of the Atmos Operations Dashboard: same stack, fonts, color tokens, primitives, sidebar, top bar, tables, pills, KPI tiles and page headers. It is light mode only.

Built with Next.js App Router, React, TypeScript and Tailwind CSS 4 (theme in `app/globals.css` via `@theme inline`, no Tailwind config file). Charts via Recharts, icons via Lucide. UI primitives (Button, Card, DataTable, Drawer, Modal, Pill, Tooltip, DatePicker, RadioCard, Checkbox and others) are hand-built in `components/primitives`, with no component library.

## Getting started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). `/` redirects to Card > Transactions.

```bash
npm run lint    # eslint
npm run test    # vitest run
npm run build   # next build
```

## Data and environment variables

**There is no backend.** Every number comes from deterministic seed data generated with the `mulberry32` PRNG (`lib/seed/**`), anchored to `SEED_NOW` in `lib/seed/now.ts`: Monday, Oct 19, 2026, 9:00 AM Eastern. Server and client renders match. There are no `fetch()` calls, no auth and no environment variables.

- `lib/types.ts`: domain types.
- `lib/seed/**`: seed generators (properties, users, vendors, bills, card, expenses, connections and more). Pages never import these directly.
- `lib/data/**`: read-only selectors (cost per occupied room, PMS context per bill, weekly cash out, ledger, journal lines).
- `lib/logic/**`: business rules, fully unit tested: business days and the 3:00 PM ET ACH cutoff, FlexPay pricing, allocation, approval chains, journal entries.
- `lib/stores/**`: client stores (`useSyncExternalStore`) for every mutation: approve, send back, change pay method, schedule, cancel, freeze card, approve vendor and so on. State resets on reload.

All money is USD.

## Where to change things

- **FlexPay rates, credit limits and sub-limits:** `lib/config/credit.ts` (`CARD_LIMIT`, `FLEXPAY_LIMIT`, `FLEXPAY_RATES`, and the per-property `CARD_SUB_LIMITS` and `FLEXPAY_SUB_LIMITS` by brand, Group at $100,000 for card). This is the only place they are defined. All fee and repayment-date math goes through `computeFlexPay` in `lib/logic/flexpay.ts`.
- **Cash back rules:** `lib/config/rewards.ts`. The MCC list and merchant allowlist that earn 2%; everything else earns 1%. The rules only compute amounts; the app shows cash back totals, never rates.
- **Banking:** `lib/config/banking.ts` (bank name, 4% reserve funding on the 5th, payroll funding lead days, ACH description prefix). The 3 accounts, 37 virtual accounts and their 90 days of activity are seeded in `lib/seed/banking.ts`. Which virtual account pays a bill, and whether it can, is `lib/logic/routing.ts` (`resolvePayingAccount`, `canPayFrom`).
- **Virtual cards:** seeded in `lib/seed/card.ts` (`VIRTUAL_CARDS`); charges are coded from the card's GL and property or allocation.
- **Bank holidays and ACH timing:** `lib/logic/business-days.ts`.
- **Sage Intacct data (accounts, locations, vendors, periods):** `lib/seed/sage.ts`. Atmos validates every bill against it before approval (`lib/logic/accounting-validation.ts`).
- **Approval workflow seed rules:** `lib/seed/workflow-rules.ts`. The Plain English view reads and writes them through `lib/policy/workflow-text.ts`.
- **Card and expense policies:** the seeded text and versions are in `lib/seed/policies.ts`. Sentences are read by `lib/policy/interpreter.ts` and checked by `lib/policy/evaluate.ts`, using context from `lib/seed/policy-context.ts` (ADP, PMS groups and BEOs, Microsoft 365 calendar trips, receipts). Policy constants such as the IRS mileage rate live in `lib/config/policy.ts`; the rate is unset until the business enters it.
- **Property spend:** the definition (bills by invoice date, card by date, out-of-pocket expenses; allocations by share; capex excluded) is `lib/logic/spend.ts`, used by `lib/data/property-spend.ts` for the Properties pages and by `lib/seed/spend-history.ts` for Oct 2025 – Sep 2026 history (Aug and Sep summed from the records).
- **Recurring spend outside BillPay:** items are built in `lib/seed/recurring.ts` (every recurring virtual card, physical-card charges found by `lib/logic/recurring-detection.ts`, and stipends from `lib/seed/stipends.ts`). Detection rules (≥3 charges, intervals ±3 days of 7/30/91/365, amounts ±10% for fixed) are constants in `recurring-detection.ts`; price change (>5%), missed charge (5 days) and run rate are in `lib/logic/recurring.ts`. Stipends are paid in the first reimbursement batch of each month (`lib/seed/expenses.ts`). Invoice-based recurring vendors stay in BillPay › Recurring Bills.
- **Notifications:** the event catalog (categories, audiences, default channels, required and urgent events, thresholds) is `lib/config/notification-events.ts`; seeded preferences, company defaults, routing rules and Amanda's in-app notifications are `lib/seed/notifications.ts`; `lib/notifications-store.ts` holds saved and draft preferences; quiet hours are `lib/logic/quiet-hours.ts`. Microsoft Teams is connected (workspace Hotelify Group) with channel routing; bill approval messages in Teams and Slack can be approved from the preview, recorded as "Approved from Microsoft Teams". Settings › Notifications has My notifications and, for Admin and CFO, Company defaults (`?tab=notifications&view=company`).
- **Placeholders the business hasn't set:** `lib/config/company.ts` (`[BILL INBOX ADDRESS]`, `[REGISTERED ADDRESS]`), plus `[RECEIPTS EMAIL ADDRESS]` and `[ATMOS SMS NUMBER]` in `lib/seed/notifications.ts`.

## Product rules

- BillPay pays by ACH (standard or same-day), wire (domestic or international), check (e-Check or paper check) or FlexPay (30 or 60 days). Pay with shows those four choices; picking one shows its two options. Every rail other than FlexPay pays directly from the bill's routed virtual account (`lib/logic/rails.ts`); arrival days for rails other than standard ACH are in `lib/config/banking.ts` (`RAIL_ARRIVAL_BUSINESS_DAYS`). A bill can never be paid with the Atmos Card. Virtual cards are only for merchants that charge a card directly.
- Bills pay from the property's Operating virtual account, capex from its Reserve account, allocated bills from Operating · Group. Payroll accounts never pay bills.
- FlexPay: 1.57% for 30 days, 3.15% for 60 days. Atmos pays the vendor in full by ACH on the pay date; the hotel repays the bill plus the fee on the repayment date (rolled forward to a business day).
- Atmos shows facts and makes no suggestions. `__tests__/copy.test.ts` enforces the wording rules.
- BillPay is payables only.

## Route map

| Section | Page | Route |
| --- | --- | --- |
| Card | Transactions | `/card/transactions` |
| | Analytics | `/card/analytics` |
| | Cards (All, Physical, Virtual) | `/card/cards?tab=`, `/card/cards/[cardId]` |
| | Statements | `/card/statements` |
| | Card Policies | `/card/policies` |
| Expenses | All Expenses | `/expenses`, `/expenses/[expenseId]` |
| | Recurring | `/expenses/recurring?tab=virtual\|physical\|stipends\|price-changes\|detected&item=[id]` |
| | Reimbursements | `/expenses/reimbursements` |
| | Receipts | `/expenses/receipts` |
| | Expense Policies | `/expenses/policies` |
| BillPay | Bill Drafts | `/billpay/drafts` |
| | Bills for Approval | `/billpay/approvals`, `/billpay/bills/[billId]` |
| | Payments Out | `/billpay/payments-out` |
| | Recurring Bills | `/billpay/recurring` |
| | Vendors | `/billpay/vendors`, `/billpay/vendors/[vendorId]` |
| | Vendors for Approval | `/billpay/vendors/approvals` |
| | Approval Workflows | `/billpay/workflows` |
| | Roles and Permissions | `/billpay/roles` |
| | BillPay Settings | `/billpay/settings` |
| Payments | Upcoming | `/payments` |
| | Make a Payment | `/payments/new` |
| | Payment History | `/payments/history` |
| | Autopay | `/payments/autopay` |
| | Bank Accounts (virtual accounts) | `/payments/bank-accounts`, `?account=VA-RS-NYC-MID` opens that account |
| Accounting | Sync Status | `/accounting` |
| | Chart of Accounts | `/accounting/accounts` |
| | USALI Mapping | `/accounting/usali` |
| | Sync Log | `/accounting/log` |
| Credit | Overview | `/credit` |
| | FlexPay | `/credit/flexpay`, `/credit/flexpay/[id]` |
| | Properties | `/properties?spend=mtd\|12mo`, `/properties/[code]?tab=overview\|bills\|card\|expenses\|cash\|flexpay` |
| | Team | `/team` |
| | Settings (Company, Properties, Connections, Notifications, Security) | `/settings?tab=` · `/billpay/connections` redirects to `/settings?tab=connections` |

Tabs, filters, sort, page and the property scope (`?property=CODE`) live in the query string, so any view can be shared.

## Structure

- `app/`: routes (each page renders a view from `components/`).
- `components/layout/`: top bar, two-level sidebar, command palette (⌘K).
- `components/shared/`: page header, PageTabs, StatTile, DateRangePill, PropertyScopePill, PMS facts card, toasts.
- `components/billpay/`, `card/`, `credit/`, `payments/`, `expenses/`, `accounting/`: section views.
- `components/charts/`: `useChartColors()` (reads the CSS tokens) and shared legend and tooltip.
- `__tests__/`: vitest suites for the logic modules, navigation, bill detail and copy rules.
