# Numbers audit (Update 5 §4)

This audit sizes Hotelify from its own revenue, sets targets for every headline figure, and lists the invariants that `__tests__/numbers.test.ts` enforces. Hotelify and all of its data are fictional.

To regenerate the figures, run `NUMBERS_OUT=numbers-report.json npx vitest run scripts/numbers-report.test.ts`. It writes the headline figures to JSON.

## 1. Benchmark: Nitra

| | |
| --- | --- |
| Annual card volume | ~$1B across 700+ clinics |
| Card volume per clinic | ~$1.43M a year (~$119k a month) |
| Revenue | ~$29M on that volume, ~2.9% of volume (~$41k per clinic a year) |
| Public ARR, Dec 2025 | $33M, ~3.3% of volume |

## 2. Hotelify's size, from the demo data

Total revenue is computed from `lib/seed/revenue.ts` as rooms × occupancy × revenue per occupied room by brand. The revenue per occupied room is Grand $395, Select $290 and Express $205.

| Property | Brand | Rooms | Avg occupancy, Jan–Oct 2026 | Annual revenue |
| --- | --- | ---: | ---: | ---: |
| Midtown (NYC-MID) | Grand | 412 | 81.7% | $48.5M |
| Harbourside (BOS-HBR) | Select | 286 | 85.4% | $25.9M |
| King Street (CHS-KNG) | Select | 164 | 84.1% | $14.6M |
| Resort Bay (MIA-RBY) | Grand | 448 | 83.2% | $53.7M |
| The Gulch (NSH-GUL) | Express | 198 | 78.0% | $11.5M |
| Airport (ORD-APT) | Express | 214 | 79.1% | $12.7M |
| Congress Avenue (AUS-CON) | Select | 232 | 82.7% | $20.3M |
| LoDo (DEN-LDO) | Express | 176 | 83.8% | $11.0M |
| Union Square (SFO-UNS) | Grand | 356 | 87.0% | $44.7M |
| Downtown LA (LAX-DTN) | Select | 268 | 75.4% | $21.4M |
| Gaslamp (SAN-GAS) | Express | 190 | 82.9% | $11.8M |
| Pike Place (SEA-PKE) | Select | 224 | 79.3% | $18.8M |
| **Group** | | **3,168** | | **≈ $295M** (≈ $24.6M a hotel) |

The brief expected about $268M, which corresponds to roughly 75% occupancy. The seed's January–October occupancy averages about 82%, so revenue comes out at about $295M. All the targets below scale from the seed's own figure. (The occupancy shown above is from before §4c's seasonality change, which moves monthly values but keeps each property's October typical.)

### Working assumptions

These are assumptions, not data.

- **Non-payroll operating spend** is 25–30% of total revenue. The demo uses **26%**, which gives these budgets per occupied room:

  | Brand | Budget per occupied room |
  | --- | ---: |
  | Grand | ≈ $103 |
  | Select | ≈ $75 |
  | Express | ≈ $53 |

  All three fall inside the brief's ranges (Grand $95–110, Select $70–80, Express $45–55).

- **USALI mix** of that spend:

  | Department | Grand and Select | Express (limited F&B) |
  | --- | ---: | ---: |
  | F&B | 37.5% | 10% |
  | Rooms | 15% | 30% |
  | Utilities | 12% | 18% |
  | POM | 10% | 14% |
  | A&G | 12% | 14% |
  | S&M | 8% | 9% |
  | ITS | 4% | 5% |
  | Non-operating | 1.5% | 0% |

- **Card share** is 15–20% of non-payroll spend. It covers point-of-sale purchases, software, advertising, T&E and small operating supplies. Supplier invoices go by ACH or wire only.

  | Department | Share on the card |
  | --- | ---: |
  | F&B | 20% |
  | Rooms | 18% (Express 25%) |
  | POM | 30% |
  | A&G | 15% |
  | S&M | 20% |
  | ITS | 25% |
  | Utilities and non-operating | 0% |

  That gives about 17–18% on the card overall. The rest, about 82%, arrives as invoices.

### Targets

| Figure | Target | Basis |
| --- | --- | --- |
| Card spend | ≈ $70–110k a hotel a month; ≈ $1.0–1.2M for the portfolio | 26% × ~17.5% of revenue |
| Invoices | ≈ $4.5–5.5M a month for the portfolio | 26% × ~82.5% of revenue |
| Card versus a Nitra clinic | ≈ 0.6–0.9× | ~$119k a clinic a month |
| Value to ΛTMOS at Nitra's ~2.9% | ≈ $350–420k a year (≈ 8–10 Nitra clinics) | Internal sizing only; not shown in the customer dashboard |
| Cost per occupied room | Within ±10% of each property's budget | `budgetCostPerOccupiedRoom` |

## 3. Realism rules

| Area | Rule |
| --- | --- |
| Card records | Average ticket $250–600 with a long tail, so roughly 2,000–3,500 charges a month across the portfolio. The 90-day window is fully detailed; earlier months are monthly totals. |
| Invoice records | About 60–100 per hotel a month, mostly $500–15k. Utilities and food distributors are larger. August 1 onward is fully detailed; earlier months are monthly totals. |
| Vendors | Utilities are local, one electric and gas utility per city. Food distributors and software vendors can be national. |
| Approval queue | About 20–40 invoices across the group: mostly small, with a few utility or large-supplier invoices. Each follows the approval limits. |
| Card limit | **$3M** (≈ 1.0% of annual revenue, underwritten on revenue). With up to 52 days of float, the balance can reach ~1.7× monthly card spend. Utilization at statement close is 35–65%. Property sub-limits follow revenue share and sum to no more than the group limit. |
| FlexPay limit | Sized so outstanding FlexPay sits at 30–60% of the limit. Fees are exactly 1.57% (30 days) or 3.15% (60 days) of the financed amount. |
| Cash back | Each transaction earns its tier on its own amount; no rate is shown. 70–80% of card spend is in the hotel-operations tier (F&B, rooms supplies, MRO supplies), so the blended result is near 1.8%. Year to date equals the sum of the months. |
| Bank balances | Each Operating account covers at least 1.2× its next 4 weeks of cash out. Payroll accounts hold about one biweekly payroll run. Reserves follow `RESERVE_FUNDING_RATE`. |
| Seasonality | Monthly spend follows each property's occupancy, and occupancy follows its market: Miami Beach peaks in winter; Seattle, Boston, Chicago, Denver and San Francisco in summer; Charleston, Nashville and Austin in spring and fall; New York in the fall and December. |

## 4. Invariants (enforced in `__tests__/numbers.test.ts`, within a cent)

1. **Totals equal the sum of their parts.** This holds for:
   - properties → group
   - departments → total
   - card + invoices → all spend
   - days → weeks → months
   - transactions → statements → year to date
2. **The same figure shows the same value on every screen:** Overview, the section pages, Statements, Rewards, Credit and Payments.
3. **Statement math.**
   - Card balance = posted + pending.
   - Available = limit − balance.
   - The September statement amount = September card spend.
   - Autopay amount and date follow the statement rules (`lib/logic/statement-dates.ts`).
4. **Cash out agrees everywhere.** The Overview "Cash out, by week", the Payments Out tiles, the weekly chart, the by-property totals and Upcoming all agree.
5. **Counts agree with their lists.** Counts in "Needs you", "ΛTMOS is on it", sub-nav badges and page headers match the underlying lists.
6. **Agent metrics match the follow-up records:** receipts collected, being collected, and median time.

## 5. Before and after

Before is the Update 4 data; after is this update.

| Figure | Before | After |
| --- | ---: | ---: |
| Card spend, last 30 days | $244k | $1.08M |
| Card spend, September | $258k | $1.13M |
| Card spend per hotel a month (September) | $21k | $94k |
| Card charges, September | 313 | 3,114 |
| Average card ticket | $824 | $363 |
| Invoices, last 30 days (operating) | $1.08M | $5.61M |
| Invoices, September (operating) | $2.49M (incl. capex) | $5.20M |
| Invoices per hotel a month (September) | 17 | 97 |
| Invoice records (Aug 1 – Oct 19) | 345 | 3,136 |
| Invoices waiting on approval | 20 | 35 |
| Card limit | $500k | $3.00M |
| September statement | $258k | $1.13M |
| Utilization at September close | 52% | 38% |
| September statement due | 2026-10-16 | 2026-10-21 (autopay Oct 18) |
| October statement due | 2026-11-16 | 2026-11-21 |
| FlexPay limit | $1.00M | $2.50M |
| FlexPay outstanding | $519k (51.9%) | $1.05M (42.2%) |
| Blended cash back (September) | 1.59% | 1.72% |
| Operating balances, total | $6.27M | $5.81M |
| Cash out next 4 weeks | — | $3.33M |
| Lowest Operating coverage of next-4-week cash out | not checked | 1.38× |
| Payroll per biweekly run, all hotels | headcount × $1,150 | $3.07M |
| Top vendor | City Power and Light (Midtown's utility) | Sysco (national food distributor) |

Top vendors after, last 30 days: Sysco $1.01M, US Foods $482k, Uline $168k, Lather and Co. Amenities $167k, Allied Universal $156k, City Power and Light $144k. Before, Golden Gate Power and Gas billed all three California hotels; now every utility bills only the hotels in its own city.
