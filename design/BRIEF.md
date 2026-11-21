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
- **[Superseded by Update 4: one shape per bar, no tracks.]** Capsule columns (settle-01 "Cash expected"): each column is a full-height track capsule with a filled capsule rising from the bottom. Past = ink, current = orange with a white dot marker and a "Today" pill above, future = lavender. Value labels above in 11px grey. No gridlines or axis lines. Tooltip = white card radius 14 with shadow: line 1 date range + tag, line 2 amount, line 3 a grey fact.
- **[Superseded by Update 4: no tracks; white bars on photos.]** Glass capsules on photo tiles (settle-02 "Due this week"): translucent white rgba(255,255,255,.28) + blur, filled = solid white, day labels in white/70.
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

## Update 1

> Notes on how this update met reality:
> - The newer asset pack (design/card-color-reference.png and updated photos.json, contact sheet and README) did not reach the repo, so the card follows the written spec below, and photos.json and design/README.md were updated here.
> - The held flare file is `design/photos-held/flare.jpg` (the prepared photos are JPEGs, not WebP).
> - There is no slider in the app, so "Slider fill" has nothing to apply to.

Apply these on top of the brief you're working from. If you've already built any of the affected parts, change them; if not, build them this way.

### 1. Progress uses the Atmos gradient, not Settle's black/orange/grey
This keeps Atmos visually distinct from Settle. Reuse gradientAt() from lib/chart-colors.ts and the technique in components/primitives/usage-bar.tsx (from the reference repo): the gradient is sized to the whole track, so the end of the fill always shows the color for that level.
- Use of a limit (card limit, card and property sub-limits, FlexPay limit, budgets): green at empty → amber at half → red at full. The percent label is secondary below 70%, warning 70–90% and negative above 90%; over the limit is solid red, exactly as the reference app does it. Keep UsageBar's logic, roles, aria and tests; restyle only (capsule, 4px sm / 6px md, track --color-track; on photos the track is white at 25%).
- Completion (approval chains, receipts collected, sync progress, statement paid): the same gradient reversed. Red/amber when little is done, green when complete (gradientAt(t, "worse-to-better")).
- Deadlines and aging (bills by due date, FlexPay due, payment timing): by urgency. Green = not due, yellow = due this week, orange = 1–30 days past, red = 31+ past (gradientAt(t, "better-to-worse")).
- Trend sparklines keep their current gradient coloring.
- Red appearing as the far end of these scales is fine; otherwise red is still only for failed, declined, errors and negative values.

What this replaces:
- Tick meters (settle-07 style): remove them everywhere and use UsageBar instead (Overview properties strip, Cards list, Properties cards, Credit limits).
- Approval progress dashes: keep the 4–5 segment shape, but done segments take the completion-gradient color for the chain's progress (amber early, green when fully approved); pending segments stay track grey.
- Aging and FlexPay-due dot grids: color each group by the urgency gradient instead of lavender/ink/grey/orange.
- Lollipop (vendor payment timing): heads and stems colored by the urgency gradient relative to the vendor's terms, instead of ink/orange.
- Overview "Card balance" hero: replace the posted/pending/available segmented bar with a UsageBar of the balance against CARD_LIMIT on a white/25% track. Keep the legend line.
- Overview "Statement due": the due-date dot uses the urgency gradient.
- Slider fill: the progress gradient instead of orange.
- Accounting sync progress and Expenses receipts collected (where those pages show progress): completion-gradient bars.
- Bar motion: UsageBar and approval segments grow from 0 to their value over 700ms ease-out on first view. Because the gradient is sized to the track, the leading edge's color shifts from green toward amber or red as it fills. No fill animation under reduced motion.
- Unchanged: non-progress charts keep ink = actual, orange = this period, lavender = scheduled/projected; status pills keep their tints; needs-action badges stay orange.

### 2. The Atmos card is colored by spend, like Apple Card (replaces the flare card art)
Apple Card in Wallet is white when nothing is owed. Each purchase blooms a soft patch of its category's color, the size of each patch follows how much was spent in that category, and the colors move with the light when you tilt the phone. Atmos does the same with USALI departments. See design/card-color-reference.png (a concept, not a pixel spec).
- Department color tokens (Apple system hues; used only for card spend): --dept-fnb #FF9500 · --dept-rooms #32ADE6 · --dept-pom #007AFF · --dept-its #AF52DE · --dept-sm #FF2D55 · --dept-ag #FFCC00 · --dept-utilities #34C759 · --dept-capex #5856D6 · --dept-nonop #8E8E93. Wherever card spend is broken down by department (card legends, Card › Analytics), use these same colors so the card and its charts match, the way Apple's do. This overrides the muted series palette for those breakdowns only.
- Data: a card's current-cycle spend split by department (card transactions carry a department; build this next to cardCycleSpend in lib/data/card.ts with a unit test). The company card on Card › Statements uses the open statement balance split by department. Declined charges don't count.
- Face: card ratio 1.586:1, radius 18 (thumbnail radius 4), base warm white #FAF9F7 with a faint pearlescent diagonal sheen and a hairline border. With zero spend it stays white, like a paid-off Apple Card.
- Color: each department with spend adds soft, heavily blurred blooms in its --dept color. The largest share sits near the middle; smaller ones sit around the edges, spread by the golden angle so neighbors don't merge; every department with spend stays visible (minimum bloom size); shares above ~45% get a second bloom. Positions are seeded from the card id, so they're deterministic and SSR-safe (no Math.random). Build it with layered radial-gradients or an SVG with feGaussianBlur. Thumbnails must stay cheap.
- Marks: a small letter-spaced "ΛTMOS" wordmark top-left (weight 500; white on color, #78766F on a white face); cardholder or card name and "•••• 4417"-style last four bottom-left (13px); "Virtual" label top-right on virtual cards. No network logos, no figures on the face.
- States: frozen = desaturated to 15% with a "Frozen" pill beside the card (not on it); closed = plain white at 60% opacity.
- Where:
  - Card detail: a large face (≈380px wide) with a legend beside it (department dot, short label, amount, %).
  - Cards list: a 40×25 face in the first column, for physical and virtual cards alike. This replaces the frosted virtual-card faces too.
  - Card › Statements: the company card for the open statement, with the same legend.
  - Card › Transactions: a small department-color dot beside each charge's department.
  - Card › Analytics: the department segment bar in the department colors.
- Motion: tilts toward the pointer (max 4°) while the blooms drift slightly the opposite way, like light moving across it. When the mix changes (scope or date change), crossfade over 600ms. Reduced motion: static.

### 3. Photo change: flare is no longer used
The card face is no longer a photo, so flare joins the held-back set. That leaves 7 photos in use: 4 backdrops, 2 number tiles, 1 atmosphere.
- If public/photos/flare.webp still exists, move it to design/photos-held/flare.webp.
- Remove every reference to flare from lib/photos.ts and the components, and regenerate lib/photos.ts from the updated photos.json.

### Tests to add or update
- Card department shares sum to the card's cycle spend; a card with zero spend renders the white face; bloom positions are identical across two renders.
- Completion and urgency colors come from gradientAt in the right direction; the existing usage-bar tests still pass.
- Only the 7 used photos are referenced, and nothing references design/photos-held.
- Visual QA: also screenshot Card › Cards and a card detail at 1440×900 and 390×844, and add tilting a card face to the Playwright video. Compare the card against design/card-color-reference.png.

Commit this as its own steps (progress gradient → Atmos card → photo cleanup → tests/QA), push each to origin main, update the README's Design section, and report what changed.

## Update 2 (payment options)

Pay with offers ACH, Wire, Check and FlexPay. Picking one shows its two options: Standard ACH or Same-day ACH, Domestic wire or International wire, e-Check or Paper check, FlexPay 30 or 60.

## Update 2 — insights, appearance, cards, rewards, agents, realism

> Notes on how this update met reality:
> - fur-umber, meadow and avocado-glow were not in the repo (design/photos-held/ held only flare and two originals). Their containers stay white cards, wired so dropping the photos into design/photo-sources and rebuilding turns them into photo tiles. The held Plasmanica photo (pink to violet) is used as sorbet.

Apply on top of the brief and Update 1. Everything there still holds: facts only and no suggestions, no LED font, Atmos gradient for progress, spend-colored cards, copy rules.

### 0. Ship this as a preview, not to main
Create a branch `update-2` from main. Commit in steps (one per section below), push the branch, and open a pull request titled "Update 2: insights, appearance, cards, rewards, agents" with a short summary and screenshots. Vercel builds a preview from the PR. Don't merge to main. When the preview is up, give me its URL. If the preview doesn't build, fix it on the branch.

### 1. Card spend filters
On Card › Transactions, Card › Analytics and Card › Rewards add a filter row:
- USALI chips (All · F&B · Rooms · POM · ITS · S&M · A&G · Utilities · Capex), each with its --dept color dot. Multi-select.
- A "Category" dropdown with the merchant categories from the seed (Food and beverage, Software, Maintenance and repairs, …).
- A "Department" dropdown (the team departments from section 7) and a "Cardholder" dropdown.
Filters live in the URL via the existing query-state hook, show as removable FilterChips, combine with the property scope, and update every total, chart and card face on the page. The empty result uses the olive-light empty state.

### 2. Overview: all spend, card + invoices
Add insights across ALL spend (card transactions + vendor invoices). Build one unified spend selector in lib/data (card: posted, not declined, by transaction date; invoices: by invoice date) with unit tests. Say "card and invoices" in a caption so the basis is clear.
- "All spend this month": a tile <Figure>, a split bar for invoices vs card (ink / orange), and the delta vs the same days last month.
- An insight row of small white cards, each linking to a filtered view: top USALI department (color dot, amount, share); top category; top vendor, unified across card merchants and bill vendors by normalized name, showing "card $x · invoices $y" when it's both; top property; largest single charge or invoice; biggest movers vs last month ("F&B up $4.2k vs September"). Facts only.
- "Spend over time" chart with a Day / Week / Month segmented control (all spend, respects scope and filters): Day: last 30 days. Week: last 13 weeks. Month: Oct 2025 → Oct 2026 from lib/seed/spend-history.ts, with October marked "month to date". Capsule columns in ink, the current period in orange. In Month view, highlight hotel seasons with soft full-height bands behind the columns, labelled at the top: Peak (warm sand #F3E7D3), Shoulder (#F1EEE8), Low (lavender tint). Derive the seasons from occupancy history: top third of months = Peak, bottom third = Low, the rest Shoulder. For a single property use its own months; for the group, weight by rooms. Occupancy comes from the accounting system's statistics for closed months (see section 11). Tooltip: period, total, invoices vs card, season, and occupancy for the month.

### 3. Hierarchy follows the order of operations; fold the rest into accordions
- Sub-nav order follows the work. Card: Transactions → Cards → Statements → Rewards → Analytics. BillPay: Drafts → For Approval → Payments Out → Recurring → Vendors → Vendors for Approval (More: workflows, roles, settings). Apply the same logic to the other sections.
- Inside a page, top to bottom: what needs action → the working table → summaries → reference.
- Overview order: 1. Card balance hero + "Waiting on you"; 2. Cash out by week + Statement due; 3. All spend insights; 4. Spend over time; 5. Properties; 6. Since last Monday (activity).
- Build an Accordion component: a white card; a 56px header with title, a grey one-line summary that carries the key fact ("Activity · 14 events since Monday") and a chevron that rotates. Height animates with the grid-rows 0fr→1fr technique over 280ms. button + aria-expanded + region. Open state is remembered per page (localStorage wrapped in try/catch).
- Collapse by default: activity feeds, audit trails, approval history, explainers and policy text, older periods and statements, breakdown tables beyond the top 5, vendor admin details (tax docs, bank info) and secondary charts. Never collapse anything that needs action.

### 4. Pay buttons get a paper plane
Every button that sends money ("Make payment", "Pay", "Pay now", "Schedule payment", "Pay bills") gets the lucide Send (paper plane) icon to the left of its label, inside a 16px overflow-hidden box. On hover, loop until the pointer leaves: the plane flies off up-right (translate 18px,-14px, rotate -8°, fades out by 45%), then a new plane glides back in from the lower-left to its resting place. ~1.1s per loop, --ease-out. On click, the plane flies fully away once before the existing action runs. Reduced motion: a 2px nudge, no loop. These buttons stay solid ink in every appearance mode.

### 5. Appearance: wallpapers, fixed frame, frosted mode
Add Settings › Appearance.
- Wallpaper picker in the style of macOS System Settings › Wallpaper: a grid of rounded thumbnails in sections, the selection shown with an ink ring + check, live preview. Dynamic (default; changes with the time of day as now). Photos: the 4 backdrop photos as fixed stills (Morning, Day, Dusk, Night). Colors: Stone #E7E3DD, Sand #E9DCC6, Sage #CBD5C4, Mist #C9D4DC, Lilac #D8D2EA, Graphite #2C2C2E, plus two soft gradients: Dawn (#F3D9C4→#D8D2EA) and Tide (#C9D4DC→#E7E3DD). Never offer page photos as wallpapers, so no photo appears twice on screen.
- Store appearance in localStorage (try/catch). Extend the inline <head> script to set data-wallpaper and data-window on <html> before first paint, so there's no flicker.
- Fixed frame: the window is inset by the same gap at every desktop size: 16px (12px at 640–1023, none under 640). No max-width on the window, so no growing side gutters. The window fills the viewport inside that gap and scrolls internally; the top bar is sticky, so the rounded frame stays visible at the top and bottom. The canvas stretches to fill the window even when content is short. Content inside centers at max-width 1440. Reset the window's scroll position on route changes.
- Window style: a Solid / Frosted segmented control. Frosted: the window canvas becomes rgba(242,241,238,.40) so the wallpaper glows through. Informational containers become frosted: rgba(255,255,255,.58) with a 1px rgba(255,255,255,.65) border and a soft inner highlight (pill-nav container, sub-nav track, search capsule, avatar and bell buttons, chart and insight cards, activity feeds, accordions, list cards and empty states). Stays solid in frosted mode: primary and pay buttons (ink), secondary buttons (white), tables and forms (white at 94%), inputs, menus, popovers, tooltips, modals, drawers, toasts, the command palette, status pills, card faces and photo tiles. Don't stack backdrop-filter on cards; use backdrop-filter only on the sticky top bar. Text must keep 4.5:1 contrast on every wallpaper, including Night and Graphite. Check with Playwright.

### 6. Realistic flags only — this is a sales demo
Audit the seed and UI so every flag, error and exception is common in real hotel finance, appears rarely, and shows Atmos's controls working. Never show flaws in Atmos or mistakes a good employee wouldn't make. You may edit seed data for this; update the affected tests deliberately.
- Remove: accounting sync failures, timeouts and partial syncs; "degraded"/"disconnected" connections; failed message deliveries; the "Weekend charge above $500" card flag; FlexPay "overdue"; failed or returned payments; unreadable receipts, receipt/invoice amount mismatches and wrong-property coding by staff; anything that suggests Atmos got something wrong.
- Keep a few of each, and no more: a vendor sending the same invoice twice (Atmos holds it); vendor bank details changed (payment held until verified); expired vendor certificates of insurance or W-9s; receipts not yet received, being chased by Atmos agents, most resolving after one reminder; one charge above a per-transaction policy limit awaiting the GM's approval; one merchant double-charge caught automatically; a couple of ordinary declines (card frozen; merchant category blocked by policy); 1–2 approvals "sent back" with ordinary business reasons.
- Keep flagged records under ~3% of records. Where a flag resolves, show the resolution in the activity feed.

### 7. Cards: People, Departments and Properties views
On Card › Cards, add a segmented control: People · Departments · Properties. People: one card per cardholder. Departments: one spend-colored card per team department, with member avatars, card count, cycle spend, and a UsageBar against the combined limits. Properties: one spend-colored card per property, the same way. Clicking a department or property card opens the filtered People list. Team departments are the hotel's own teams, separate from USALI, seeded from cardholder titles (Executive Chef → Kitchen; F&B Director → Food & Beverage; Executive Housekeeper → Housekeeping; Chief Engineer → Engineering; Director of Sales → Sales & Marketing; Front Office Manager → Front Office; General Manager → Management; AP Manager and Regional Controller → Finance). Each team has a default USALI department (Kitchen and F&B → F&B, Housekeeping and Front Office → Rooms, Engineering → POM, Sales & Marketing → S&M, Management and Finance → A&G). Settings › Departments lists each team with members, card count and default USALI department; moves people between teams; creates, renames and deletes custom departments (delete only after reassigning members); persists in the client store.

### 8. Card › Rewards (new sub-page, after Statements)
Cash back tracked at the transaction level (date, merchant, cardholder, property, USALI department, tier, cash back earned). Summaries: this cycle, year to date (CASH_BACK_ARCHIVE_2026) and lifetime, plus by tier, department, property and cardholder. Never show a cash back rate; name the tiers "Hotel operations" and "Everything else". Hero: a meadow photo tile with "Cash back earned this year". Tier review: on "Everything else" transactions, a "Request hotel operations tier" action opens a short form (category plus a note); the receipt must already be attached, otherwise the action is disabled with "Attach the receipt first" and an attach button. Statuses: "With Atmos for review", "Approved · $X added", "Stays at Everything else" (rare, with a plain reason). Seed a handful at general-merchandise merchants; new requests from the demo stay "With Atmos for review".

### 9. Agentic receipt follow-ups + Agents page
Replace every "Follow up with X" with what the Atmos agent did: a small timeline with channel icons and a message preview card. Show it in Expenses missing items, the card transaction drawer, notifications and the Overview. Cadence: request when the charge posts, reminders at 24h and 72h, escalation to the cardholder's manager after 5 days. Humans can "Nudge now" or "Pause follow-ups". Overview "Waiting on you" splits into "Needs you" and "Atmos is on it". New Agents page (/agents), linked from the account menu and the command palette: a sorbet photo tile with "Receipts collected by Atmos this month"; agents for receipt follow-ups, USALI coding of card transactions and invoice capture into BillPay drafts; per agent a status toggle, this month's counts, median time to receipt and an activity feed (accordion); follow-up settings (channels, cadence, quiet hours, escalation). Settings › Connections shows email, SMS, Slack and Teams as connected.

### 10. More photos, never repeated
Each photo appears in at most one place. The 4 backdrop photos are only wallpapers. One photo tile per page at most, on the container holding that page's most important figure. Placements: sunset-clouds (Overview card balance), reeds-dusk (Payments going out), olive-light (empty states), flare (Card section's current balance, white text, bottom scrim), fur-umber (Expenses "This month", white text), meadow (Rewards cash back earned, white text), avocado-glow (Credit "Available credit", ink text; bar track ink at 12%), sorbet (Agents hero, ink text). Check contrast on each.

### 11. Atmos is not connected to the PMS
Atmos connects to the accounting system (Sage Intacct here), bank accounts, and messaging (email, SMS, Slack, Teams) for follow-ups. Nothing else. Remove Opera Cloud and Mews; POS (Micros), payroll (ADP) and calendar sources; everything sourced from a PMS ("From the PMS" fact cards, PMS columns, filters and connection settings, "revenue on the books", groups on the books and BEOs, month-to-date occupancy, "costed against the PMS" copy). Occupancy and cost per occupied room stay only for closed months, sourced from Sage Intacct statistical accounts and labelled "From Sage Intacct".

### 12. Tests and QA
Tests for the unified spend selector, season banding, filters and URL state, department CRUD, tier-review gating, agent timeline states, photo uniqueness, no PMS/POS/payroll copy, and the realism rules. Playwright screenshots and a short video into design/screenshots/update-2/, attached to the PR. Update the README.

## Update 3

Applies on top of the brief, Update 1 and Update 2; everything there still holds (facts only, system font, the Atmos progress gradient, spend-colored cards, no PMS, realistic flags only, unique photos). Shipped on the `update-2` branch and its open PR, since Update 2 hasn't been merged.

### 1. The same view on every screen
Design size 1440×900. One root font size scales the whole interface: `html { font-size: clamp(13.6px, min(100vw / 90, 100vh / 56.25), 20px) }` (85% to 125% of design size), pure CSS. Every fixed size in the app is in rem so it follows the root (arbitrary Tailwind values, inline styles, chart dimensions, icon sizes, capsules, dots, paddings, gaps, radii); 1px hairlines, focus rings and media-query breakpoints stay in px. No transform: scale() and no CSS zoom. Charts measure their container. Below 640px the mobile layout stays as it is.
- Numbers sized by their container: PhotoTiles, stat tiles and hero cards are CSS containers; <Figure> sizes from cqh/cqw inside a clamp (hero clamp(3rem, min(22cqh, 14cqw), 6rem)); a number never overflows its tile; the character-count shrink stays as a backstop.
- The first screen fits the window height: page header plus the first row of content fully inside the window frame at every desktop size, with about 1.5rem of the next row peeking. Overview's first row is clamp(20rem, 100dvh − top bar − page header − frame gaps − 1.5rem, 34rem), from shared CSS variables; both cards fill it exactly. Under 46rem of window height the page header compacts (smaller greeting; eyebrow and subtitle join the pickers on one row). The card balance figure, legend and bar are always visible.
- Lists that fit: "Needs you" shows as many fixed-height rows as fit (ResizeObserver), then "View all 22"; "ΛTMOS is on it" shows its summary plus as many items as fit, then "View all" → /agents. Same pattern for every list inside a fixed-height card.
- Below the first screen everything scrolls normally; only min-heights.
- The top-bar avatar stack overlaps about 25%, each with a 2px canvas-colored ring; initials stay readable; hover spread stays.
- Playwright at 1280×720, 1288×648, 1440×900, 1512×860, 1728×1000, 1920×1080 and 2560×1440, Solid and Frosted: card balance figure, legend and bar inside the visible window; bottom of "Needs you" visible; no element overflows its container; no text under 11px. Screenshots of Overview, Card › Transactions and Invoices for Approval at every size in design/screenshots/update-3/; a side-by-side of 1288×648 vs 1920×1080 in the PR.

### 2. The Overview spend container gets two pages
Replaces "Spend over time". The All spend tile and the insight row stay.
- Shared frame: the title follows the page ("All spend" / "Top vendors"), a grey fact line ("Card and invoices · Oct 1–19"), and a Day / Week / Month control shared by both pages. Centered at the bottom: two page dots (active ink 0.5rem, inactive ink 20% 0.375rem) and one 1.75rem circular arrow (right on page 1, left on page 2); dots are clickable. Trackpad swipe and ←/→ when focused switch pages. Pages slide 320ms with --ease-out; reduced motion crossfades. aria-roledescription="carousel", pages "1 of 2" / "2 of 2", labelled buttons. The open page is remembered for the session; the Top vendor insight links to page 2 at that vendor.
- **[Superseded by Update 4 §2: one shape per column, flat join, no gap, no dashed outline.]** Page 1, All spend: stacked capsules per period, invoices (ink) below and card (orange) above with a 2px gap; the current partial period dashed with a "Month to date" / "This week" / "Today" pill; Month view keeps season bands; legend under the chart, "● Invoices $X · Y%" and "● Card $X · Y%"; tooltip with period, total, invoices, card and season.
- **[Superseded by Update 4 §3: a ranked list of five per page on a fixed scale; no per-vendor time chart.]** Page 2, Top vendors: total per vendor across card and invoices for the range and scope, using the unified normalized vendor list (Inc/LLC/Corp/Corporation/Co and punctuation stripped), ties by name. Two vendors at a time where page 1's legend sits: rank badge, avatar, name, total, share, and "card $x · invoices $y" (or "invoices only" / "card only"). Pager "‹ 1–2 of 24 ›", disabled at the ends; rows slide 240ms and series crossfade 300ms; range or scope changes re-rank and reset. Chart: paired thin capsules per period, the higher-ranked vendor ink, the other #5E52A8, matching legend dots; tooltip per vendor with its card vs invoice split. Clicking a vendor opens its BillPay vendor page if it has invoices, otherwise Card › Transactions filtered to that merchant.
- Unit test for the ranking; component test for paging.

### 3. Agents are autonomous; a fixed schedule is only an option
- Per agent, "Follow-up style": Autonomous (default) or Fixed schedule. Fixed reveals the old cadence. Autonomous reveals guardrails: allowed channels, quiet hours, maximum messages per person per week, tone (Warm / Neutral / Firm with a live sample), whether and to whom it may escalate, and "Tell the cardholder before escalating" (on). The receipt threshold is read from the expense policy, read-only.
- The receipt agent decides, deterministically in lib/logic and unit-tested: when (a send time within quiet hours from when the person has replied before), channel (the fastest-replied channel, switching after no answer), batching (one message listing several receipts), what to ask (exactly what's missing: receipt, memo, or attendees for meals with guests, with merchant, date and amount), reading replies (a photo matched by merchant, date and amount; "I'll send it tonight" followed up then; forwarded email receipts matched with no message), urgency (faster near statement close and for larger amounts; escalates only when close is near after several unanswered attempts, telling the cardholder first), and stopping (as soon as the item arrives anywhere, or when policy doesn't require it). Every action carries a factual "why" line. Fixed mode uses the old cadence and says "On schedule".
- Seed: each cardholder has a deterministic reply history (preferred channel, typical reply hours). Most resolve after the first message, a few batched, one "will send tonight", a few forwarded with no message, at most one gentle escalation two days before close. Update 2's realism rules hold.
- Overview "ΛTMOS is on it" shows the last action and the next step ("Next: Slack · Tue 9:10am"); the transaction drawer and Expenses show the full timeline with why lines; the Agents page shows each agent's mode, this month's receipts collected, median time to receipt, messages per receipt, share with no human involved, receipts matched from forwarded email, and a decision feed. USALI coding and invoice capture get the same autonomy, guardrails, why lines and a fixed-rules option.

### 4. Tests and QA
Unit tests for the root scale bounds, send time, channel, batching, urgency and stop rules (autonomous vs fixed), vendor ranking and fitted-list row counting. Playwright for the size matrix, spend container paging (dots, arrow, pager, keyboard, swipe) and agent mode switching, plus a short video (resize 2560×1440 → 1288×648, page the spend container and vendor ranks, open an agent timeline). Lint, test and build green; README Design section updated.

## Update 4

Rebuild the spend charts. Apply on top of the brief and Updates 1–3. This update replaces the chart parts of those documents: the original brief's capsule columns with full-height grey tracks, Update 3's 2px gap between card and invoice segments, and Update 3's two-vendors-per-page time chart are retired (marked superseded above).

### 0. Ship it as a preview
If the previous update's PR is still open, keep working on that branch. If it was merged, create `update-4` from main. Commit in steps, push, and let Vercel build the preview. Don't merge to main. Report the preview URL.

### Why
- All spend drew each day as two separately rounded pills with a gap, so the total read as two objects; small card amounts became orange balls and small invoice amounts half-moons.
- 30 full-height grey tracks were busier than the data, with no scale to read amounts against.
- Top vendors answered the wrong question (two vendors' daily spend over time instead of "who do we spend the most with?"), and its colors changed meaning between pages.

The fix: one shape per bar, a quiet scale, and a ranked list with a fixed scale.

### 1. Bar rules, everywhere in the app
1. One shape per stacked bar: a single rounded rectangle, rounded only at its outer ends; segments meet along a flat line with no gap and no divider. Build each bar as an SVG clipPath (a rounded rect for the bar's full size) with the segments as plain rects inside; don't round the segments.
2. Corner radius r = min(0.375rem, bar thickness / 2, bar length / 2).
3. Any non-zero segment is at least 2px long (a flat band); a zero segment draws nothing; a bar whose total is zero draws nothing.
4. No grey background tracks on time-series or ranking charts. Tracks stay only where a real maximum exists (UsageBar and other progress bars).
5. No dashed outlines for partial periods: the real bar at 55% opacity with a small grey pill above ("Today", "This week", "Month to date").
6. Apply to every stacked or segmented bar: the invoices/card split bar in "All spend this month", the "Where spend goes" segment bar (no 4px gaps), "Cash out, by week" (no tracks; keeps paid ink, this week orange, scheduled lavender), and any other capsule column chart. Approval progress dashes are discrete steps and stay separate.

### 2. All spend (container page 1)
- Stacked bars per period: invoices (ink) at the bottom, card (orange) on top, flat join, rounded only at the top and bottom. Column width = available width / count with gaps of about 40% of a column. Day = last 30 days, Week = last 13 weeks, Month = last 13 months.
- Scale: three hairline gridlines (#ECEAE6; white at 50% in Frosted) at round values from a nice-number function (e.g. $0 · $50k · $100k), small compact labels (11px, tertiary) at the left inside the chart, a solid baseline hairline.
- Month view keeps the Peak / Shoulder / Low bands behind the gridlines.
- X labels: Day every 3rd day plus today; Week the week's start date ("Oct 12"); Month "Oct", with the year on January.
- Legend under the chart: "● Invoices $1.08M · 82%" and "● Card $244k · 18%" in compact currency for the range; while hovering a column it shows that period ("Oct 11 · Invoices $182.4k · Card $3.1k") and returns on leave.
- Hover and focus: full-height hit areas; the hovered column stays full and the others dim to 40% (150ms); a white tooltip card with date range, total, invoices and card; ←/→ move between columns when the chart has focus.
- Default view Week, remembered for the session.
- Motion: columns grow up from the baseline as one shape (animate the clip so the join stays flat), 700ms with a 25ms stagger; switching Day/Week/Month crossfades and regrows; no growth under reduced motion.

### 3. Top vendors (container page 2): a ranked list, not a time chart
- Ranks total spend per vendor across card and invoices for the period set by Day/Week/Month and the property scope, with the unified, name-normalized vendor list; ties by name. Subtitle states the period ("Card and invoices · Sep 20 – Oct 19").
- Five rows per page: rank (tabular, grey, 2rem column), 1.5rem avatar, vendor name with a 0.5rem horizontal stacked bar under it, compact amount right-aligned ("$158.3k"), share of all spend ("12%"). Columns line up across rows; no per-vendor colors.
- Bars follow section 1: invoices (ink) left, card (orange) right. A legend line above the list ("● Invoices ● Card").
- Fixed scale: bar length = vendor total / the #1 vendor's total for the period, across all pages. Paging never rescales; only the period or property scope does.
- Row hover tints and shows "Invoices $116,973.70 · Card $37,581.25". Clicking opens the vendor's BillPay page if it has bills, otherwise Card › Transactions filtered to that merchant.
- Pager at the bottom right: "1–5 of 92" with ‹ › buttons disabled at the ends; the last page shows the remainder ("91–92 of 92"). Rows slide on page change (240ms; crossfade under reduced motion). A new period or scope re-ranks and resets to 1–5.
- "See all vendors" at the bottom left opens a drawer: every vendor in the same row design and fixed scale, with a search box that filters but keeps true rank numbers.

### 4. The container
- Both pages keep the same frame (header, body, page dots and arrow) and the same height, sized in rem to fit the taller of chart + legend or five rows + pager.
- Ink = invoices and orange = card on both pages.
- The Day/Week/Month control is shared: granularity on page 1, period on page 2.

### 5. Tests and QA
Unit tests: bar geometry (outer corners only, flat join, radius clamp, 2px minimum, nothing for zero); gridlines from the nice-number function; vendor ranking (unification, ties, scale max = #1's total on every page, a page-2 bar never longer than #5's, a new period recomputes ranks and scale); pager bounds; drawer search keeping true ranks. Playwright: All spend in Day, Week and Month at rest and hovering; Top vendors pages 1, 2 and last, plus the drawer; "Cash out, by week" and "Where spend goes" after the bar rules; at 1288×648 and 1920×1080 in Solid and Frosted, into design/screenshots/update-4/; before/after images of both container pages in the PR. Lint, test and build green; README chart grammar updated.


## Update 5

Payments, agents, a numbers audit, frosted glass, then hand-off to samarthpa/Atmos. Apply on top of the brief and Updates 1–4. Every earlier rule still holds: facts only and no suggestions; the bar rules; no PMS; realistic flags; unique photos; the scaling rules.

### 0. Ship it as a preview first
Keep working on `update-2` (its PR is still open and main is untouched). Commit one step per section, push, and let Vercel rebuild the preview. Don't merge to main. Section 7 hands the finished code to Samarth's repo once everything here is green.

### 1. Payments Out › "By property, next 4 weeks"
Today this is a bare HTML table (Property · Operating · Payroll · Reserve · Cash out next 4 weeks). It has no totals, no breakdown, nothing showing whether each property's cash covers what's going out, and no click-through. Rebuild it with the DataTable pattern.
- **Rows:** all 12 properties plus a "Group" row for shared costs. The property cell is avatar + name + city.
- **Columns:**
  - **Operating:** the operating virtual account balance, with a grey line under it: "Payroll $X · Reserve $Y". Those accounts don't fund these payments, so they're secondary.
  - **Cash out next 4 weeks:** the amount, plus a small single-shape stacked bar (Update 4 bar rules) split into ACH invoices (ink), card statement share (orange) and FlexPay repayments (lavender).
  - **Covered:** Operating ÷ cash out next 4 weeks, shown as "2.4×", with a completion-gradient bar that fills at 1× and "Covered" above it. The demo data keeps every property at ≥1.2×.
  - **Next payment:** date · payee · amount.
- **Expanding a row** shows the four weeks side by side (week start, amount, split) and the property's next 5 payments.
- **Totals row:** pinned at the bottom. Its Operating and Cash out totals equal the "Cash on hand" and "Cash out next 4 weeks" tiles above and the "Weekly cash out" chart (tested).
- **Behaviour:**
  - Default sort is cash out, descending.
  - It respects the property scope.
  - Cells show compact currency; tooltips show full amounts.
  - A row click opens the payments ledger filtered to that property.

### 2. Make a Payment: card statement dates like Nitra, and FlexPay as a way to pay
This page pays ΛTMOS: the card statement, or FlexPay repayments early.

**Statement timing (Nitra's rules).** These live in one lib/logic module, with tests, used by Statements, the Overview "Statement due" tile, Autopay, Make a Payment and the cash-out forecasts.
- A statement covers the calendar month and closes on its last day.
- Payment is due 21 days after the statement closes.
- Payments made before 11:00 AM ET process the same business day; later ones process the next business day.
- One-day courtesy: a payment on the due date after 11:00 AM ET processes the next business day and still counts as on time. The page states this as a fact under the date picker.
- Autopay pays 3 days before the due date.
- Demo data as of Oct 19: the September statement (due Oct 21) was paid by autopay on Oct 18, and that payment appears in Payments › History. The Overview "Statement due" tile counts down to Nov 21 for the October statement.

**The payment.**
- **Amount:** statement balance, current balance, or custom.
- **Date:** any business day from today through the due date. The default is the due date.
- **Pay with ACH or FlexPay.**
  - ACH: each property's share leaves its Operating virtual account.
  - FlexPay: ΛTMOS pays on the due date and the hotel repays in 30 or 60 days for a fee of 1.57% or 3.15%. The page shows the fee in dollars, the repayment date and amount, and FlexPay available against the limit.
  - If the amount exceeds what's available, FlexPay is disabled with the reason ("$X available").
  - The repayments it creates appear in Credit › FlexPay, Payments Out and the cash-out forecasts.
- The pay button keeps the paper plane. The existing "FlexPay repayments" choice (paying back early) stays.

### 3. Agents: receipt follow-ups only
USALI coding and invoice capture follow fixed, predetermined rules, so they aren't agents.
- **Remove both completely:** their cards, settings, metrics, activity, demo data, tests, command-palette entries and any copy calling them agents. Coding and captured drafts still appear on transactions and invoices as plain facts.
- **The Agents page** becomes the sorbet hero, then the Receipt follow-ups container (settings, metrics, decision feed). Follow-up style stays Autonomous (default) | Fixed schedule.
- **Per-hotel bounds.** These are the hotel's limits; autonomous mode decides inside them.
  - Leniency:
    - Relaxed waits past the person's usual reply window, sends at most 2 messages a week, and escalates only in the last 2 days before statement close.
    - Balanced is the default.
    - Strict asks the same day, reminds daily within quiet hours, and escalates sooner.
  - Urgency:
    - "Speed up __ days before statement close" (default 5).
    - "Chase sooner above $__" (default $1,000).
    - The receipt threshold, read-only from the card policy.
  - There is a group default plus a per-property table. The table's columns are property, leniency, speed-up days, amount threshold, escalation contact (the GM) and open follow-ups. Each row is editable and has "Reset to group default". The settings persist in the client store.
  - The "why" lines cite these bounds ("Strict at Midtown · statement closes in 3 days").
  - The fixed schedule uses the cadence fields and ignores leniency.
- **Demo data:** Midtown is Strict, King Street Relaxed, the rest Balanced.
- **Overview:** "ΛTMOS is on it" and its "Agents" link refer only to receipts.

### 4. Audit every number: make the demo financially coherent
Start from the benchmark, size Hotelify from its own revenue, and make every figure tie. The audit is written up in design/NUMBERS.md before the demo data changes, and the invariants are enforced with tests.

**4a. Benchmark (Nitra).**
- About $1B of annual card volume across 700+ clinics: about $1.43M per clinic a year (about $119k a month).
- Revenue of $29M on that is about 2.9% of volume, or about $41k per clinic a year.
- Public reports cite $33M ARR as of Dec 2025, about 3.3%.

**4b. Hotelify's size, from the demo data.**
- Total revenue comes from lib/seed/revenue.ts: rooms × occupancy × revenue per occupied room by brand (Grand $395, Select $290, Express $205). The brief expected about $268M a year across 3,168 rooms.
- Working assumptions:
  - Non-payroll operating spend is 25–30% of total revenue.
  - The USALI mix of that spend differs for Grand/Select and for Express.
  - The card carries 15–20% of non-payroll spend; the rest, 80–85%, arrives as invoices.
- Targets:
  - Card spend of about $70–110k per hotel a month (about $0.85–1.3M for the portfolio).
  - Invoices of about $4.5–5.5M a month.
- At Nitra's ~2.9%, that card volume is worth about $300–450k a year to ΛTMOS. This figure goes in NUMBERS.md only.
- Raise the per-occupied-room budgets to these targets, and keep each property's cost per occupied room within ±10% of its budget.

**4c. Make it realistic, not just bigger.**
- **Card records:** an average ticket of $250–600 with a long tail, about 2,000–3,500 charges a month.
- **Invoice records:** about 60–100 per hotel a month, mostly $500–15k.
- **Vendors:** regionally plausible. Utilities are local; one electric and gas utility per city.
- **Approval queue:** about 20–40 invoices, mostly small.
- **Card limit:** about $3M (≈1.1% of annual revenue), with utilization of 35–65% at statement close. Property sub-limits follow revenue share and sum to no more than the group limit.
- **FlexPay:** outstanding at 30–60% of the limit, with exact fees.
- **Cash back:** each transaction earns its tier on its own amount, with about 70–80% of card spend in the hotel-operations tier, so the blend lands near 1.8%. Year to date equals the sum of the months.
- **Bank balances:**
  - Operating covers ≥1.2× its next 4 weeks of cash out.
  - Payroll holds about one cycle.
  - Reserves follow RESERVE_FUNDING_RATE.
- **Seasonality:** monthly spend follows each property's occupancy and season.

**4d. Congruence: every figure ties, everywhere.** __tests__/numbers.test.ts checks these invariants, all within a cent:
1. Totals equal the sum of their parts.
2. The same figure shows the same value on every screen.
3. Statement math holds.
4. Cash out agrees across Overview, Payments Out, the by-property totals and Upcoming.
5. Counts match their lists.
6. Agent metrics match the follow-up records.

NUMBERS.md includes a before/after table of the headline figures.

### 5. Frosted: a little more see-through
| Surface | Before | After |
| --- | ---: | ---: |
| Canvas on color wallpapers | 0.40 | 0.30 |
| Canvas on morning/day photos | 0.78 | 0.62 |
| Canvas on dusk/night/graphite | 0.86 | 0.72 |
| `.info-surface` | 0.58 | 0.46 |
| Tables and forms | 0.94 | 0.90 |
| Top bar | 0.6 | 0.5 |

Text stays at ≥4.5:1 on every wallpaper; the secondary and tertiary greys are darkened where needed, and the contrast checks are re-run. Solid mode is unchanged.

### 6. Tests and QA
- **Tests:**
  - statement dates
  - FlexPay on a statement
  - the by-property totals tying to the tiles
  - leniency and urgency bounds
  - no remaining USALI coding or invoice capture references
  - the numbers invariants
  - frosted contrast
- **Playwright:** at 1288×648 and 1920×1080, in Solid and Frosted, saved to design/screenshots/update-5/. The shots cover:
  - Payments Out, with the by-property table expanded and collapsed
  - Make a Payment, with ACH and with FlexPay
  - Agents
  - Overview
  - Card › Statements and Rewards
- Keep lint, test and build green, and update the README.

### 7. Hand the code to Samarth's repo (samarthpa/Atmos)
Only after sections 1–6 are pushed, the preview builds, and lint, test and build pass.

samarthpa/Atmos is public and already holds Samarth's work: a research database (supabase/, scripts/, data/) and his live, Supabase-backed dashboard in apps/dashboard. Don't touch any of it.
1. Clone it fresh and create the branch `add-spend-dashboard` from its main.
2. Export this repo's `update-2` HEAD with `git archive` into `apps/spend-dashboard/`. Exclude:
   - design/screenshots/
   - design/photo-sources/
   - design/photos-held/
   - any .env* file
   - node_modules
   - .next
3. Change nothing outside apps/spend-dashboard/ except appending a short "Apps" section to the root README: what each app is, how to run the new one, and the Vercel root directory.
4. Inside apps/spend-dashboard, `npm ci`, lint, test and build must pass.
5. Scan the exported tree for secrets, tokens, keys and personal data. Stop and report if anything turns up.
6. Make one commit noting the source repo and commit SHA. Push the branch and open a pull request to main. Don't push to main and don't merge.
