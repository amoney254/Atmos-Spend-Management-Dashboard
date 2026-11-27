# Atmos backend (phase 1)

Phase 1 adds sign-in, the database schema and a data layer behind the existing
dashboard. The UI and design are unchanged. With no configuration the app
still runs exactly as before on the in-memory demo data.

## Architecture

```
Browser ── proxy.ts (session refresh, /login + MFA gate; UX only)
   │
   ├─ Server Components ── components/data/data-boundary.tsx
   │                         └─ lib/server/repositories.ts ─┐
   ├─ Server Functions ──── app/actions/invoices.ts ─────────┤
   │                        lib/auth/actions.ts (sign-in)    │
   └─ Route Handler ─────── app/auth/callback (OAuth/links)  │
                                                             ▼
                         lib/repositories  (interfaces, types.ts)
                           ├─ seed/      in-memory, lib/seed   (default)
                           └─ supabase/  PostgREST as the signed-in user
                                             │  lib/db/mappers.ts (cents ⇄ dollars)
                                             ▼
                         Postgres (Supabase), schema `spend`, RLS on every table
```

- **Auth lives behind `lib/auth`.** `lib/auth/provider.ts` is the interface;
  `lib/auth/supabase-provider.ts` is the only Supabase-specific adapter, and
  `lib/auth/server.ts#getAuthProvider` is the only place that picks it. Pure
  rules (MFA step, safe redirects, public paths) are in `lib/auth/policy.ts`.
- **Server logic is plain TypeScript** (Server Functions, a Route Handler and
  `lib/server`), not Supabase edge functions.
- **The proxy is not the security boundary.** Every Server Function calls
  `requireViewer()`, every query runs as the user under RLS, and
  `spend.decide_invoice` re-checks scope, role, MFA, turn and limit in SQL.
- **Clients:** `lib/supabase/client.ts` (browser), `lib/supabase/server.ts`
  (per request, cookies via `next/headers`), `lib/supabase/proxy.ts`
  (`updateSession`, used by `proxy.ts`; Next 16 renamed middleware to proxy).
  All use the publishable key. `createSupabaseServiceClient` (secret key,
  bypasses RLS) exists for future background jobs only and is unused.

## Database (`supabase/migrations`)

Everything is in a dedicated **`spend` schema**, so nothing collides with the
older prototype's `public.atmos_*` tables or the private `research` schema in
the same project. Nothing in those is dropped or altered.

| Area | Tables |
| --- | --- |
| Org | `companies`, `roles`, `members`, `member_properties`, `properties`, `departments` |
| Card | `cards`, `card_transactions`, `statements`, `cashback` |
| BillPay | `vendors`, `invoices`, `invoice_line_items`, `approval_rules`, `approvals`, `payments`, `payment_events` |
| Expenses | `policies`, `expenses`, `receipts`, `reimbursements` |
| Accounting | `gl_accounts`, `usali_mappings`, `journal_lines`, `sync_log` |
| Credit | `flexpay_advances` |
| Cross-cutting | `audit_log` |

Rules the schema enforces:

- **Tenancy:** every row has `company_id`; RLS is on for every table. Helpers
  (`spend.my_company_ids()`, `my_member_id()`, `my_role()`,
  `my_property_ids()`, `can_see_property()`, `can_manage_settings()`,
  `mfa_verified()`) are `SECURITY DEFINER` with a pinned `search_path`.
- **Property scope:** members with `all_properties = false` see only rows for
  properties in `member_properties` (a Midtown GM sees Midtown invoices, plus
  invoices allocated across Midtown). Group-level rows (no property) such as
  statements, cash back and the audit log need `all_properties`. Teammates
  are visible company-wide because approval chains name them.
- **Money is `bigint` cents** (`*_cents`); rates are basis points
  (`*_rate_bps`). `lib/db/cents.ts` converts at the boundary.
- **Append-only money:** `card_transactions`, `statements`, `cashback`,
  `invoice_line_items`, `approvals`, `payments`, `payment_events`,
  `reimbursements`, `journal_lines`, `sync_log`, `flexpay_advances`,
  `receipts` and `audit_log` have triggers that reject UPDATE/DELETE/TRUNCATE
  for every role, including `service_role` and the owner. `authenticated` also
  has no UPDATE/DELETE grant. Corrections are new rows (`supersedes_id`,
  `reverses_id`; payment status lives in `payment_events`).
- **Invoices and expenses:** amounts, currency and creator are frozen by
  trigger; workflow columns (status, coding, pay date) can change and every
  change is written to `audit_log`. No deletes: void instead.
- **No card or bank numbers:** `last4` (CHECK `^[0-9]{4}$`), issuer tokens and
  payments-partner recipient ids only.
- **Checks:** `total = subtotal + tax`; FlexPay `fee_cents = (amount × bps +
  5000) / 10000` (half-up, same as the UI) and `total_repay = amount + fee`;
  statements end on the last day of the month and are due 21 days later.
- **Audit:** `spend.audit_row()` logs insert/update/delete on mutable tables
  (changed columns only) with `auth.uid()`; `decide_invoice` adds a semantic
  `invoice.approved` / `invoice.sent_back` entry with member, AAL, note and via.

App-facing functions (`20261127000800_spend_api.sql`):

- `spend.my_memberships()`: role, property codes, approval limit and
  `requires_mfa` for the signed-in user.
- `spend.claim_invites()`: links invited `members` rows to the user with that
  verified email. Called after every sign-in.
- `spend.decide_invoice(invoice, 'approved'|'sent_back', note, via)`: the only
  way to approve. Writes one `approvals` row and one audit entry, moves the
  invoice to `scheduled` after the last step or to `sent_back`.

Roles (`spend.roles`, seeded per company): Admin, CFO, Regional Controller and
AP Manager approve and pay; General Manager approves; AP Clerk and Department
Head draft; Viewer reads. `requires_mfa = can_approve or can_pay`.

## Auth

- Email + password, email sign-in link (invite-only: `shouldCreateUser:
  false`), and **Continue with Google**. OAuth and email links return to
  `/auth/callback`, which exchanges the code and continues to `?next=` (only
  same-origin paths are accepted).
- **MFA:** roles that approve or pay must enroll TOTP on first sign-in
  (`/login/mfa` shows a QR code) and verify a code every session. Anyone who
  has enrolled is always challenged. `decide_invoice` refuses approvals from
  an `aal1` session for those roles, so skipping the UI doesn't help.
- Sign-out is the existing **Sign out** item in the avatar menu (it signs out
  for real when auth is on; the demo toast remains in seed mode).
- No self-sign-up: an admin adds a `members` row (status `invited`); the
  person signs in with that email and is linked by `claim_invites()`.

### Google OAuth setup (needs a human)

1. Google Cloud Console → APIs & Services → **OAuth consent screen**: app
   name "Atmos", support email, authorized domains `supabase.co` and the
   production domain, scopes `openid`, `email`, `profile`. Use *Internal* if
   everyone is on one Google Workspace; otherwise *External* and publish it.
2. Credentials → **Create credentials → OAuth client ID → Web application**.
   - Authorized JavaScript origins: `http://localhost:3000`,
     `https://<production-domain>`
   - Authorized redirect URIs (these point at Supabase, not the app):
     - hosted: `https://acgqepvaxmjgecdflzlz.supabase.co/auth/v1/callback`
     - local stack: `http://127.0.0.1:54321/auth/v1/callback`
3. Supabase dashboard → Authentication → **Sign In / Providers → Google**:
   enable, paste the client ID and secret, save.
4. Supabase dashboard → Authentication → **URL Configuration**:
   - Site URL: `https://<production-domain>`
   - Redirect URLs: `http://localhost:3000/auth/callback`,
     `https://<production-domain>/auth/callback` (add preview URLs, e.g.
     `https://*-<team>.vercel.app/auth/callback`, if you use them)
5. Local stack only: put `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and
   `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` in `supabase/.env` (gitignored) and
   set `auth.external.google.enabled` to `true` in `supabase/config.jsonc`.

Also in the hosted dashboard: Authentication → **Multi-Factor** → make sure
TOTP (App Authenticator) is enabled (it's free; phone MFA is the paid one).

## Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_DATA_SOURCE` | `.env.local` | `seed` (default) or `supabase` |
| `NEXT_PUBLIC_AUTH_REQUIRED` | `.env.local` | force sign-in in seed mode (always on with `supabase`) |
| `NEXT_PUBLIC_SUPABASE_URL` | `.env.local` | project URL (browser-safe) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `.env.local` | publishable key (browser-safe) |
| `NEXT_PUBLIC_SITE_URL` | optional | origin for OAuth/email redirects (defaults to the request host) |
| `SUPABASE_SECRET_KEY` | server only, optional | service-role key for future background jobs. Never `NEXT_PUBLIC_`, never commit |

`.env.example` has placeholders. `.env.local` (gitignored) currently points at
project `acgqepvaxmjgecdflzlz` with `NEXT_PUBLIC_DATA_SOURCE=seed`, because the
`spend` migrations are not applied there yet.

## Running locally

Demo mode (no database, no sign-in): `npm run dev`, as before.

With a local Supabase stack (Docker required):

```bash
npm run db:start                 # generates supabase/seed/*.sql from lib/seed, then `supabase start`
npx supabase status              # copy API URL + publishable key into .env.local
# .env.local: NEXT_PUBLIC_DATA_SOURCE=supabase, NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321, ...KEY=...
npm run dev
```

`npm run db:reset` regenerates the seed and rebuilds the DB. The seed loads
one company (Hotelify Group: 18 members, 12 properties, 141 vendors, 3,136
invoices with line items and approvals, 36 GL accounts, workflow rules) so the
screens look the same, and creates local-only sign-ins (password
`atmos-local-demo`): `amanda.yeung@hotelify.com` (Regional Controller, all
properties, MFA), `dana.whitfield@hotelify.com` (Midtown GM, MFA),
`jordan.okafor@hotelify.com` (AP Clerk), `nina.brooks@hotelify.com` (Viewer).
The generated SQL is ~7 MB and gitignored.

Tests: `npm test`. `__tests__/db-rls.test.ts` runs every migration plus the
seed in **PGlite** (Postgres 17 in WASM, no Docker) with a small shim for
Supabase's `auth.uid()`/`auth.jwt()` and roles (`supabase/tests/supabase-shim.sql`;
never apply that to Supabase).

## Applying migrations to the hosted project (later, by a human)

Not done in phase 1. When ready:

1. Back up / branch the project. Dashboard → Settings → **Data API → Exposed
   schemas**: add `spend` (otherwise PostgREST returns 404 for it).
2. `npx supabase link --project-ref acgqepvaxmjgecdflzlz`
3. `npx supabase migration list` — the older prototype applied its own
   migrations to this project, so its versions are probably in the remote
   history but not in this repo. `db push` refuses that. Either apply these
   eight files in order through the SQL editor / `psql`, or record the old
   versions locally with `supabase migration repair` (history only; it does
   not touch the `atmos_*` tables). Decide with whoever owns the prototype.
4. `npx supabase db push --dry-run`, review, then `npx supabase db push`.
5. **Do not** run `supabase/seed/*.sql` on the hosted project
   (`02_local_auth_users.sql` creates demo logins). Create the real company,
   members and properties instead (SQL editor as `postgres`).
6. Regenerate types: `npx supabase gen types typescript --project-id
   acgqepvaxmjgecdflzlz --schema spend > lib/db/types.generated.ts`, diff
   against `lib/db/types.ts`, replace.
7. Set `NEXT_PUBLIC_DATA_SOURCE=supabase` in the deployment.

## What's real vs still seeded

Real when `NEXT_PUBLIC_DATA_SOURCE=supabase`:

- Sign-in (email/password, email link, Google), session refresh, protected
  routes, MFA enrollment/challenge, sign-out.
- **Org**: company, properties and members through `OrgRepository`. Members
  feed `useUsers()`; the top bar shows the signed-in member and company.
- **Invoices + Approvals**: all invoices the member can see (RLS) feed
  `useBills()`, so Overview, Invoices for Approval, Payments Out, Properties
  and invoice pages show database invoices. Approve and Send back (approval
  modal, invoice page, Teams/Slack preview) save through
  `decideInvoiceAction` → `spend.decide_invoice`; the UI updates right away
  and rolls back with a toast if the database refuses (MFA, not your turn,
  over limit).

Still on the in-memory seed (lib/stores): cards, card transactions,
statements, rewards, expenses, receipts, reimbursements, payments/ledger,
banking, FlexPay loans, Sage sync and accounting, vendors (read from DB only
for id mapping), vendor requests, workflow rules, recurring bills,
notifications, agents, connections, settings. Drafts, coding changes, pay
method changes, cancel/retry, vendor and user admin still change only the
in-memory store.

Known phase-1 limits:

- The UI's "me" (`CURRENT_USER_ID`) is still the demo's Amanda in most
  screens. The database enforces the real viewer, so a GM sees and can decide
  only their own invoices, but "waiting on you" filters and approve buttons
  follow Amanda. Next: replace `CURRENT_USER_ID` with `useViewer()`.
- `lib/seed` is still in the client bundle and shows for a moment before the
  database data replaces it. Fine for demo data; remove before real data.
- Invoices load in one go (paged 1,000 rows at a time). Move to per-screen
  queries with pagination as volume grows.
- `PROPERTIES` in screens is still the static seed list; the DB copy is the
  same data. `listProperties()` is ready for when screens switch to it.
- The proxy calls `my_memberships()` on each request for `aal1` sessions
  without a factor. A Supabase custom access-token hook could put the role in
  the JWT instead.

## Domain notes

- Cash back per AK: **2.2%** on hotel operating spend, **1%** on other spend.
  The UI still says 2% for supplies/F&B (`lib/config/rewards.ts`); not
  changed in this phase. The DB stores the rate per transaction in bps.
- Statements close on the last day of the month and are due 21 days later
  (CHECK constraints on `spend.statements`).
- FlexPay: 30 days at 1.57% (157 bps), 60 days at 3.15% (315 bps).
- Invoice payments: ACH, wire, check, FlexPay (`spend.payment_method`); the
  UI's rails map onto these (`lib/db/mappers.ts#paymentToDb`).
- USALI coding (`usali_mappings`) and invoice capture are fixed rules, not
  agents.

## Next steps

1. **Cards / issuer:** issuer webhooks → `card_transactions` (append-only,
   `supersedes_id` for clears/reversals), statements at month end, cash back
   at 220/100 bps; tokens and last4 only.
2. **Bank feeds / payments partner:** `payments` + `payment_events` from the
   partner; vendor bank accounts tokenized at the partner
   (`payments_partner_recipient_id`).
3. **Sage Intacct:** pull GL accounts/locations/vendors into `gl_accounts`,
   post `journal_lines`, record runs in `sync_log`.
4. **Receipts storage:** S3-compatible interface (`storage_key` on
   `receipts`); Supabase Storage or S3 behind it.
5. Move the remaining stores to repositories area by area; replace
   `CURRENT_USER_ID` with the viewer; drop `lib/seed` from the client bundle.
6. Submit/resubmit invoices through SQL functions that compute the approval
   chain server-side from `approval_rules`.
7. SSO (SAML) for larger customers.
