-- Card: cards, card_transactions, statements, cashback.
-- The issuer holds card numbers. We keep last4 and the issuer's token only.
--
-- Domain notes (from AK):
--   * statements close on the last day of the month and are due 21 days later
--   * cash back is 2.2% (220 bps) on hotel operating spend and 1% (100 bps) on
--     other spend. The UI seed still says 2%; rates live on each row so the
--     rule can change without a migration.

create type spend.card_type as enum ('physical', 'virtual_recurring', 'virtual_single_use');
create type spend.card_status as enum ('active', 'frozen', 'closed', 'locked');
create type spend.card_txn_status as enum ('pending', 'cleared', 'declined', 'reversed');

create table spend.cards (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  seed_key text,
  property_id uuid references spend.properties (id),       -- null = Group (shared) card
  cardholder_member_id uuid references spend.members (id),
  type spend.card_type not null,
  nickname text not null default '',
  last4 char(4) not null check (last4 ~ '^[0-9]{4}$'),
  issuer_card_token text,                                    -- issuer reference; never the PAN
  monthly_limit_cents bigint not null check (monthly_limit_cents >= 0),
  per_charge_cap_cents bigint check (per_charge_cap_cents is null or per_charge_cap_cents >= 0),
  allowed_categories text[] not null default '{}',
  default_gl_account_code text,
  status spend.card_status not null default 'active',
  issued_on date not null,
  expiry text check (expiry is null or expiry ~ '^[0-9]{2}/[0-9]{2}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, seed_key)
);

-- One row per issuer event. Status changes (pending -> cleared, reversals)
-- arrive as new rows that point at the row they supersede.
create table spend.card_transactions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  seed_key text,
  card_id uuid not null references spend.cards (id),
  property_id uuid references spend.properties (id),        -- null = Group charge
  allocated_property_ids uuid[] not null default '{}',
  issuer_txn_id text,
  supersedes_id uuid references spend.card_transactions (id),
  merchant text not null,
  mcc char(4) not null,
  category text not null default '',
  department spend.usali_department not null,
  gl_account_code text,
  amount_cents bigint not null,                              -- negative for refunds/reversals
  occurred_at timestamptz not null,
  status spend.card_txn_status not null,
  decline_reason text,
  cashback_rate_bps integer not null default 0 check (cashback_rate_bps between 0 and 1000),
  cashback_cents bigint not null default 0,
  memo text,
  created_at timestamptz not null default now(),
  unique (company_id, seed_key)
);
create index card_transactions_company_time_idx on spend.card_transactions (company_id, occurred_at desc);
create index card_transactions_card_idx on spend.card_transactions (card_id);

-- Closed statements. Payment status is derived from spend.payments.
create table spend.statements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  seed_key text,
  period_start date not null,
  period_end date not null,
  due_date date not null,
  balance_cents bigint not null,
  cashback_cents bigint not null default 0,
  closed_at timestamptz not null default now(),
  supersedes_id uuid references spend.statements (id),
  check (period_start = date_trunc('month', period_end)::date),
  check (period_end = (date_trunc('month', period_end) + interval '1 month - 1 day')::date),
  check (due_date = period_end + 21),
  unique (company_id, seed_key)
);

-- Cash back ledger: earned per transaction or statement, redeemed as a credit.
create table spend.cashback (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  kind text not null check (kind in ('earned', 'redeemed', 'adjustment')),
  card_transaction_id uuid references spend.card_transactions (id),
  statement_id uuid references spend.statements (id),
  rate_bps integer check (rate_bps is null or rate_bps between 0 and 1000),
  amount_cents bigint not null,
  entry_date date not null,
  note text,
  created_at timestamptz not null default now()
);

-- Append-only money tables.
create trigger card_transactions_append_only before update or delete on spend.card_transactions for each row execute function spend.forbid_update_delete();
create trigger statements_append_only before update or delete on spend.statements for each row execute function spend.forbid_update_delete();
create trigger cashback_append_only before update or delete on spend.cashback for each row execute function spend.forbid_update_delete();
create trigger card_transactions_no_truncate before truncate on spend.card_transactions for each statement execute function spend.forbid_truncate();
create trigger statements_no_truncate before truncate on spend.statements for each statement execute function spend.forbid_truncate();
create trigger cashback_no_truncate before truncate on spend.cashback for each statement execute function spend.forbid_truncate();

-- Cards are mutable (freeze, limits) and audited; no deletes.
create trigger cards_touch before update on spend.cards for each row execute function spend.touch_updated_at();
create trigger cards_audit after insert or update on spend.cards for each row execute function spend.audit_row();
create trigger cards_no_delete before delete on spend.cards for each row execute function spend.forbid_update_delete();

alter table spend.cards enable row level security;
alter table spend.card_transactions enable row level security;
alter table spend.statements enable row level security;
alter table spend.cashback enable row level security;

create policy cards_select on spend.cards for select to authenticated
  using (spend.can_see_property(company_id, property_id) or cardholder_member_id = spend.my_member_id(company_id));
create policy cards_update on spend.cards for update to authenticated
  using (spend.has_role(company_id, array['admin', 'cfo', 'regional_controller', 'ap_manager']::spend.member_role[]))
  with check (spend.has_role(company_id, array['admin', 'cfo', 'regional_controller', 'ap_manager']::spend.member_role[]));

create policy card_transactions_select on spend.card_transactions for select to authenticated
  using (
    spend.can_see_property(company_id, property_id, allocated_property_ids)
    or exists (select 1 from spend.cards c where c.id = card_id and c.cardholder_member_id = spend.my_member_id(c.company_id))
  );

-- Statements and cash back are company-level: members who see every property.
create policy statements_select on spend.statements for select to authenticated
  using (spend.can_see_property(company_id, null));
create policy cashback_select on spend.cashback for select to authenticated
  using (spend.can_see_property(company_id, null));
