-- Phase 2: expense approvals, receipts and receipt matching.
--
-- Expense amounts stay frozen (spend.guard_expense_update); approval and
-- policy status change through spend.decide_expense / attach_expense_receipt,
-- which write semantic audit entries. Receipts and reimbursements stay
-- append-only; re-matching a receipt is a new spend.receipt_matches row.

-- Report id and the initial receipt state from the source system.
alter table spend.expenses add column details jsonb not null default '{}'::jsonb;
-- Stipend name/id for reimbursements that aren't tied to one expense.
alter table spend.reimbursements add column details jsonb not null default '{}'::jsonb;
-- Stable demo id ("R-400") like the other seeded tables; null for real uploads.
alter table spend.receipts add column seed_key text;
alter table spend.receipts add constraint receipts_company_seed_key_key unique (company_id, seed_key);

create index expenses_company_date_idx on spend.expenses (company_id, expense_date desc);
create index expenses_property_idx on spend.expenses (property_id);
create index receipts_company_idx on spend.receipts (company_id, uploaded_at desc);
create index receipts_expense_idx on spend.receipts (expense_id) where expense_id is not null;
create index receipts_storage_key_idx on spend.receipts (storage_key);
create index reimbursements_company_idx on spend.reimbursements (company_id, ach_date desc);
create index reimbursements_expense_idx on spend.reimbursements (expense_id) where expense_id is not null;

-- Latest row wins; card_transaction_id null = unmatched.
create table spend.receipt_matches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  receipt_id uuid not null references spend.receipts (id),
  card_transaction_id uuid references spend.card_transactions (id),
  matched_by uuid references spend.members (id),
  at timestamptz not null default now()
);
create index receipt_matches_receipt_idx on spend.receipt_matches (receipt_id, at desc);

create trigger receipt_matches_append_only before update or delete on spend.receipt_matches for each row execute function spend.forbid_update_delete();
create trigger receipt_matches_no_truncate before truncate on spend.receipt_matches for each statement execute function spend.forbid_truncate();
create trigger receipts_no_truncate before truncate on spend.receipts for each statement execute function spend.forbid_truncate();

alter table spend.receipt_matches enable row level security;
create policy receipt_matches_select on spend.receipt_matches for select to authenticated
  using (exists (select 1 from spend.receipts r where r.id = receipt_id));

-- Approve or reject a submitted expense. Approvers (role can_approve) who
-- see the expense's property; never your own expense; MFA when the role
-- requires it (same rule as invoices).
create or replace function spend.decide_expense(p_expense uuid, p_decision text)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_exp spend.expenses%rowtype;
  v_actor spend.members%rowtype;
  v_role spend.roles%rowtype;
begin
  select * into v_exp from spend.expenses where id = p_expense for update;
  if not found then
    raise exception 'expense not found' using errcode = 'P0002';
  end if;
  select * into v_actor from spend.members where company_id = v_exp.company_id and user_id = auth.uid() and status = 'active';
  if not found or not (v_exp.member_id = v_actor.id or spend.can_see_property(v_exp.company_id, v_exp.property_id)) then
    raise exception 'expense not found' using errcode = 'P0002';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'decision must be approved or rejected' using errcode = '22023';
  end if;
  select * into v_role from spend.roles where company_id = v_exp.company_id and role = v_actor.role;
  if not v_role.can_approve or not spend.can_see_property(v_exp.company_id, v_exp.property_id) then
    raise exception 'your role cannot approve expenses' using errcode = '42501';
  end if;
  if v_exp.member_id = v_actor.id then
    raise exception 'you can''t approve your own expense' using errcode = '42501';
  end if;
  if v_role.requires_mfa and not spend.mfa_verified() then
    raise exception 'mfa_required' using errcode = '42501', hint = 'Verify your authenticator code, then try again.';
  end if;
  if v_exp.approval_status <> 'submitted' then
    raise exception 'expense is already %', v_exp.approval_status using errcode = '55000';
  end if;

  update spend.expenses set approval_status = p_decision where id = v_exp.id;
  insert into spend.audit_log (company_id, actor_user_id, actor_member_id, action, entity_type, entity_id, detail)
  values (v_exp.company_id, auth.uid(), v_actor.id, 'expense.' || p_decision, 'expenses', v_exp.id::text,
          jsonb_build_object('amount_cents', v_exp.amount_cents, 'member_id', v_exp.member_id, 'aal', coalesce(auth.jwt() ->> 'aal', 'aal1')));
  return p_decision;
end;
$$;

-- Records an uploaded receipt file against an expense. The file is already
-- in object storage under <company_id>/<auth uid>/...; this stores its key.
-- Clears a missing-receipt policy flag.
create or replace function spend.attach_expense_receipt(p_expense uuid, p_storage_key text, p_file_name text, p_content_type text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_exp spend.expenses%rowtype;
  v_actor spend.members%rowtype;
  v_id uuid;
begin
  select * into v_exp from spend.expenses where id = p_expense for update;
  if not found then
    raise exception 'expense not found' using errcode = 'P0002';
  end if;
  select * into v_actor from spend.members where company_id = v_exp.company_id and user_id = auth.uid() and status = 'active';
  if not found or not (v_exp.member_id = v_actor.id or spend.can_see_property(v_exp.company_id, v_exp.property_id)) then
    raise exception 'expense not found' using errcode = 'P0002';
  end if;
  if coalesce(p_storage_key, '') !~ ('^' || v_exp.company_id::text || '/' || auth.uid()::text || '/[^/]+$') then
    raise exception 'storage key must be <company>/<user>/<file>' using errcode = '22023';
  end if;
  if coalesce(trim(p_file_name), '') = '' or length(p_file_name) > 255 then
    raise exception 'invalid file name' using errcode = '22023';
  end if;

  insert into spend.receipts (company_id, property_id, storage_key, file_name, content_type, uploaded_by, merchant, amount_cents, receipt_date, expense_id, card_transaction_id)
  values (v_exp.company_id, v_exp.property_id, p_storage_key, p_file_name, p_content_type, v_actor.id, v_exp.merchant, v_exp.amount_cents, v_exp.expense_date, v_exp.id, v_exp.card_transaction_id)
  returning id into v_id;

  if v_exp.policy_status = 'missing-receipt' then
    update spend.expenses set policy_status = 'within-policy' where id = v_exp.id;
  end if;
  insert into spend.audit_log (company_id, actor_user_id, actor_member_id, action, entity_type, entity_id, detail)
  values (v_exp.company_id, auth.uid(), v_actor.id, 'expense.receipt_attached', 'expenses', v_exp.id::text,
          jsonb_build_object('receipt_id', v_id, 'storage_key', p_storage_key, 'file_name', p_file_name));
  return v_id;
end;
$$;

-- Match (or unmatch, with null) an inbox receipt to a card transaction.
create or replace function spend.match_receipt(p_receipt uuid, p_card_transaction uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_rec spend.receipts%rowtype;
  v_actor spend.members%rowtype;
  v_txn spend.card_transactions%rowtype;
begin
  select * into v_rec from spend.receipts where id = p_receipt;
  if not found then
    raise exception 'receipt not found' using errcode = 'P0002';
  end if;
  select * into v_actor from spend.members where company_id = v_rec.company_id and user_id = auth.uid() and status = 'active';
  if not found or not (v_rec.uploaded_by = v_actor.id or spend.can_see_property(v_rec.company_id, v_rec.property_id)) then
    raise exception 'receipt not found' using errcode = 'P0002';
  end if;
  if p_card_transaction is not null then
    select * into v_txn from spend.card_transactions where id = p_card_transaction and company_id = v_rec.company_id;
    if not found or not (
      spend.can_see_property(v_txn.company_id, v_txn.property_id, v_txn.allocated_property_ids)
      or exists (select 1 from spend.cards c where c.id = v_txn.card_id and c.cardholder_member_id = v_actor.id)
    ) then
      raise exception 'transaction not found' using errcode = 'P0002';
    end if;
  end if;

  insert into spend.receipt_matches (company_id, receipt_id, card_transaction_id, matched_by)
  values (v_rec.company_id, v_rec.id, p_card_transaction, v_actor.id);
  insert into spend.audit_log (company_id, actor_user_id, actor_member_id, action, entity_type, entity_id, detail)
  values (v_rec.company_id, auth.uid(), v_actor.id, case when p_card_transaction is null then 'receipt.unmatched' else 'receipt.matched' end,
          'receipts', v_rec.id::text, jsonb_build_object('card_transaction_id', p_card_transaction));
end;
$$;

-- Whether the signed-in user may read a receipt object in storage: a
-- receipts row with that key that they can see, or a file in their own
-- upload folder (uploaded but not attached yet). Used by storage policies.
create or replace function spend.can_read_receipt_object(p_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from spend.receipts r
     where r.storage_key = p_name
       and (r.uploaded_by = spend.my_member_id(r.company_id) or spend.can_see_property(r.company_id, r.property_id))
  ) or (
    split_part(p_name, '/', 2) = auth.uid()::text
    and split_part(p_name, '/', 1) in (select c::text from spend.my_company_ids() c)
  )
$$;

-- Receipts go through attach_expense_receipt now. Phase 1 allowed direct
-- inserts (receipts_insert); take the grant back so they always pass the
-- storage-key and scope checks.
revoke insert on spend.receipts from authenticated;

grant select on spend.receipt_matches to authenticated;
grant select, insert on spend.receipt_matches to service_role;

revoke all on function spend.decide_expense(uuid, text), spend.attach_expense_receipt(uuid, text, text, text),
  spend.match_receipt(uuid, uuid), spend.can_read_receipt_object(text) from public, anon;
grant execute on function spend.decide_expense(uuid, text), spend.attach_expense_receipt(uuid, text, text, text),
  spend.match_receipt(uuid, uuid), spend.can_read_receipt_object(text) to authenticated, service_role;
