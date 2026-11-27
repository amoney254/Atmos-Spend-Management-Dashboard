-- Expenses: policies, expenses, receipts, reimbursements.
-- Receipt files go to object storage behind an S3-style interface; we store
-- the storage key only.

create table spend.policies (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  category text not null,
  limit_cents bigint not null check (limit_cents >= 0),
  receipt_threshold_cents bigint not null default 0 check (receipt_threshold_cents >= 0),
  allowed boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, category)
);

create table spend.expenses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  seed_key text,
  member_id uuid not null references spend.members (id),
  property_id uuid not null references spend.properties (id),
  merchant text not null,
  amount_cents bigint not null check (amount_cents > 0),
  expense_date date not null,
  category text not null,
  source text not null check (source in ('card', 'out-of-pocket')),
  card_transaction_id uuid references spend.card_transactions (id),
  policy_status text not null default 'within-policy' check (policy_status in ('within-policy', 'over-limit', 'missing-receipt', 'category-not-allowed')),
  memo text not null default '',
  approval_status text not null default 'submitted' check (approval_status in ('submitted', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((source = 'card') = (card_transaction_id is not null)),
  unique (company_id, seed_key)
);
create index expenses_member_idx on spend.expenses (member_id);

create table spend.receipts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  property_id uuid references spend.properties (id),
  storage_key text not null,                 -- object key in the receipts bucket
  file_name text not null,
  content_type text,
  uploaded_by uuid references spend.members (id),
  merchant text,
  amount_cents bigint,
  receipt_date date,
  expense_id uuid references spend.expenses (id),
  card_transaction_id uuid references spend.card_transactions (id),
  uploaded_at timestamptz not null default now()
);

create table spend.reimbursements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  member_id uuid not null references spend.members (id),
  expense_id uuid references spend.expenses (id),
  batch_ref text,
  amount_cents bigint not null check (amount_cents <> 0),   -- negative = clawback/correction
  ach_date date not null,
  payment_id uuid references spend.payments (id),
  supersedes_id uuid references spend.reimbursements (id),
  created_at timestamptz not null default now()
);

-- Expense amounts, owner and date are frozen; approval status may change.
create or replace function spend.guard_expense_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'spend.expenses: delete is not allowed; reject the expense instead' using errcode = '42501';
  end if;
  if new.company_id is distinct from old.company_id or new.member_id is distinct from old.member_id
     or new.amount_cents is distinct from old.amount_cents or new.expense_date is distinct from old.expense_date
     or new.card_transaction_id is distinct from old.card_transaction_id or new.merchant is distinct from old.merchant then
    raise exception 'spend.expenses: amount, merchant, owner and date are immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger expenses_guard before update or delete on spend.expenses for each row execute function spend.guard_expense_update();
create trigger expenses_touch before update on spend.expenses for each row execute function spend.touch_updated_at();
create trigger expenses_audit after insert or update on spend.expenses for each row execute function spend.audit_row();
create trigger policies_touch before update on spend.policies for each row execute function spend.touch_updated_at();
create trigger policies_audit after insert or update or delete on spend.policies for each row execute function spend.audit_row();
create trigger receipts_audit after insert on spend.receipts for each row execute function spend.audit_row();
create trigger receipts_append_only before update or delete on spend.receipts for each row execute function spend.forbid_update_delete();
create trigger reimbursements_append_only before update or delete on spend.reimbursements for each row execute function spend.forbid_update_delete();
create trigger reimbursements_no_truncate before truncate on spend.reimbursements for each statement execute function spend.forbid_truncate();

alter table spend.policies enable row level security;
alter table spend.expenses enable row level security;
alter table spend.receipts enable row level security;
alter table spend.reimbursements enable row level security;

create policy policies_select on spend.policies for select to authenticated
  using (company_id in (select spend.my_company_ids()));
create policy policies_insert on spend.policies for insert to authenticated
  with check (spend.can_manage_settings(company_id));
create policy policies_update on spend.policies for update to authenticated
  using (spend.can_manage_settings(company_id)) with check (spend.can_manage_settings(company_id));

-- Everyone sees their own expenses; managers see their properties'.
create policy expenses_select on spend.expenses for select to authenticated
  using (member_id = spend.my_member_id(company_id) or spend.can_see_property(company_id, property_id));
create policy expenses_insert on spend.expenses for insert to authenticated
  with check (member_id = spend.my_member_id(company_id) and approval_status = 'submitted' and spend.can_see_property(company_id, property_id));

create policy receipts_select on spend.receipts for select to authenticated
  using (uploaded_by = spend.my_member_id(company_id) or spend.can_see_property(company_id, property_id));
create policy receipts_insert on spend.receipts for insert to authenticated
  with check (uploaded_by = spend.my_member_id(company_id));

create policy reimbursements_select on spend.reimbursements for select to authenticated
  using (member_id = spend.my_member_id(company_id) or spend.can_see_property(company_id, null));
