-- Credit: FlexPay advances. Atmos pays the vendor in full; the hotel repays
-- amount + fee after 30 days (1.57% = 157 bps) or 60 days (3.15% = 315 bps).
-- The fee is computed on integer cents, rounded half-up, and checked here so
-- a bad fee can never be written. Repayments are spend.payments rows.

create table spend.flexpay_advances (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  seed_key text,
  invoice_id uuid not null references spend.invoices (id),
  property_id uuid references spend.properties (id),
  term_days integer not null check (term_days in (30, 60)),
  rate_bps integer not null check (rate_bps > 0 and rate_bps < 10000),
  amount_cents bigint not null check (amount_cents > 0),
  fee_cents bigint not null,
  total_repay_cents bigint not null,
  vendor_paid_on date not null,
  repay_on date not null,
  approved_by uuid references spend.members (id),
  approved_at timestamptz not null default now(),
  supersedes_id uuid references spend.flexpay_advances (id),
  check (fee_cents = (amount_cents * rate_bps + 5000) / 10000),
  check (total_repay_cents = amount_cents + fee_cents),
  check (repay_on >= vendor_paid_on + term_days),
  unique (company_id, seed_key)
);

create trigger flexpay_advances_append_only before update or delete on spend.flexpay_advances for each row execute function spend.forbid_update_delete();
create trigger flexpay_advances_no_truncate before truncate on spend.flexpay_advances for each statement execute function spend.forbid_truncate();

alter table spend.flexpay_advances enable row level security;

create policy flexpay_advances_select on spend.flexpay_advances for select to authenticated
  using (spend.can_see_property(company_id, property_id));
