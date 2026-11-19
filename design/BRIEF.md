# Atmos Dashboard — Settle-style rebuild

> Notes on how this brief met reality:
> - The photos arrived as 9 full-size Unsplash originals, with no photos.json, no Settle screenshots and no design/README.md. They were mapped to the jobs below with the owner's approval and prepared in-repo by `scripts/build-photos.py` (see `design/README.md`). One photo is held instead of four.
> - The design follows the exact values in this brief; there are no reference screenshots in `design/reference/`.

You're in a new, empty repo. Build the Atmos payments dashboard here: the same product as amoney254/atmos-payments-dashboard, rebuilt with a new visual design, top navigation, motion and a new Overview page. When it's done, it goes to `main` of THIS repo.

## 0. Setup
1. Clone the current dashboard next to this repo as read-only context:
   git clone --depth 1 https://github.com/amoney254/atmos-payments-dashboard ../atmos-payments-dashboard-ref
   Never commit to or push that clone.
2. Read its README.md (routes, data, product rules) and AGENTS.md, then skim app/, components/, lib/, hooks/ and __tests__/.
3. This repo already contains public/photos/ (8 pre-blurred photos) and design/ (Settle reference screenshots, photos.json, photos-contact-sheet.jpg, README.md). Open every image in design/reference/ and the contact sheet, and read design/photos.json, before designing anything. The screenshots are small, so use the exact values in this brief.
4. Copy the reference repo's source into this repo as the starting point (everything except .git, node_modules, .next). Keep this repo's public/photos/ and design/. Run npm install and confirm lint, test and build pass. Save this brief as design/BRIEF.md. Commit: "Import Atmos Payments Dashboard @ <short sha>".
5. Next.js here is 16.x and has breaking changes. As AGENTS.md says, read the relevant guide in node_modules/next/dist/docs/ before touching layouts, scripts in <head>, routing, redirects or next/image.

## What must not change
- Every route, feature, seed number, store, business rule and test assertion about behavior. This is a visual, navigation and motion rebuild, not a product change. Don't invent numbers. Everything on screen comes from the existing seed, selectors and derived stores (e.g. useCardBalance, useFlexPaySummary, useRepayments, weeklyCashOut, scheduledFlows, spendBySource, projectMonth, useNavBadges, useBellNotifications).
- Product rules from the README: Atmos shows facts and makes no suggestions. __tests__/copy.test.ts bans words such as "suggest", "recommend" and "you should", and that applies to new copy too. Never say "loan" in UI text. Cash back appears as totals, never rates. BillPay pays by ACH or FlexPay only. Light mode only. USD. Data dates come from SEED_NOW (Mon Oct 19, 2026).
- Keep the Hotelify wordmark top-left (this is Hotelify Group's view of Atmos), plus the existing users, labels and section names.

## Design direction
Settle (design/reference/) is the reference for look and feel only. Don't copy its name, logo, copy or features: Settle is an AR collections agent, while Atmos is card, spend, AP and accounting. Aim for calm, warm, Apple-quality restraint: lots of air, few colors, photos used sparingly and on purpose.

## Typography
Settle draws big numbers in a dot-matrix (LED) font. Don't use that anywhere. The look we want is Apple Wallet / Stocks: light, large, precise numbers, never heavy.
- Family (system fonts only, no web fonts, no monospace numerals): -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI Variable Display", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif. Use tabular-nums for every figure.
- Nothing above weight 600 anywhere.
- Scale:
  - page title 44px / 500 / -0.03em / line-height 1.05
  - card title 17px / 600 / -0.01em
  - body 14 / 400; meta 13 / 400; small 12 / 400; photo-tile label 13 / 500
  - table primary text 14 / 500; table amounts 14 / 400
- Numbers come in three sizes:
  - hero (photo tiles only): clamp(56px, 6.2vw, 96px), weight 300 (Light), -0.035em, line-height .9
  - tile (white cards): 40px, weight 400, -0.025em
  - stat: 32px, weight 400, -0.02em
- Build one <Figure> component for every hero, tile and stat number. It splits a formatted value into parts: the currency symbol at 0.5em, opacity .65, raised so its top lines up with the digits' cap height; the integer at full size; cents at 0.5em, opacity .65, top-aligned the same way; a compact suffix (k, M) at 0.6em, opacity .65, on the baseline; a unit word ("days") at 0.4em, weight 400, opacity .65, after a thin space. Hero values use compact format ("$184.2k", the ".2" at full size). Tile values may show cents. Numbers never wrap; shrink by character count the way KpiNumber does now.
- Positioning on photo tiles: 24px inset on all sides (20px below 640px). Label top-left. Glass button top-right, centered on the label's line. Number anchored bottom-left. When there's a legend: number, then 14px gap, legend row (12px text, 6px dots), then 12px gap, then a 4px bar spanning the inner width. Hero tile min-height 280px. Only on photos marked bottomScrim may you add text-shadow: 0 1px 24px rgba(0,0,0,.18).

## Tokens (app/globals.css)
Keep the token names the code already uses and give them new values. Then add the new tokens.
- --color-bg (page canvas inside the window): #F2F1EE
- --color-surface-1 / --color-surface-elevated (cards): #FFFFFF
- --color-surface-2 (hover, inactive segments): #F4F3F0
- --color-border (hairlines): #ECEAE6 · --color-border-strong: #E0DDD8
- --color-text-primary (ink): #1C1C1E · secondary #6E6E73 · tertiary #8E8E93
- --color-accent (orange): #E67856 · new --color-accent-tint #FBE8DF · new --color-accent-ink #B4522B (orange text on white)
- --color-warning: #B4522B
- new --color-lavender #C6C1E7 · --color-lavender-tint #EEECF8 · --color-lavender-ink #5E52A8
- --color-positive #2E8A4E · new --color-positive-tint #E7F3EA
- --color-negative #D70015 · new --color-negative-tint #FDE8EA
- new --color-track (empty dots, bar tracks) #ECEBE8
- Motion: --ease-out cubic-bezier(.22,1,.36,1) · --ease-in-out cubic-bezier(.65,0,.35,1) · --dur-fast 140ms · --dur-base 220ms · --dur-slow 600ms
- Audit every use of the old blue --color-accent (links, focus, charts) and decide case by case. Don't blindly turn links orange.

Color meaning, everywhere (charts, pills, dots):
- ink = actual / posted / paid / done
- orange = this period, or needs attention (awaiting approval, due soon, missing receipt, near a limit)
- lavender = scheduled / future / projected
- green = matched / synced
- grey = empty or not applicable
- red = failed, declined, errors and negative values ONLY. Unread and needs-action badges are orange, never red.
- Series colors: 1–3 series use ink, orange, lavender. For 4+, continue with muted sage #9DB8A0, sand #D6C4A3, slate #8D9DB2, rose #E2A8A0, stone #B8B4AE. Retire the saturated Apple category palette. No gradients in charts.

## Shape, depth, spacing
- Cards: white, radius 22px, no border, shadow 0 1px 2px rgba(0,0,0,.04), 0 10px 30px -14px rgba(0,0,0,.10). Padding 24, grid gap 16.
- Inner tiles radius 16. Pills, buttons, segmented controls and search are full capsules; inputs radius 12.
- Focus ring: 2px ink at 30%.

## App shell
- Backdrop follows the viewer's time of day (their own clock; only this uses the real clock, all data stays on SEED_NOW):
  - morning 05:00–11:00 reeds-amber
  - day 11:00–17:00 dune-grass
  - dusk 17:00–20:00 horizon
  - night 20:00–05:00 ember
  An inline script in <head> sets data-daypart and a "js" class on <html> before first paint (suppressHydrationWarning on <html>). CSS chooses the backdrop from data-daypart, so only one image loads, there's no hydration mismatch and no flicker. Without JS: morning. If the daypart changes while the app is open, crossfade to the new backdrop over 1.2s. Add a 10% white veil over the backdrop (6% at night).
- The app sits in a floating "window": max-width 1520, margin 16px (24 at ≥1280), radius 28, background rgba(242,241,238,.94), backdrop-filter blur(24px) saturate(1.2), 1px inner highlight rgba(255,255,255,.6), soft large shadow, min-height calc(100vh − margins). The body scrolls and the backdrop stays fixed. Below 640px: no margin, no radius.
- Top bar inside the window, sticky with a blurred canvas background. Left: Hotelify wordmark. Center: pill nav. Right: search capsule ("Search" + ⌘K chip, opens the existing command palette), a stack of 3 overlapping team avatars, and a 36px white circular bell (orange 8px dot when unread; the dropdown keeps its current content). The account menu gains Team and Settings.
- Remove the sidebar entirely.

## Navigation
- Level 1, the pill nav: a white capsule container, padding 4, 36px items, 14px icon + 13px/500 label. Active item = ink fill, white text. Inactive = secondary text; on hover, ink text on #F2F1EE. Items in order, reusing the current lucide icons: Overview, Card, Expenses, BillPay, Payments, Accounting, Credit, Properties. Show a small orange dot on a section when its needs-action count is above 0. Breakpoints: ≥1360 icon + label, 1024–1359 label only, <1024 one "Menu" capsule that opens a sheet listing sections and their sub-pages.
- Level 2, section sub-pages: a left-aligned segmented control on its own row directly under the top bar. Track #EAE8E4; active segment white with a soft shadow; counts as small grey numerals, and needs-action counts as orange-tint pills. Show at most 6 items, and put the rest under "More ▾". BillPay's More holds Approval Workflows, Roles and Permissions, BillPay Settings. Keep every existing label and route.
- Level 3, in-page tabs (PageTabs, e.g. All/Physical/Virtual): a compact segmented control on the right of the page title row, or in a card header (see the "All | To check | Matched" pattern in settle-04).
- Page header: grey 13px eyebrow (the date, from TODAY), the 44px title, and a one-line grey fact under it. On the right: level-3 control, property-scope and date-range capsules (white, 32px), and a primary button (ink capsule).
- Detail pages: a small back capsule with a chevron ("‹ Bills for Approval").
- Update nav-config, matchNav, the command palette, HOME_HREF and the nav/routing tests for the new IA, keeping their coverage.

## Components (restyle the primitives; pages inherit)
- Button: primary ink capsule, secondary white with hairline, ghost. 36px (sm 32px).
- Pill: soft tints. positive = green tint + "✓", warning = orange tint, neutral = grey outline, negative = red tint. StatusDot + text for row statuses.
- Avatar: 32px circle with initials, tint chosen by name hash: peach #F8E3D9/#B4522B, lavender #ECE9F8/#5E52A8, stone #EEEDEA/#3A3A3C, sage #E5EFE6/#2F6B3E. Used for vendors, merchants, cardholders and properties.
- DataTable (see settle-02/03): sentence-case 12px grey headers (no uppercase anywhere), rows 56px (compact 40), hairline separators. Hover = #F2F1EE rounded-14 inset 8px. Selected row = same tint plus a 28px ink circle action button at row end. First-column pattern: avatar + name + grey second line ("Invoice #2041"). Card headers show title + grey inline count/amount ("Overdue  61 invoices · $260.4k") with a search capsule on the right.
- StatTile/KpiNumber/CardLabel move to <Figure> and the new type scale. Toggle iOS-style, ink when on. Slider fill orange. Inputs, Modal, Drawer, Tooltip, DatePicker, FilterChip, Skeleton, EmptyState and Toasts (ink capsule) all match. Command palette: white, radius 20, large.
- Approval progress: 4–5 short dashes (14×4, r2): ink done, orange current, track pending (the "Agent progress" pattern in settle-02).

## Charts (one grammar; keep Recharts only where it helps)
- Capsule columns (settle-01 "Cash expected"): each column is a full-height track capsule with a filled capsule rising from the bottom. Past = ink, current = orange with a white dot marker and a "Today" pill above, future = lavender. Value labels above in 11px grey. No gridlines or axis lines. Tooltip = white card radius 14 with shadow: line 1 date range + tag, line 2 amount, line 3 a grey fact.
- Glass capsules on photo tiles (settle-02 "Due this week"): translucent white rgba(255,255,255,.28) + blur, filled = solid white, day labels in white/70.
- Dot grids (settle-02 "Aging"): one dot = a stated amount ("Each dot is about $4k"), dots 7px with 4px gaps, colored by state, amount + grey label under each group.
- Dot-column histogram (settle-01 "Settled this month"): small stacked dots per day, ink actual, lavender projected.
- Lollipop (settle-08): 1.5px stems with 8px heads, ink on time, orange late, dashed reference line with label, selected point shows an ink pill label.
- Segment bar (settle-06): 14px tall rounded segments with 4px gaps, then rows: dot, label, amount, %.
- Tick meter (settle-07): ~20 narrow vertical ticks. Filled share in ink, orange above 80% of a limit.
- Legends: dot + label, top-right of the card. Never red except negative values and errors.

## Motion
Motion should feel expensive and quiet: short, eased, never bouncy, never in the way.
- Build with CSS transitions/keyframes and small hooks first. You may add the `motion` package (motion.dev) for the sliding nav and segmented indicators and for staggered entrances, but only if it supports React 19 and this Next version. Keep it client-only.
- Page entrance: route content fades up 8px over --dur-slow. Cards stagger 40ms (the first 8; the rest arrive together). Photo tiles: the tile shows its averageColor from photos.json while the image loads, then the image fades in from scale 1.06 to 1 over 900ms.
- Count-up on every <Figure> (heroes, tiles, stats; not table cells, not pills):
  - First view: counts from 0 over 900ms ease-out when 30% of it is visible.
  - When the value changes (property scope, date range): tweens from the old to the new value over 500ms.
  - Every frame uses the same formatter, so commas and decimals settle exactly; tabular-nums keeps the width steady.
  - No flash: the server renders the final value; `.js [data-countup]` starts hidden and is revealed when counting begins. Without JS, the final value shows.
  - Screen readers get the final value via aria-label; the animating digits are aria-hidden.
  - Disabled under NODE_ENV=test (like useSimulatedLoading), so tests see final values.
- Loading: keep useSimulatedLoading. Skeletons match the final shapes exactly (radius, height, position) with a warm shimmer #F2F1EE→#F8F7F4 at 1.4s. Skeleton to content is a 200ms crossfade with no layout jump.
- Charts enter once per mount:
  - capsules rise from 0 (700ms, 35ms stagger, left to right)
  - dot grids fade and scale from .6 column by column (20ms stagger)
  - lollipop stems draw up (400ms), then their heads pop (scale .4→1)
  - segment bars grow left to right (600ms); tick meters fill tick by tick (15ms)
  - On data change, tween; don't replay the entrance. Hovering a capsule dims the others to 50% over 150ms; the tooltip fades in and rises 4px.
- Hovers:
  - Clickable cards lift 2px with a stronger shadow over --dur-base. Static cards never move.
  - Photo tiles: the image zooms 1→1.04 over 1200ms ease-out; the glass button brightens (white 22%→34%) and its arrow nudges 2px up-right.
  - Table rows: the tint fades in over 120ms, the trailing chevron slides 2px right, the row action button scales in.
  - Buttons: color shift over --dur-fast; press scale .97 over 90ms.
  - The nav's active ink pill and each segmented control's white thumb slide between items (≈350ms, no visible overshoot).
  - The avatar stack spreads 4px apart. A new unread notification pops the bell's dot once (0→1.15→1).
  - The physical card face (see Photos) tilts toward the pointer, max 4°, with a soft moving sheen.
- Overlays: modals fade and scale .98→1 over 200ms; drawers slide over 260ms; toasts rise from the bottom over 220ms; dropdowns and tooltips fade and drop 4px over 140ms; the command palette scales from .98.
- prefers-reduced-motion: no movement, no count-up (final values), no tilt or zoom; only opacity/color changes up to 120ms.
- Performance: animate transform and opacity only, use will-change sparingly, no endless loops except the shimmer, and keep 60fps on a 2020 MacBook Air.

## Photos — each used photo has exactly one job (design/photos.json is the source of truth)
- public/photos/ holds the 8 used photos. design/photos-held/ holds 4 deliberately unused ones: never serve or reference them. Never add a CSS blur; the photos are pre-blurred. Generate a typed lib/photos.ts from photos.json, and take text colors, scrim and averageColor from it.
- Backdrop (4): reeds-amber, dune-grass, horizon, ember, by time of day, as in the App shell. Never put text on them.
- Number tiles (2, the ONLY photo tiles that hold figures in the whole app):
  - sunset-clouds: Overview "Card balance" hero.
  - reeds-dusk: Payments › Upcoming "Going out this week" with glass capsules Mon–Fri.
  Every other figure in the app sits on a white card.
- Card art (1): flare is the face of physical Atmos cards.
  - On the card detail page: a card-ratio face (1.586:1, radius 18) with a small white letter-spaced "ΛTMOS" wordmark top-left (weight 500), and the cardholder name and "•••• 4417"-style last four bottom-left (13px). No network logos, no spend figures on the face. It tilts on hover (see Motion).
  - In card lists: a 40×25 thumbnail in the first column.
  - Virtual cards get a frosted face instead (white with a lavender-tint wash, hairline border, small "Virtual" label). Dozens of virtual cards repeating a photo would cheapen it.
- Atmosphere (1): olive-light (portrait). Use it for empty states, the "Waiting on you" all-clear state and the not-found page. Portrait crop beside or behind one short factual line (e.g. "Nothing is waiting on you"). No figures on it.
- PhotoTile component: radius 22, next/image cover with correct sizes (priority only on the Overview hero), averageColor placeholder, optional bottom scrim (black 0→40%) when bottomScrim is true, label top-left, 32px glass circle button top-right (white ArrowUpRight, links to the detail page; rgba(255,255,255,.22) + blur(12px) + 1px rgba(255,255,255,.35) border), then the <Figure> and children slots for a legend row and a thin segmented bar, positioned as in Typography.
- Text on photos must meet 4.5:1 contrast (3:1 at 24px+). Check it.

## New Overview page (/overview; "/" redirects here)
Layout follows design/reference/settle-01. Respect the property scope throughout.
- Header: eyebrow "Monday, October 19" (from TODAY). Title = a greeting by daypart: "Good morning, Amanda" / "Good afternoon, Amanda" / "Good evening, Amanda" (evening covers dusk and night). Render all three and let CSS show the one matching data-daypart, so there's no flicker. Fact line "Hotelify Group · 12 properties". Right: scope + date-range capsules.
1. Row 1:
   - Card balance hero (sunset-clouds, 7/12 width): label "Card balance", glass button → /card/statements. <Figure> = open statement balance (useCardBalance). Legend "$X posted · $Y pending · $Z available" against CARD_LIMIT. 4px segmented bar: posted white, pending orange, available white/25%.
   - "Spent this month" white tile (5/12 width): month-to-date spend, a neutral delta pill vs the same days last month, and a dot-column histogram by day (ink actual, lavender projected from projectMonth).
2. Row 2:
   - "Cash out, by week" capsule chart (8/12 width): 4 past weeks paid (ink), this week (orange, Today pill), next 5 weeks scheduled (lavender: ACH bills, FlexPay repayments, card statement payment). Use weeklyCashOut and scheduledFlows. If no clean selector exists for past weeks, add one in lib/data with a unit test. Legend: Paid · This week · Scheduled.
   - "Statement due" white tile (4/12 width): <Figure> in days until the due date ("33 days"), the amount and statement month underneath, autopay status pill, and a one-line month strip with the due date as an orange dot.
3. Row 3:
   - "Waiting on you" (5/12 width, settle-07 style): bills for approval, vendors for approval, card transactions missing items, bill drafts, failed payments. Each row has an avatar icon, title, grey amount/count line and a right-aligned count pill, and links to its page. Header pill shows the total in an orange tint. When everything is zero, show the olive-light all-clear state. Facts only: no risk scores, no predictions.
   - "Since last Monday" (4/12 width): activity feed with a colored dot, fact and time ago, from the existing notifications and payment events.
   - "Where spend goes" (3/12 width): segment bar by source (bills / card / expenses) via spendBySource, with rows underneath.
4. Row 4: Properties strip. Compact table: avatar, name and city, MTD spend, cost per occupied room, and a tick meter for card sub-limit use. Links to /properties.

## Page passes (after the primitives, one commit per section)
- Card:
  - Transactions: bank-feed feel (settle-04): merchant avatars, two-line cells, tinted status pills.
  - Analytics: capsule charts + a category segment bar.
  - Cards: list with card-face thumbnails and tick-meter limits.
  - Card detail: the flare face at the top.
  - Statements: cash back total in a white tile (totals only).
- BillPay:
  - Bills for Approval: the Settle invoices table pattern, plus an aging dot-grid card above it (buckets by due date vs TODAY, from existing bill data only) and approval dashes.
  - Bill detail: two side-by-side cards joined by a round orange connector icon (settle-05).
  - Vendor detail: header card like settle-08 (avatar, name, meta chips, 3 stat columns), plus a lollipop of days from invoice to payment over recent bills, with a dashed line at the vendor's terms.
- Payments › Upcoming: the reeds-dusk "Going out this week" tile + a segment bar by kind.
- Credit › Overview: a white hero card "Available credit" with a tile <Figure> and a segmented utilization bar, plus a FlexPay-due dot grid.
- Accounting › Sync Status: green "✓ Synced" pills; the sync log as an activity feed.
- Expenses: missing items in the bank-feed style.
- Properties: property cards (avatar, city, MTD spend, cost per occupied room, tick meter).
- Settings and BillPay Settings: settle-09 rows (label left, control right, hairline separators).
- Every other page gets the shell, header pattern, motion and restyled primitives, and must look intentional, not half-migrated.

## Quality bar
- npm run lint, npm run test and npm run build stay green at every commit. Add tests for:
  - Overview figures equal their selectors
  - <Figure> splits symbol, integer, cents and suffix correctly and exposes the final value to screen readers
  - the top nav sets aria-current on the active section
  - the BillPay "More" menu holds the three admin pages
  - only the 8 used photos are referenced, and nothing references design/photos-held
  - copy rules pass on all new files
- Visual QA: run the app, then use Playwright to screenshot every route in ALL_PAGES at 1440×900, plus Overview, Bills for Approval and Card › Transactions at 1280×800 and 390×844. Screenshot the Overview at all four dayparts by faking the clock. Also record a short Playwright video: Overview loading, hovering a photo tile, a table row and a capsule bar, then switching nav sections. Save everything to design/screenshots/ and commit it. Compare against design/reference/ and fix overflow, clipping, misalignment and any motion that stutters or flashes.
- Check prefers-reduced-motion once with Playwright's reducedMotion setting.
- Update README: a new Design section (type, tokens, color meaning, chart grammar, motion, photo plan), photo credits from design/README.md, and the route map with /overview.

## Finish
Commit in logical steps (import → tokens + type + shell + nav → primitives + Figure → motion → charts → Overview → one per section → QA fixes → README). Push to origin main after each commit. If origin isn't set or a push fails, stop and tell me. End with a short report: what changed, where the screenshots and video are, any selector you had to add, and anything you skipped and why.
