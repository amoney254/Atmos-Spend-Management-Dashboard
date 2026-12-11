# ΛTMOS Payments Dashboard

Bills, payments, card and credit for Hotelify Group, a US hotel management company with 12 properties. ΛTMOS connects to each hotel's PMS (Opera Cloud or Mews), POS (Micros), payroll (ADP) and GL (Sage Intacct), so every bill, payment and number is shown next to the operating facts behind it: occupancy, occupied room nights, groups on the books, covers and headcount.

This is the same product as the ΛTMOS Payments Dashboard, rebuilt with a new visual design, top navigation, motion and an Overview page (see [Design](#design)). It is light mode only.

Built with Next.js App Router, React, TypeScript and Tailwind CSS 4 (theme in `app/globals.css` via `@theme inline`, no Tailwind config file). Charts via Recharts, icons via Lucide. UI primitives (Button, Card, DataTable, Drawer, Modal, Pill, Tooltip, DatePicker, RadioCard, Checkbox and others) are hand-built in `components/primitives`, with no component library.

## Getting started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). `/` redirects to the Overview.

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
- **Sage Intacct data (accounts, locations, vendors, periods):** `lib/seed/sage.ts`. ΛTMOS validates every bill against it before approval (`lib/logic/accounting-validation.ts`).
- **Approval workflow seed rules:** `lib/seed/workflow-rules.ts`. The Plain English view reads and writes them through `lib/policy/workflow-text.ts`.
- **Card and expense policies:** the seeded text and versions are in `lib/seed/policies.ts`. Sentences are read by `lib/policy/interpreter.ts` and checked by `lib/policy/evaluate.ts`, using context from `lib/seed/policy-context.ts` (the team directory kept in ΛTMOS, receipts and trip details on them). Policy constants such as the IRS mileage rate live in `lib/config/policy.ts`; the rate is unset until the business enters it.
- **Property spend:** the definition (bills by invoice date, card by date, out-of-pocket expenses; allocations by share; capex excluded) is `lib/logic/spend.ts`, used by `lib/data/property-spend.ts` for the Properties pages and by `lib/seed/spend-history.ts` for Oct 2025 – Sep 2026 history (Aug and Sep summed from the records).
- **Recurring spend outside BillPay:** items are built in `lib/seed/recurring.ts` (every recurring virtual card, physical-card charges found by `lib/logic/recurring-detection.ts`, and stipends from `lib/seed/stipends.ts`). Detection rules (≥3 charges, intervals ±3 days of 7/30/91/365, amounts ±10% for fixed) are constants in `recurring-detection.ts`; price change (>5%), missed charge (5 days) and run rate are in `lib/logic/recurring.ts`. Stipends are paid in the first reimbursement batch of each month (`lib/seed/expenses.ts`). Invoice-based recurring vendors stay in BillPay › Recurring Invoices.
- **Notifications:** the event catalog (categories, audiences, default channels, required and urgent events, thresholds) is `lib/config/notification-events.ts`; seeded preferences, company defaults, routing rules and Amanda's in-app notifications are `lib/seed/notifications.ts`; `lib/notifications-store.ts` holds saved and draft preferences; quiet hours are `lib/logic/quiet-hours.ts`. Microsoft Teams is connected (workspace Hotelify Group) with channel routing; bill approval messages in Teams and Slack can be approved from the preview, recorded as "Approved from Microsoft Teams". Settings › Notifications has My notifications and, for Admin and CFO, Company defaults (`?tab=notifications&view=company`).
- **Placeholders the business hasn't set:** `lib/config/company.ts` (`[BILL INBOX ADDRESS]`, `[REGISTERED ADDRESS]`), plus `[RECEIPTS EMAIL ADDRESS]` and `[ATMOS SMS NUMBER]` in `lib/seed/notifications.ts`.

## Product rules

- BillPay pays by ACH (standard or same-day), wire (domestic or international), check (e-Check or paper check) or FlexPay (30 or 60 days). Pay with shows those four choices; picking one shows its two options. Every rail other than FlexPay pays directly from the bill's routed virtual account (`lib/logic/rails.ts`); arrival days for rails other than standard ACH are in `lib/config/banking.ts` (`RAIL_ARRIVAL_BUSINESS_DAYS`). A bill can never be paid with the ΛTMOS Card. Virtual cards are only for merchants that charge a card directly.
- Bills pay from the property's Operating virtual account, capex from its Reserve account, allocated bills from Operating · Group. Payroll accounts never pay bills.
- FlexPay: 1.57% for 30 days, 3.15% for 60 days. ΛTMOS pays the vendor in full by ACH on the pay date; the hotel repays the bill plus the fee on the repayment date (rolled forward to a business day).
- ΛTMOS shows facts and makes no suggestions. `__tests__/copy.test.ts` enforces the wording rules.
- BillPay is payables only.

## Route map

| Section | Page | Route |
| --- | --- | --- |
| Overview | Overview | `/overview` (`/` redirects here) |
| Card | Transactions | `/card/transactions` |
| | Cards (People, Departments, Properties; All, Physical, Virtual) | `/card/cards?view=departments\|properties&team=&tab=`, `/card/cards/[cardId]` |
| | Statements | `/card/statements` |
| | Rewards | `/card/rewards?tier=hotel-ops\|everything-else\|requests&request=[txnId]` |
| | Analytics | `/card/analytics` |
| | Card Policies | `/card/policies` |
| Expenses | All Expenses | `/expenses`, `/expenses/[expenseId]` |
| | Recurring | `/expenses/recurring?tab=virtual\|physical\|stipends\|price-changes\|detected&item=[id]` |
| | Reimbursements | `/expenses/reimbursements` |
| | Receipts | `/expenses/receipts` |
| | Expense Policies | `/expenses/policies` |
| BillPay | Invoice Drafts | `/billpay/drafts` |
| | Invoices for Approval | `/billpay/approvals`, `/billpay/bills/[billId]` |
| | Payments Out | `/billpay/payments-out` |
| | Recurring Invoices | `/billpay/recurring` |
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
| Properties | Properties | `/properties?spend=mtd\|12mo`, `/properties/[code]?tab=overview\|bills\|card\|expenses\|cash\|flexpay` |
| Account menu | Team | `/team` |
| | Agents | `/agents` |
| | Settings (Company, Properties, Departments, Connections, Notifications, Appearance, Security) | `/settings?tab=` · `/billpay/connections` redirects to `/settings?tab=connections` |

Tabs, filters, sort, page and the property scope (`?property=CODE`) live in the query string, so any view can be shared. Card spend filters on Transactions, Analytics and Rewards are `?dept=fnb,rooms&category=&team=&holder=`.

## Structure

- `app/`: routes (each page renders a view from `components/`).
- `components/layout/`: the app window, top bar with the pill nav, the level-2 sub-page control (`sub-nav.tsx`), the Menu sheet below 1024px, the daypart backdrop, route motion and the command palette (⌘K). `nav-config.ts` holds the IA, `HOME_HREF` and `matchNav`.
- `components/shared/`: page header, PageTabs, StatTile, DateRangePill, PropertyScopePill, toasts.
- `components/overview/`, `billpay/`, `card/`, `credit/`, `payments/`, `expenses/`, `accounting/`, `agents/`: section views. `card/card-face.tsx` is the ΛTMOS card.
- `components/charts/`: the chart grammar (`grammar.tsx`), `useChartColors()` and the Recharts legend and tooltip.
- `lib/data/overview.ts`: the Overview's selectors, including `weeklyPaidOut` (past weeks of cash out).
- `lib/photos.ts`, `lib/card-art.ts`, `lib/figure.ts`, `lib/daypart.ts`: photo plan, card colors, figure parsing and the viewer's daypart.
- `scripts/build-photos.py` (prepares the photos), `scripts/visual-qa.mjs` (every route), `scripts/update2-qa.mjs` (Update 2 screenshots and video) and `scripts/contrast-check.mjs` (text contrast on every wallpaper), all writing into `design/screenshots/`.
- `__tests__/`: vitest suites for the logic modules, navigation, bill detail and copy rules.

## Design

Calm, warm and quiet: lots of air, few colors, photos used sparingly. The full brief and its update are in `design/BRIEF.md`; photo preparation and credits in `design/README.md`; visual QA in `design/screenshots/`.

### Shell and navigation

The app sits in a fixed window over a wallpaper: 16px from the edges (12px from 640 to 1023px, edge to edge on phones), no maximum width, scrolling inside with a sticky top bar and content centered at 1440px. The wallpaper is chosen in Settings › Appearance; Dynamic follows the viewer's own clock (morning reeds-amber, day dune-grass, dusk horizon, night ember). An inline script in `<head>` (`lib/appearance.ts`) sets `data-daypart`, `data-wallpaper`, `data-window` and a `js` class before first paint, so nothing flickers; data dates still come from `SEED_NOW`. Level 1 is the pill nav (Overview, Card, Expenses, BillPay, Payments, Accounting, Credit, Properties) with an orange dot when a section has items needing action; level 2 is a segmented control of the section's pages (at most six, the rest under More; BillPay's More holds Approval Workflows, Roles and Permissions and BillPay Settings); level 3 is in-page tabs as a compact segmented control. Team, Agents and Settings live in the account menu. Below 1024px one Menu capsule opens a sheet of every section and page.

### Type

System fonts only (`-apple-system`, SF Pro, Segoe UI Variable, Roboto, Helvetica Neue), tabular numerals for every figure, nothing above weight 600, no uppercase. Page title 44/500, card title 17/600, body 14, meta 13, small 12. Every hero, tile and stat number is a `<Figure>` (`components/primitives/figure.tsx`): the currency symbol and cents are drawn at half size and raised to the digits' cap height, a compact suffix is a lowercase "k"/"M" at 0.6em, a unit word at 0.4em. Hero 56–96px Light (photo tiles only), tile 40px, stat 32px; long values step down a size.

### Tokens and color meaning

Tokens are in `app/globals.css`: canvas `#F2F1EE`, white cards (radius 22, soft two-layer shadow, 24px padding), hairlines `#ECEAE6`, ink `#1C1C1E`, text secondary `#5F5F64` and tertiary `#636368` (both at least 4.5:1 on the canvas), orange accent `#E67856` (tint `#FBE8DF`, ink `#A1461F`), lavender `#C6C1E7`, green `#237640`, red `#D70015`, track `#ECEBE8`, plus motion (`--ease-out`, `--dur-fast/base/slow`).

- Ink = actual, posted, paid. Orange = this period, or needs attention (needs-action badges are orange, never red). Lavender = scheduled, future, projected. Green = matched or synced. Grey = empty. Red = failed, declined, errors and negative values only. Deltas state facts: better is grey, worse is orange.
- Series: ink, orange, lavender, then muted sage, sand, slate, rose and stone. No gradients in charts.
- Progress uses the ΛTMOS gradient (`gradientAt` in `lib/chart-colors.ts`), sized to the whole track so the end of a fill shows the color for its level: use of a limit runs green → amber → red (`UsageBar`, percent label secondary under 70%, warning 70–90%, negative above, solid red over the limit); completion runs the other way (`CompletionBar`, approval dashes); deadlines and aging use urgency (green not due, yellow due this week, orange 1–30 days past, red 31+ days past) for the aging and FlexPay-due dot grids, vendor payment timing and the statement due date. Trend sparklines keep their gradient.
- Card spend by USALI department uses Apple system hues (`--dept-*`), only for the card face, its legend, transaction department dots and Card › Analytics.

### The ΛTMOS card

Colored by spend, like Apple Card (`components/card/card-face.tsx`, `lib/card-art.ts`). A warm white face with a pearl sheen; under it, an 8×5 color field in which each department with spend this cycle owns cells in proportion to its share (largest remainder, every department at least one cell), so each color's area on the face matches its share of spend within 2.5%. Each department's cells cluster around a seed (the largest share near the middle, the rest spread by the golden angle, seeded from the card id) and a heavy blur turns them into soft patches. White with no spend, desaturated when frozen, plain white when closed. The face tilts toward the pointer while the blooms drift the other way, and crossfades when the mix changes. Shown on card detail with a department legend, as 40×25 faces in card lists, and as the company card for the open statement.

### Chart grammar

`components/charts/grammar.tsx` and `components/charts/bars.tsx`: columns (past ink, current orange, future lavender; white on photo tiles), dot grids (one dot is a stated amount), dot-column histograms (actual ink, projected lavender), lollipops with a dashed terms line, segment bars with labeled rows, ranked bar lists and dot legends. Every chart carries visible labels or labeled rows and a screen-reader summary. Recharts remains only for the cumulative line and property detail charts.

Bar rules (Update 4), for every stacked or segmented bar:
- **One shape per bar.** `StackedBar` draws a clipPath of one rounded rect with the segments as plain rects inside, meeting on a flat line with no gap. Only the bar's outer ends are rounded.
- **Radius** `r = min(0.375rem, thickness / 2, length / 2)` (`barRadius` in `lib/logic/bar-geometry.ts`), so short bars never turn into pills or circles.
- **Small values.** Non-zero segments are at least 2px; zero segments and zero bars draw nothing (`stackSpans`).
- **No tracks** on time-series or ranking charts. Tracks remain only on progress bars with a real maximum (UsageBar).
- **Partial periods** are the real bar at 55% opacity with a grey pill ("Today", "This week", "Month to date"); there are no dashed outlines.
- **Scale.** `ColumnChart` can show three hairline gridlines at nice values (`gridlines`, steps of 1, 2, 2.5, 3, 4 or 5 × 10ⁿ) with compact labels at the left and a solid baseline.
- **Interaction and motion.** Columns have full-height hit areas: hover keeps one column at full opacity and dims the rest to 40%, and the tooltip sits beside the column. ←/→ move between columns when the chart is focused. Bars grow by animating the clip, so joins stay flat while growing; there is no growth under reduced motion.

### Motion

Short, eased, never bouncy. Route content fades up 8px; cards stagger 40ms on client navigations; content that replaces a skeleton crossfades in 200ms. Figures count up from 0 the first time they are 30% visible and tween on change (final value for screen readers, without JS and under tests). Capsules rise, dots and stems enter once per mount, progress bars and approval dashes grow on first view, and data changes tween. Clickable cards lift 2px, photo tiles zoom slowly, table rows tint with a trailing action, buttons press to .97, and the nav pill and segmented thumbs slide. `prefers-reduced-motion` keeps only short fades and shows final values.

### Photos

Ten pre-blurred images, each with one job and used at most once (`design/photos.json` → `lib/photos.ts`, enforced by `__tests__/photos.test.ts`): four backdrops that are only ever wallpapers (reeds-amber, dune-grass, horizon, ember); five number tiles, one per page (sunset-clouds on the Overview card balance, reeds-dusk on Payments › Going out this week, flare on Card › Transactions current balance, sorbet on the Agents hero with ink text, meadow on Card › Rewards, a generated blur from `scripts/generate-meadow.py` until a meadow photograph replaces it); and one atmosphere photo (olive-light, for empty states, the all-clear and not-found). Two more tiles are wired and wait for their originals in `design/photo-sources/`: fur-umber (Expenses › This month) and avocado-glow (Credit › Available credit); until then those tiles are plain white cards.

Photo credits (Unsplash License): reeds-amber, reeds-dusk and sunset-clouds by Allec Gomes; dune-grass by Annie Spratt; ember by Mohammad Mortoza; horizon by Philipp Hubert; olive-light by Sara Cottle; flare by Universtock; sorbet by Plasmanica Generator. Links are in `design/README.md`.

### Appearance

Settings › Appearance picks the wallpaper (Dynamic; Morning, Day, Dusk and Night stills; Stone, Sand, Sage, Mist, Lilac and Graphite; Dawn and Tide gradients) and the window: Solid, or Frosted, where the canvas is see-through and informational containers (nav, search, chart and insight cards, feeds, accordions, list cards, empty states) are translucent white with a hairline and highlight, while tables, forms, inputs, menus, modals, card faces and photo tiles stay solid and only the top bar blurs. Photo and dark wallpapers get a stronger frosted canvas so text keeps at least 4.5:1; `scripts/contrast-check.mjs` checks every wallpaper in both modes.

### Scaling (Update 3)

One scale for the whole interface: the root font size is `clamp(13.6px, min(100vw / 90, 100vh / 56.25), 20px)` (`app/globals.css`, mirrored in `lib/logic/scale.ts`), i.e. the 1440×900 design at 16px, from 85% to 125% of it, whichever of width and height is tighter; phones stay at 16px. Every size is in rem so it follows the root: 1px hairlines, 1–2px rings, media queries and measured slider offsets stay in px. Text under 13px has an 11px floor (`text-[max(11px,…)]`). Chart components take design-size numbers and render rem (`rem()` in `lib/utils.ts`); Recharts axes and margins multiply by `useRootScale()`. No `transform: scale()` or `zoom`.

Figures size from their container: tiles and cards are CSS containers and `<Figure>` uses `cqh`/`cqw` inside a clamp (hero `clamp(3rem, min(22cqh, 14cqw), 6rem)`), with the character-count step-down kept as a backstop.

### The first screen

On every desktop size the page header and first row sit inside the window frame with about 1.5rem of the next row showing. The Overview's first row is `clamp(20rem, 100dvh − frame inset − top bar − main padding − page header − gaps − 1.5rem, 34rem)`, built from shared variables (`--frame-inset`, `--topbar-h`, `--main-pt`, `--page-header-h`, `--header-gap`, `--row-gap`, `--peek`). The page header is a grid with fixed line heights; under 46rem of window height the title steps down and the date and subtitle join the pickers' row. Lists inside fixed-height cards show only the rows that fit (`lib/logic/fitted-rows.ts`, measured with a ResizeObserver) and then View all. `scripts/update3-qa.mjs` checks seven desktop sizes in Solid and Frosted.

### The spend container

The Overview's spend card has two pages of one height under one Day / Week / Month control (`components/overview/spend-container.tsx`). Ink means invoices and orange means card on both pages.

- **All spend** shows stacked columns per period on a quiet scale. Season bands appear in Month view. X labels are every 3rd day, the week start, or the month (with the year on January). The legend switches to the hovered period. The view opens on Week and is remembered for the session.
- **Top vendors** is a ranked list from `rankVendors` and `vendorRows` in `lib/data/all-spend.ts`: card and invoices together by normalized vendor name, five rows a page. Each row shows the rank, avatar, name over an invoices + card bar, compact amount and share.
  - Every bar is scaled to the #1 vendor's total, so paging never rescales.
  - The pager reads "1–5 of N".
  - "See all vendors" opens a drawer whose search keeps the true ranks.

Dots, an arrow, ←/→ and a horizontal swipe switch pages, and the page is remembered for the session.

### Agents

Receipt follow-ups are the only agent: USALI coding and invoice capture follow fixed rules and appear as plain facts on transactions and invoices. The receipt agent (`lib/logic/receipt-agent.ts`) is autonomous by default, with a fixed schedule as the option. It:
- picks the send time from each person's reply history (`lib/seed/reply-history.ts`) and uses the channel they answer fastest;
- batches open receipts into one message and asks for exactly what's missing;
- reads replies, speeds up near statement close, and escalates only near close (telling the cardholder first);
- stops when the item arrives or policy doesn't need it.

It decides inside each hotel's bounds (`lib/logic/receipt-bounds.ts`): a group default plus a per-property table on the Agents page.
- Leniency:
  - Relaxed waits past the usual reply window, sends at most 2 a week, and escalates only in the last 2 days.
  - Balanced is the default.
  - Strict asks the same day, reminds daily, and escalates in the last 5 days.
- Urgency: speed up N days before close (default 5) and chase sooner above $X (default $1,000).
- Escalation contact: the hotel's GM, or Finance.

Every step has a factual why line that cites the bounds ("Strict at Midtown · statement closes in 3 days"); open items show the next step. The fixed schedule ignores leniency.

### Card statements and payments

Statement timing lives in `lib/logic/statement-dates.ts`. A statement covers the calendar month and closes on its last day. It is due 21 days later, and autopay pays 3 days before. Payments before 11:00 AM ET process the same business day; a payment on the due date after the cutoff processes the next business day and still counts as on time.

Make a Payment pays the statement balance, the current balance or a custom amount, by ACH (each property's Operating account) or FlexPay. With FlexPay, ΛTMOS pays on the due date and each property repays its share plus 1.57% (30 days) or 3.15% (60 days); those repayments show in Credit › FlexPay, Payments Out and the forecasts.

### Cash out

`lib/data/cash.ts` builds every payment still to leave the accounts once: ACH invoices, FlexPay repayments and the card statement. The Overview "Cash out, by week", Payments Out (tiles, weekly chart and "By property, next 4 weeks") and Upcoming all read it, so they tie. The by-property table shows each Operating account's balance against its next 4 weeks of cash out (Covered = Operating ÷ cash out) and expands to the weeks and the next 5 payments.

### The numbers

`design/NUMBERS.md` sizes Hotelify from its own revenue (≈ $295M a year), lists the assumptions and targets, and has a before/after table. `lib/seed/budget-plan.ts` drives card and invoice spend from each property's budget per occupied room. `__tests__/numbers.test.ts` checks that every figure ties within a cent.

## Update 2

- **Card spend filters** (Transactions, Analytics, Rewards): USALI chips with department dots, multi-select, plus Category, Department and Cardholder, in the URL, as removable chips, combined with the property scope (`lib/data/card-filters.ts`, `components/card/spend-filters.tsx`).
- **All spend on the Overview**: one selector for card (posted, by date) and invoices (by invoice date) in `lib/data/all-spend.ts`; the All spend this month tile, six insight cards, and Spend over time by day, week or month with peak, shoulder and low season bands from occupancy terciles (Sage Intacct closed months).
- **Order of operations**: pages lead with what needs action, then the working table, then summaries and reference; secondary detail folds into `components/primitives/accordion.tsx`, remembered per page.
- **Pay buttons**: `components/primitives/pay-button.tsx`, the paper plane.
- **Teams**: Card › Cards by People, Departments or Properties, and Settings › Departments (`lib/data/teams.ts`, `lib/stores/teams-store.ts`).
- **Rewards**: Card › Rewards with Hotel operations and Everything else tiers and tier reviews (`lib/data/rewards.ts`, `lib/seed/tier-requests.ts`).
- **Agents**: receipt follow-ups with a channel timeline (`lib/data/agents.ts`, `/agents`). Update 5 removed the USALI coding and invoice capture cards; those follow fixed rules.
- **Connections**: ΛTMOS connects to Sage Intacct, the bank, email, SMS, Slack and Microsoft Teams only; occupancy and cost per occupied room come from Sage Intacct statistical accounts for closed months.
- **Realism**: a well-run portfolio with a few ordinary exceptions; `__tests__/realism.test.ts` keeps failures, overdue FlexPay and degraded connections out of the seed.
- **Wording**: the UI says invoice, not bill; BillPay keeps its name.
- Screenshots and video: `design/screenshots/update-2/`.

## Update 3

See the Design notes above (Scaling, The first screen, The spend container, Agents). Screenshots at every size, the 1288×648 vs 1920×1080 side-by-side and a video are in `design/screenshots/update-3/`.

## Update 4

The spend charts are rebuilt on one bar grammar (see Chart grammar and The spend container above). Screenshots at 1288×648 and 1920×1080 in Solid and Frosted, and before/after images of both container pages, are in `design/screenshots/update-4/`. Run `node scripts/update4-qa.mjs http://localhost:3200` against a production build to repeat the checks.

## Update 5

- **Payments Out:** a "By property, next 4 weeks" table with coverage and expandable weeks; its totals tie to the tiles.
- **Make a Payment:** pays the statement by ACH or FlexPay, on statement dates that follow Nitra's rules.
- **Agents:** receipt follow-ups only, inside each hotel's leniency and urgency.
- **Demo data:** sized and audited; see `design/NUMBERS.md`.
- **Frosted:** more see-through, with text still at 4.5:1 on every wallpaper (`node scripts/contrast-check.mjs`).

Screenshots and checks are in `design/screenshots/update-5/`. To repeat them against a production build, run:

```bash
node scripts/update5-qa.mjs http://localhost:3200
```


<!-- Preview deploy of PR #6 (day-one-launch-scope) for Vercel. -->
