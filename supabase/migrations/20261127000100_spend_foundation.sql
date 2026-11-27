-- Atmos spend management: foundation.
--
-- Everything for the spend dashboard lives in its own schema, `spend`, so it
-- never collides with the older prototype tables (public.atmos_*) or the
-- private `research` schema that already exist in the hosted project.
--
-- Conventions used by every later migration:
--   * every row carries company_id; RLS is enabled on every table
--   * money is integer cents (bigint), never numeric/float; rates are basis points
--   * money records are append-only (spend.forbid_update_delete); corrections are new rows
--   * mutable tables are audited into spend.audit_log (spend.audit_row)
--   * we never store full card numbers or bank account numbers: last4 + partner tokens only

create schema if not exists spend;
comment on schema spend is 'Atmos spend management (cards, bill pay, expenses, accounting, credit).';

-- --------------------------------------------------------------------------
-- Enums
-- --------------------------------------------------------------------------

create type spend.member_role as enum (
  'admin', 'cfo', 'regional_controller', 'ap_manager', 'ap_clerk', 'general_manager', 'department_head', 'viewer'
);

create type spend.member_status as enum ('active', 'invited', 'deactivated');

-- USALI 11th edition departments, plus capex.
create type spend.usali_department as enum ('rooms', 'fnb', 'ag', 'sm', 'utilities', 'its', 'pom', 'nonop', 'capex');

-- --------------------------------------------------------------------------
-- Companies
-- --------------------------------------------------------------------------

create table spend.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- --------------------------------------------------------------------------
-- Audit log (append-only)
-- --------------------------------------------------------------------------

create table spend.audit_log (
  id bigint generated always as identity primary key,
  company_id uuid not null references spend.companies (id),
  actor_user_id uuid,            -- auth.users.id; null for system/service writes
  actor_member_id uuid,          -- spend.members.id when known
  action text not null,          -- 'insert' | 'update' | 'delete' | domain verbs like 'invoice.approved'
  entity_type text not null,     -- table or domain object name
  entity_id text,
  detail jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);
create index audit_log_company_at_idx on spend.audit_log (company_id, at desc);
create index audit_log_entity_idx on spend.audit_log (entity_type, entity_id);

-- --------------------------------------------------------------------------
-- Generic trigger functions
-- --------------------------------------------------------------------------

-- Blocks UPDATE and DELETE on money tables. Applies to every role, including
-- service_role and the table owner: corrections are new rows.
create or replace function spend.forbid_update_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'spend.%: rows are append-only; % is not allowed. Insert a correcting entry instead.', tg_table_name, lower(tg_op)
    using errcode = '42501';
end;
$$;

create or replace function spend.forbid_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'spend.%: rows are append-only; truncate is not allowed.', tg_table_name using errcode = '42501';
end;
$$;

-- Keeps updated_at fresh on mutable tables.
create or replace function spend.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- One audit_log row per insert/update/delete on audited tables. Updates
-- record only the columns that changed.
create or replace function spend.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;
  v_row jsonb := coalesce(v_new, v_old);
  v_company uuid := coalesce((v_row ->> 'company_id')::uuid, case when tg_table_name = 'companies' then (v_row ->> 'id')::uuid end);
  v_detail jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', v_old -> n.key, 'to', n.value)), '{}'::jsonb)
      into v_detail
      from jsonb_each(v_new) n
     where n.key <> 'updated_at' and (v_old -> n.key) is distinct from n.value;
    if v_detail = '{}'::jsonb then
      return new;
    end if;
  elsif tg_op = 'INSERT' then
    v_detail := jsonb_build_object('row', v_new);
  else
    v_detail := jsonb_build_object('row', v_old);
  end if;

  insert into spend.audit_log (company_id, actor_user_id, action, entity_type, entity_id, detail)
  values (v_company, auth.uid(), lower(tg_op), tg_table_name, coalesce(v_row ->> 'id', v_row ->> 'member_id'), v_detail);

  return coalesce(new, old);
end;
$$;

create trigger audit_log_append_only before update or delete on spend.audit_log
  for each row execute function spend.forbid_update_delete();
create trigger audit_log_no_truncate before truncate on spend.audit_log
  for each statement execute function spend.forbid_truncate();

create trigger companies_touch before update on spend.companies
  for each row execute function spend.touch_updated_at();
create trigger companies_audit after insert or update on spend.companies
  for each row execute function spend.audit_row();

alter table spend.companies enable row level security;
alter table spend.audit_log enable row level security;
