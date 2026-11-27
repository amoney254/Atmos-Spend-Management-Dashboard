-- Accounting: gl_accounts (pulled from Sage Intacct; Atmos never invents GL
-- codes), usali_mappings (fixed rules, not agents), journal_lines
-- (append-only) and sync_log (append-only).

create table spend.gl_accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  code text not null,
  name text not null,
  type text not null check (type in ('asset', 'liability', 'expense', 'income')),
  department spend.usali_department,
  active boolean not null default true,
  required_dimensions text[] not null default '{}',
  sage_record_no text,
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, code)
);

-- Deterministic coding: MCC (or merchant pattern) -> USALI department + GL.
create table spend.usali_mappings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  mcc char(4),
  merchant_pattern text,
  department spend.usali_department not null,
  gl_account_code text not null,
  priority integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (mcc is not null or merchant_pattern is not null),
  foreign key (company_id, gl_account_code) references spend.gl_accounts (company_id, code)
);

create table spend.journal_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  seed_key text,
  entry_date date not null,
  source text not null check (source in ('bill-approved', 'ach-payment', 'flexpay-disbursement', 'flexpay-fee', 'flexpay-repayment', 'card-transaction', 'card-statement-payment', 'cash-back', 'correction')),
  reference text not null,
  debit_account_code text not null,
  credit_account_code text not null,
  amount_cents bigint not null check (amount_cents > 0),
  property_id uuid references spend.properties (id),
  invoice_id uuid references spend.invoices (id),
  payment_id uuid references spend.payments (id),
  card_transaction_id uuid references spend.card_transactions (id),
  reverses_id uuid references spend.journal_lines (id),   -- a correction reverses a line, then a new line posts
  sage_document text,
  posted_at timestamptz,                                    -- null = pending sync
  created_at timestamptz not null default now(),
  unique (company_id, seed_key)
);
create index journal_lines_company_date_idx on spend.journal_lines (company_id, entry_date desc);

create table spend.sync_log (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  connection text not null,                    -- 'Sage Intacct', 'Bank feeds', ...
  started_at timestamptz not null default now(),
  duration_ms integer not null default 0 check (duration_ms >= 0),
  records integer not null default 0 check (records >= 0),
  result text not null check (result in ('success', 'partial', 'failed')),
  note text
);

create trigger gl_accounts_touch before update on spend.gl_accounts for each row execute function spend.touch_updated_at();
create trigger gl_accounts_audit after insert or update on spend.gl_accounts for each row execute function spend.audit_row();
create trigger usali_mappings_touch before update on spend.usali_mappings for each row execute function spend.touch_updated_at();
create trigger usali_mappings_audit after insert or update or delete on spend.usali_mappings for each row execute function spend.audit_row();
create trigger journal_lines_append_only before update or delete on spend.journal_lines for each row execute function spend.forbid_update_delete();
create trigger journal_lines_no_truncate before truncate on spend.journal_lines for each statement execute function spend.forbid_truncate();
create trigger sync_log_append_only before update or delete on spend.sync_log for each row execute function spend.forbid_update_delete();

alter table spend.gl_accounts enable row level security;
alter table spend.usali_mappings enable row level security;
alter table spend.journal_lines enable row level security;
alter table spend.sync_log enable row level security;

create policy gl_accounts_select on spend.gl_accounts for select to authenticated
  using (company_id in (select spend.my_company_ids()));
create policy usali_mappings_select on spend.usali_mappings for select to authenticated
  using (company_id in (select spend.my_company_ids()));
create policy usali_mappings_insert on spend.usali_mappings for insert to authenticated
  with check (spend.can_manage_settings(company_id));
create policy usali_mappings_update on spend.usali_mappings for update to authenticated
  using (spend.can_manage_settings(company_id)) with check (spend.can_manage_settings(company_id));
create policy journal_lines_select on spend.journal_lines for select to authenticated
  using (spend.can_see_property(company_id, property_id));
create policy sync_log_select on spend.sync_log for select to authenticated
  using (spend.can_see_property(company_id, null));
