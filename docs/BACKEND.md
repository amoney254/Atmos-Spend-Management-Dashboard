# Atmos backend (phases 1 and 2)

Phase 1 adds sign-in, the database schema and a data layer behind the existing
dashboard. The UI and design are unchanged. With no configuration the app
still runs exactly as before on the in-memory demo data.

## Decisions (phase 2, confirmed by Samarth 2026-11-28)

1. **Sign-up is invite-only.** Kept as built: an admin invites people
   (`spend.invite_member`), and the person's first sign-in with that email
   links the auth user (`spend.claim_invites()`). There is no self-serve
   sign-up page, and the email-link login never creates accounts
   (`shouldCreateUser: false`).
2. **A company has many members.** Nothing assumes one member per company. An
   admin invites any number of people, each with their own role, property
   scope (all properties, one, or several) and approval limit. **Settings ›
   Members** (and Team) lists every member, invited ones included. RLS gives
   each member their own slice: a group admin sees everything, a Midtown GM
   sees only Midtown (plus invoices allocated to it), a member scoped to two
   properties sees both. `__tests__/db-members.test.ts` covers this with six
   members in one company; `__tests__/db-rls.test.ts` covers the 18 seeded
   Hotelify members.
   - **One company per user, for now.** There is no company switcher.
     `claim_invites()` only claims invites in the company the user already
     belongs to (or, for a new user, the company with the oldest pending
     invite); invites from another company stay pending
     (`20261128000900_spend_one_company_per_user.sql`). This may change: to
     allow several companies, drop that company pick and add a switcher that
     chooses among `my_memberships()` (the app currently uses the first one).

## Phase 2 at a glance

- **Signed-in user everywhere.** `CURRENT_USER_ID` is gone from screens.
  `lib/auth/viewer-context.ts#resolveViewer` picks the viewer: the demo's
  Amanda Yeung in seed mode (so the demo looks identical), the signed-in
  member in supabase mode. Client code reads it with `useViewer()` /
  `useCurrentUser()` / `useVisibleProperties()`
  (`components/data/viewer-context.tsx`): greetings, avatar menu, "waiting on
  you", nav badges, approve buttons, bell, notes and history entries follow
  the real member, and a property-scoped GM's property picker, Properties
  list and URL scope only offer their properties (the data itself is already
  limited by RLS).
- **Invite flow** (Settings › Members and Team): `spend.invite_member` writes
  a pending member + `member.invited` audit entry;
  `spend.update_member_access` / `spend.set_member_status` write
  `member.access_changed` / `member.deactivated` / `member.reactivated`.
  Direct INSERT/UPDATE on `members` / `member_properties` is revoked, so these
  are the only way in. After the row is saved, `inviteMemberAction` sends the
  invite email with Supabase Auth's admin API **from server code only**
  (`lib/server/invite-email.ts`, `SUPABASE_SECRET_KEY`). With no key it still
  saves the pending row and the toast says the email wasn't sent; the person
  can sign in with Google or an email link and is linked on first sign-in.
- **Card area through repositories** (`CardRepository`, seed + supabase):
  cards, transactions (latest row of each `supersedes_id` chain), statements
  (paid = a settled statement payment in `payment_events`), cash back ledger.
  Freeze / unfreeze / close, monthly limit and per-charge cap, and Issue card
  (saved as a **card request**) go through `spend.set_card_status`,
  `spend.set_card_limit`, `spend.request_card`: each writes a
  `spend.card_events` row (append-only) and an audit entry. Direct UPDATE on
  `cards` is revoked. A cardholder may freeze (not unfreeze) their own card;
  unfreeze/close/limits need a card manager with MFA; freezing never needs
  MFA. Money rows are untouched; no card numbers are stored.
- **Expenses through repositories** (`ExpenseRepository`, seed + supabase):
  expenses, receipts inbox (+ `spend.receipt_matches`, append-only, newest
  wins), reimbursement batches (rows in `reimbursements` grouped by
  `batch_ref`), policies. Approve/reject via `spend.decide_expense`
  (approvers in scope, MFA, never your own expense); receipt upload via
  `uploadExpenseReceiptAction` → object storage → `spend.attach_expense_receipt`.
- **Receipt files** sit behind `lib/storage` (`ObjectStorage`: put / signedUrl
  / delete / exists): `createMemoryStorage()` for the demo and tests,
  `createSupabaseStorage(client, bucket)` for a private `receipts` bucket whose
  storage policies mirror the receipts RLS. `lib/server/storage.ts` is the only
  place that picks one; an S3 adapter needs just those four methods.
- **Migrations** (new files only; phase-1 files untouched):
  `20261128000100_spend_member_admin.sql`, `…0200_spend_card_actions.sql`,
  `…0300_spend_expense_actions.sql`, `…0400_spend_receipts_storage.sql`, plus
  `…0900_spend_one_company_per_user.sql` (see Decisions). RLS is on for every
  new table (`card_events`, `card_requests`, `receipt_matches`).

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
  email. Called after every sign-in. Since `20261129000100` it reads the
  email from `auth.users` and only when `email_confirmed_at` is set (the JWT
  claim alone is not trusted).
- `spend.decide_invoice(invoice, 'approved'|'sent_back', note, via)`: the only
  way to approve. Writes one `approvals` row and one audit entry, moves the
  invoice to `scheduled` after the last step or to `sent_back`.

Roles (`spend.roles`, seeded per company): Admin, CFO, Regional Controller and
AP Manager approve and pay; General Manager approves; AP Clerk and Department
Head draft; Viewer reads. `requires_mfa = can_approve or can_pay`, and
`my_memberships()` also reports `requires_mfa` for any role that manages
settings.

### Security fixes from the PR #2 review (`20261129000100_spend_security_fixes.sql`)

- **Settings need MFA and checked functions.** `members`, `member_properties`,
  `roles` and `approval_rules` have no direct INSERT/UPDATE for
  `authenticated`. Changes go through `spend.invite_member`,
  `update_member_access`, `set_member_status`, `update_role` and
  `save_approval_rule`, which all require a settings manager on an **aal2**
  session (`mfa_required` otherwise), block edits to your own access or your
  own role, keep admin grants (and `can_manage_settings`) admin-only, and
  write a semantic audit entry. `companies`, `properties`, `policies` and
  `usali_mappings` keep direct writes, now with `and spend.mfa_verified()` in
  the policy.
- **Invites need a confirmed email** (see `claim_invites()` above), and
  sign-up is off (see [Auth settings for the hosted
  project](#auth-settings-for-the-hosted-project)).
- **No self-approval.** `invoices_insert` requires `created_by =` the caller's
  member id, an empty `approval_chain` and round 1. `spend.submit_invoice()`
  computes the chain on the server from `approval_rules`
  (`spend.resolve_approval_chain`, a port of `resolveApprovalChain` in
  `lib/logic/approvals.ts`) and never includes the creator: a GM step falls
  back to the AP Manager when the GM created the invoice; other steps skip
  the creator. `decide_invoice` refuses the creator and anyone who already
  approved in the current round.
- **Resubmitting starts a new round** (`submit_invoice` on a `sent_back`
  invoice bumps `approval_round`), so earlier approvals don't skip steps. The
  round is bumped on resubmit rather than on send-back so the UI still shows
  the send-back note in the round it happened.
- Only roles with `can_create_invoices` add line items; indexes on every
  single-column foreign key in `spend`; `sync_log` can't be truncated.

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
  person signs in with that email and is linked by `claim_invites()`. See
  [Decisions](#decisions-phase-2-confirmed-by-samarth-2026-11-28): invite-only
  is confirmed, companies have many members, one company per user for now.
- Settings managers (`can_manage_settings`) must use MFA too: every settings
  write needs an aal2 session.

### Auth settings for the hosted project

`supabase/config.jsonc` only configures the local stack. Set these by hand
in the hosted project (Dashboard → Authentication) before real users sign in:

1. **Sign In / Providers → Allow new users to sign up: off**
   (`enable_signup: false` locally). Invites still work: the server uses the
   admin invite API (`lib/server/invite-email.ts`), which isn't affected.
2. **Email provider → Confirm email: on** (`enable_confirmations: true`
   locally). `claim_invites()` ignores users whose `email_confirmed_at` is
   null; accepting the invite link confirms the address.
3. If Google sign-in is enabled, keep sign-up off there too (the same switch
   covers OAuth): a Google account can only sign in once an invite created
   its user.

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
| `SUPABASE_SECRET_KEY` | server only, optional | secret (service-role) key. Used only by `lib/server/invite-email.ts` to send invite emails (and later by background jobs). Never `NEXT_PUBLIC_`, never commit. Without it invites are saved but not emailed |
| `SUPABASE_RECEIPTS_BUCKET` | server only, optional | Supabase Storage bucket for receipt files (default `receipts`, created by `…0400_spend_receipts_storage.sql`) |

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
   history but not in this repo. `db push` refuses that. Either apply the
   files in `supabase/migrations` in order through the SQL editor / `psql`, or record the old
   versions locally with `supabase migration repair` (history only; it does
   not touch the `atmos_*` tables). Decide with whoever owns the prototype.
4. `npx supabase db push --dry-run`, review, then `npx supabase db push`.
5. **Do not** run `supabase/seed/*.sql` on the hosted project
   (`02_local_auth_users.sql` creates demo logins). Create the real company,
   members and properties instead (SQL editor as `postgres`).
6. Regenerate types: `npx supabase gen types typescript --project-id
   acgqepvaxmjgecdflzlz --schema spend > lib/db/types.generated.ts`, diff
   against `lib/db/types.ts`, replace.
7. Set `NEXT_PUBLIC_DATA_SOURCE=supabase` in the deployment, and
   `SUPABASE_SECRET_KEY` (server env only) if invite emails should go out.
8. **Auth settings**: sign-up off, email confirmations on (see [Auth settings
   for the hosted project](#auth-settings-for-the-hosted-project)).
9. **Invite email template** (Authentication → Emails → *Invite user*):
   Supabase can't use PKCE for admin invites, so point the link at the app's
   callback with a token hash instead of `{{ .ConfirmationURL }}`:
   `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite&next=/overview`
   (the callback verifies it, sets the session and claims the invite).
10. Check Storage → `receipts` exists and is **private** (the migration
   creates it; skip if your project manages buckets elsewhere).

## What's real vs still seeded

Real when `NEXT_PUBLIC_DATA_SOURCE=supabase`:

- Sign-in (email/password, email link, Google, admin invite link), session
  refresh, protected routes, MFA enrollment/challenge, sign-out.
- **Viewer**: the signed-in member drives every "me" in the UI (phase 2).
- **Org**: company, properties and members through `OrgRepository` (members
  with app access only; cardholders on file are `app_access = false`).
  Invite, deactivate and reactivate save through `MemberAdminRepository`.
- **Invoices + Approvals**: all invoices the member can see (RLS) feed
  `useBills()`. Approve and Send back save through `decideInvoiceAction` →
  `spend.decide_invoice` and roll back with a toast if refused.
- **Card** (phase 2): cards, card transactions, statements and cash back
  load from the database into the card stores. Freeze/unfreeze, close,
  monthly limit, per-charge cap, Replace (close + request) and Issue card
  (request) save to the database.
- **Expenses** (phase 2): expenses, receipts inbox, reimbursement batches and
  policies load from the database. Approve/Reject, receipt upload (file to
  storage + receipts row) and receipt matching save to the database.

Still on the in-memory seed (lib/stores): payments/ledger, banking, FlexPay
loans, Sage sync and accounting, vendors (read from DB only for id mapping),
vendor requests, workflow rules, recurring bills and recurring expenses,
notifications, agents, connections, settings, cash-back tier requests
(rewards "Hotel operations" reviews), stipends set-up, per diems. Still
store-only edits: card transaction coding (receipt/memo/GL/property on a
charge), a card's allowed categories and virtual-card details (frequency,
owner, GL), policy text edits (policy editor), invoice drafts, coding, pay
method, cancel/retry, vendor admin, and **role changes** (the database
function and Server Function exist, but the UI has no "change role"
control yet).

Known limits:

- `lib/seed` is still in the client bundle and shows for a moment before the
  database data replaces it. Fine for demo data; remove before real data.
- Everything loads in one go per request (paged 1,000 rows at a time): ~9k
  card charges and ~3k invoices for the demo company. Move to per-screen
  queries with pagination as volume grows.
- Statement "due / overdue" and batch "paid / scheduled" use the app's clock
  (`lib/seed/now.ts#TODAY`), like every other screen.
- An issued card only appears once the issuer integration creates the
  `cards` row from the request (`card_requests.status = 'issued'`). Until then
  the UI says the card was requested.
- `PROPERTIES` in screens is still the static seed list (filtered to the
  viewer's scope); `listProperties()` is ready for when screens switch to it.
- The proxy calls `my_memberships()` on each request for `aal1` sessions
  without a factor. A Supabase custom access-token hook could put the role in
  the JWT instead.

## Defaults (phase 2)

Built so each is easy to change; 3 and 4 still need an answer:

1. **Invite-only sign-up** — confirmed (see Decisions). To open it up later:
   allow `shouldCreateUser` in `lib/auth/supabase-provider.ts` and add a
   self-serve path in SQL.
2. **One company per user, no switcher** — confirmed for now (see
   Decisions). To change: drop the company pick in `claim_invites()` and
   choose among `my_memberships()`.
3. **The server decides the approval chain** (`spend.submit_invoice()`,
   since `20261129000100`). The UI still previews and, in seed mode, applies
   the chain with `chainForBill` in `lib/stores/billpay-store.ts`; submitting
   in supabase mode isn't wired to `submit_invoice` yet (submission is still
   store-only). Both resolvers exclude the creator and repeat approvers. SQL uses live role
   capabilities; the demo uses default approving roles. Over-limit steps are
   skipped under the routing policy below.
4. **Cash back shows 2% in the UI.** Rates are stored per transaction
   (`card_transactions.cashback_rate_bps`) and the UI reads them from data;
   the rule lives in `lib/config/rewards.ts`. AK's rule (2.2% hotel operating
   spend / 1% other) is a one-line change there
   (`SUPPLIES_FNB_CASH_BACK_RATE = 0.022`) plus the issuer writing 220 bps.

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
4. **Receipts storage:** done behind `lib/storage` (Supabase Storage). For S3,
   add an adapter with the same four methods and pick it in
   `lib/server/storage.ts`.
5. Move the remaining stores to repositories area by area (payments,
   accounting, credit, vendors, workflows); drop `lib/seed` from the client
   bundle.
6. Wire the UI's submit/resubmit to `spend.submit_invoice()` and the
   Workflows editor to `spend.save_approval_rule()` (the SQL is done).
7. SSO (SAML) for larger customers.

## Approval routing: skip over-limit steps (PR #5)

`20261130150538_skip_over_limit_approvers.sql` adds server-owned routing at
submission and each decision, and repairs existing pending chains on migration.
Amounts stay bigint cents. Limits are inclusive; null means unlimited and zero
allows only zero. The shared `lib/logic/approval-rules.ts` mirrors this in demo
routing and decisions, converting UI dollars to integer cents before comparison.

Every over-limit step stays in the chain and gets an append-only `approvals`
row with `decision = skipped`, `note = over_limit`, plus an
`invoice.approval_skipped` audit event. The next sufficient person becomes
current; remaining sufficient steps still require approval. Skips are terminal
for that round, even if a limit later increases. Existing decisions are retained;
resubmission starts a new round. The detail timeline and approval-stack tooltip
say “Skipped, over limit”.

If the whole chain is skipped (or empty), routing appends the first eligible
Admin, ordered by creation time then ID in SQL (demo member order in TS).
There is no distinct owner role. The Admin must be active, have app access,
permission to approve, property scope and a sufficient limit, and cannot be the
creator or already in the chain. Escalation is audited. Without such an Admin,
the invoice remains `needs_approval`, with `details.approvalRoutingIssue =
needs_rule_change` and an `invoice.approval_rule_change_required` audit entry.
It is never scheduled without an actual approval. A settings administrator must
correct the rules/authority; this change does not add a UI for restarting a
blocked round. A controlled resubmission/repair is needed for those invoices.

The approvals decision column becomes checked text to support system skips in
one transactional migration, including the pending-chain repair. The public
`decide_invoice` input remains the two-value enum, so clients cannot submit a
skip. The internal routing function is revoked from public/anon/authenticated;
existing role, scope, MFA, creator and repeat-approval checks remain in the RPC.
No hosted database was accessed or migrated for this change.
