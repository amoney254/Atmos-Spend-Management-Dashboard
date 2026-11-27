-- BillPay: vendors, invoices, invoice_line_items, approval_rules, approvals,
-- payments (+ payment_events). Payment methods: ACH, wire, check, FlexPay.
-- Vendor bank accounts live with the payments partner: we keep bank name,
-- routing/account last4 and the partner's recipient id only.

create type spend.vendor_status as enum ('active', 'inactive', 'pending_approval');
create type spend.invoice_status as enum ('draft', 'needs_approval', 'scheduled', 'processing', 'paid', 'sent_back', 'failed', 'void');
create type spend.payment_method as enum ('ach', 'wire', 'check', 'flexpay');
create type spend.approval_decision as enum ('approved', 'sent_back');
create type spend.payment_status as enum ('scheduled', 'processing', 'sent', 'settled', 'failed', 'returned', 'cancelled');

create table spend.vendors (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  seed_key text,
  name text not null,
  initials text not null default '',
  category spend.usali_department not null,
  city text not null default '',
  state text not null default '',
  status spend.vendor_status not null default 'pending_approval',
  net_terms text not null default 'Net 30',
  default_method spend.payment_method not null default 'ach',
  bank_name text,
  routing_last4 char(4) check (routing_last4 is null or routing_last4 ~ '^[0-9]{4}$'),
  account_last4 char(4) check (account_last4 is null or account_last4 ~ '^[0-9]{4}$'),
  payments_partner_recipient_id text,          -- token at the payments partner; never the account number
  bank_verified_at timestamptz,
  w9_status text not null default 'missing' check (w9_status in ('on-file', 'missing', 'expired')),
  details jsonb not null default '{}'::jsonb,  -- contact, address, contract, COI, properties served
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, seed_key)
);

create table spend.invoices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  seed_key text,                                       -- 'B-1001' in the demo
  vendor_id uuid references spend.vendors (id),        -- null on early drafts
  invoice_number text not null default '',
  po_number text,
  property_id uuid references spend.properties (id),   -- null when allocated or Group
  allocated_property_ids uuid[] not null default '{}',
  allocation jsonb,                                    -- {rule, splits:[{propertyCode, percent, amountCents}]}
  department spend.usali_department not null,
  gl_account_code text not null default '',
  description text not null default '',
  currency char(3) not null default 'USD',
  subtotal_cents bigint not null check (subtotal_cents >= 0),
  tax_cents bigint not null default 0 check (tax_cents >= 0),
  total_cents bigint not null check (total_cents >= 0),
  received_via text not null default 'upload' check (received_via in ('email', 'upload', 'recurring', 'vendor-portal')),
  received_at timestamptz not null default now(),
  invoice_date date not null,
  due_date date not null,
  net_terms text not null default 'Net 30',
  period char(7) not null check (period ~ '^[0-9]{4}-[0-9]{2}$'),
  status spend.invoice_status not null default 'draft',
  payment_method spend.payment_method not null default 'ach',
  payment_rail text,                                   -- 'ach-same-day', 'wire-domestic', 'paper-check'...
  flexpay_term_days integer check (flexpay_term_days is null or flexpay_term_days in (30, 60)),
  pay_date date,
  approval_chain uuid[] not null default '{}',         -- member ids, in order; set when submitted
  approval_round integer not null default 1 check (approval_round >= 1),
  flags text[] not null default '{}',
  details jsonb not null default '{}'::jsonb,          -- 3-way match, attachments, notes, work window...
  created_by uuid references spend.members (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (total_cents = subtotal_cents + tax_cents),
  check ((payment_method = 'flexpay') = (flexpay_term_days is not null)),
  unique (company_id, seed_key)
);
create index invoices_company_status_idx on spend.invoices (company_id, status);
create index invoices_vendor_idx on spend.invoices (vendor_id);
create index invoices_property_idx on spend.invoices (property_id);

create table spend.invoice_line_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  invoice_id uuid not null references spend.invoices (id),
  position integer not null check (position >= 0),
  description text not null,
  quantity numeric(14, 4) not null default 1,
  unit text not null default 'ea',
  unit_price_cents bigint not null,
  amount_cents bigint not null,
  created_at timestamptz not null default now(),
  unique (invoice_id, position)
);

-- Workflow rules (configuration; mutable and audited). Same shape as
-- lib/types WorkflowRule: condition groups are OR-ed, conditions AND-ed.
create table spend.approval_rules (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  seed_key text,
  name text not null,
  position integer not null default 0,
  condition_groups jsonb not null default '[]'::jsonb,
  steps jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, seed_key)
);

-- One row per decision. Append-only; a resubmitted invoice starts a new round.
create table spend.approvals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  invoice_id uuid not null references spend.invoices (id),
  round integer not null check (round >= 1),
  step_index integer not null check (step_index >= 0),
  approver_member_id uuid not null references spend.members (id),
  approver_role spend.member_role not null,
  decision spend.approval_decision not null,
  note text,
  via text,                                            -- 'Microsoft Teams', 'Slack', 'Email' when not in the app
  decided_at timestamptz not null default now(),
  unique (invoice_id, round, step_index, decision)
);
create index approvals_invoice_idx on spend.approvals (invoice_id, round);

-- A payment instruction (immutable). Status history is in payment_events.
create table spend.payments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  seed_key text,
  kind text not null check (kind in ('invoice', 'card_statement', 'flexpay_disbursement', 'flexpay_repayment', 'reimbursement')),
  invoice_id uuid references spend.invoices (id),
  statement_id uuid references spend.statements (id),
  property_id uuid references spend.properties (id),
  method spend.payment_method not null,
  rail text,
  direction text not null default 'out' check (direction in ('in', 'out')),
  amount_cents bigint not null check (amount_cents > 0),
  fee_cents bigint not null default 0 check (fee_cents >= 0),
  scheduled_for date not null,
  from_account_ref text,                               -- bank/virtual account id at the bank; last4 only in UI
  partner_payment_id text,
  supersedes_id uuid references spend.payments (id),   -- retry or correction of an earlier instruction
  created_by uuid references spend.members (id),
  created_at timestamptz not null default now(),
  unique (company_id, seed_key)
);
create index payments_invoice_idx on spend.payments (invoice_id);

create table spend.payment_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  payment_id uuid not null references spend.payments (id),
  status spend.payment_status not null,
  trace_number text,
  return_code text check (return_code is null or return_code ~ '^R[0-9]{2}$'),
  occurred_at timestamptz not null default now(),
  note text
);
create index payment_events_payment_idx on spend.payment_events (payment_id, occurred_at);

-- Invoice amounts and identity are frozen once written; workflow columns
-- (status, coding, pay date, chain) may change and are audited. No deletes:
-- an invoice entered by mistake is voided.
create or replace function spend.guard_invoice_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'spend.invoices: delete is not allowed; set status to void instead' using errcode = '42501';
  end if;
  if new.company_id is distinct from old.company_id
     or new.subtotal_cents is distinct from old.subtotal_cents
     or new.tax_cents is distinct from old.tax_cents
     or new.total_cents is distinct from old.total_cents
     or new.currency is distinct from old.currency
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or (old.status <> 'draft' and (new.vendor_id is distinct from old.vendor_id or new.invoice_number is distinct from old.invoice_number or new.invoice_date is distinct from old.invoice_date))
  then
    raise exception 'spend.invoices: amounts, vendor and invoice number are immutable once submitted; void and re-enter instead' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger invoices_guard before update or delete on spend.invoices for each row execute function spend.guard_invoice_update();
create trigger invoices_touch before update on spend.invoices for each row execute function spend.touch_updated_at();
create trigger invoices_audit after insert or update on spend.invoices for each row execute function spend.audit_row();

create trigger vendors_touch before update on spend.vendors for each row execute function spend.touch_updated_at();
create trigger vendors_audit after insert or update on spend.vendors for each row execute function spend.audit_row();
create trigger vendors_no_delete before delete on spend.vendors for each row execute function spend.forbid_update_delete();

create trigger approval_rules_touch before update on spend.approval_rules for each row execute function spend.touch_updated_at();
create trigger approval_rules_audit after insert or update or delete on spend.approval_rules for each row execute function spend.audit_row();

create trigger invoice_line_items_append_only before update or delete on spend.invoice_line_items for each row execute function spend.forbid_update_delete();
create trigger approvals_append_only before update or delete on spend.approvals for each row execute function spend.forbid_update_delete();
create trigger payments_append_only before update or delete on spend.payments for each row execute function spend.forbid_update_delete();
create trigger payment_events_append_only before update or delete on spend.payment_events for each row execute function spend.forbid_update_delete();
create trigger invoice_line_items_no_truncate before truncate on spend.invoice_line_items for each statement execute function spend.forbid_truncate();
create trigger approvals_no_truncate before truncate on spend.approvals for each statement execute function spend.forbid_truncate();
create trigger payments_no_truncate before truncate on spend.payments for each statement execute function spend.forbid_truncate();
create trigger payment_events_no_truncate before truncate on spend.payment_events for each statement execute function spend.forbid_truncate();

alter table spend.vendors enable row level security;
alter table spend.invoices enable row level security;
alter table spend.invoice_line_items enable row level security;
alter table spend.approval_rules enable row level security;
alter table spend.approvals enable row level security;
alter table spend.payments enable row level security;
alter table spend.payment_events enable row level security;

create policy vendors_select on spend.vendors for select to authenticated
  using (company_id in (select spend.my_company_ids()));
create policy vendors_insert on spend.vendors for insert to authenticated
  with check (spend.has_role(company_id, array['admin', 'cfo', 'regional_controller', 'ap_manager', 'ap_clerk']::spend.member_role[]) and status = 'pending_approval');

create policy invoices_select on spend.invoices for select to authenticated
  using (spend.can_see_property(company_id, property_id, allocated_property_ids));
-- New invoices start as drafts. Submitting, approving and paying go through
-- SECURITY DEFINER functions (spend.decide_invoice) so the chain is enforced.
create policy invoices_insert on spend.invoices for insert to authenticated
  with check (
    status = 'draft'
    and exists (select 1 from spend.roles r where r.company_id = invoices.company_id and r.role = spend.my_role(invoices.company_id) and r.can_create_invoices)
    and spend.can_see_property(company_id, property_id, allocated_property_ids)
  );

create policy invoice_line_items_select on spend.invoice_line_items for select to authenticated
  using (exists (select 1 from spend.invoices i where i.id = invoice_id));
create policy invoice_line_items_insert on spend.invoice_line_items for insert to authenticated
  with check (exists (select 1 from spend.invoices i where i.id = invoice_id and i.status = 'draft' and i.company_id = invoice_line_items.company_id));

create policy approval_rules_select on spend.approval_rules for select to authenticated
  using (company_id in (select spend.my_company_ids()));
create policy approval_rules_insert on spend.approval_rules for insert to authenticated
  with check (spend.can_manage_settings(company_id));
create policy approval_rules_update on spend.approval_rules for update to authenticated
  using (spend.can_manage_settings(company_id)) with check (spend.can_manage_settings(company_id));

create policy approvals_select on spend.approvals for select to authenticated
  using (exists (select 1 from spend.invoices i where i.id = invoice_id));

create policy payments_select on spend.payments for select to authenticated
  using (
    case when invoice_id is not null then exists (select 1 from spend.invoices i where i.id = invoice_id)
         else spend.can_see_property(company_id, property_id) end
  );
create policy payment_events_select on spend.payment_events for select to authenticated
  using (exists (select 1 from spend.payments p where p.id = payment_id));
