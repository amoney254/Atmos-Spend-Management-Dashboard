-- Synthetic ingestion boundary, separate from posted card/payment ledgers.
-- No privileged writes: invoker functions + RLS also protect direct API access.
create function spend.can_import_synthetic(p_company uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from spend.members m where m.company_id = p_company
    and m.user_id = auth.uid() and m.status = 'active' and m.app_access
    and m.role in ('admin', 'cfo')) and spend.mfa_verified()
$$;

create table spend.import_policies (
  company_id uuid primary key references spend.companies(id),
  version text not null default 'usd-over-100-v1' check (version = 'usd-over-100-v1'),
  threshold_cents bigint not null default 10000 check (threshold_cents = 10000),
  currency text not null default 'USD' check (currency = 'USD'),
  approved_by uuid not null default auth.uid() check (approved_by = auth.uid()),
  approved_at timestamptz not null default now(),
  unique(company_id, version)
);
create table spend.import_transactions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies(id),
  source text not null check (source = 'synthetic-csv-v1'),
  source_id text not null check (source_id ~ '^syn-[a-zA-Z0-9_-]{1,60}$'),
  posted_on date not null check (posted_on between date '2020-01-01' and date '2100-12-31'),
  merchant text not null check (merchant ~ '^Synthetic [a-zA-Z ]{1,60}$'),
  amount_cents bigint not null check (amount_cents between 1 and 100000000),
  currency text not null check (currency = 'USD'),
  category text not null check (category in ('supplies', 'travel', 'unknown')),
  review_state text not null check (review_state in ('pending_review', 'no_flag')),
  policy_version text not null,
  policy_reason text not null,
  imported_by uuid not null default auth.uid(),
  imported_at timestamptz not null default now(),
  unique(company_id, source, source_id),
  foreign key(company_id, policy_version) references spend.import_policies(company_id, version)
);
create index import_transactions_history on spend.import_transactions(company_id, posted_on desc, id);

alter table spend.import_policies enable row level security;
alter table spend.import_transactions enable row level security;
create policy import_policies_read on spend.import_policies for select to authenticated using (spend.can_import_synthetic(company_id));
create policy import_policies_approve on spend.import_policies for insert to authenticated with check (spend.can_import_synthetic(company_id));
create policy import_transactions_read on spend.import_transactions for select to authenticated using (spend.can_import_synthetic(company_id));
create policy import_transactions_write on spend.import_transactions for insert to authenticated with check (spend.can_import_synthetic(company_id));
-- Explicit grants: inherited default privileges must not permit mutation.
revoke all on spend.import_policies, spend.import_transactions from anon, authenticated;
grant select, insert on spend.import_policies, spend.import_transactions to authenticated;

create function spend.evaluate_import() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare p spend.import_policies%rowtype;
begin
  select * into strict p from spend.import_policies where company_id = new.company_id;
  new.policy_version := p.version;
  new.imported_by := auth.uid();
  new.imported_at := now();
  new.review_state := case when new.amount_cents > p.threshold_cents or new.category = 'unknown' then 'pending_review' else 'no_flag' end;
  new.policy_reason := case when new.amount_cents > p.threshold_cents then 'USD amount exceeds approved 10000-cent threshold (usd-over-100-v1).' else 'USD amount is within approved 10000-cent threshold (usd-over-100-v1).' end
    || case when new.category = 'unknown' then ' Unknown category requires manual review.' else '' end;
  return new;
end;
$$;
create trigger evaluate_import before insert on spend.import_transactions for each row execute function spend.evaluate_import();
create trigger import_transactions_immutable before update or delete on spend.import_transactions for each row execute function spend.forbid_update_delete();
create trigger import_policies_immutable before update or delete on spend.import_policies for each row execute function spend.forbid_update_delete();
create trigger import_policy_audit after insert on spend.import_policies for each row execute function spend.audit_row();

create function spend.import_synthetic_csv(p_company uuid, p_rows jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare r jsonb; existing spend.import_transactions%rowtype; inserted integer := 0; n integer;
begin
  if not spend.can_import_synthetic(p_company) then raise exception 'forbidden' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception 'Expected 1–500 transactions' using errcode = '22023';
  end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(r) is distinct from 'object' or (select count(*) from jsonb_object_keys(r)) <> 7
      or not (r ?& array['source','source_id','posted_on','merchant','amount_cents','currency','category'])
      or (r->>'amount_cents') !~ '^[0-9]+$' or (r->>'posted_on') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'Invalid canonical transaction' using errcode = '22023';
    end if;
    insert into spend.import_transactions(company_id, source, source_id, posted_on, merchant, amount_cents, currency, category)
      values(p_company, r->>'source', r->>'source_id', (r->>'posted_on')::date, r->>'merchant', (r->>'amount_cents')::bigint, r->>'currency', r->>'category')
      on conflict(company_id, source, source_id) do nothing;
    get diagnostics n = row_count;
    inserted := inserted + n;
    select * into strict existing from spend.import_transactions where company_id=p_company and source=r->>'source' and source_id=r->>'source_id';
    if existing.posted_on <> (r->>'posted_on')::date or existing.merchant <> r->>'merchant'
      or existing.amount_cents <> (r->>'amount_cents')::bigint or existing.currency <> r->>'currency' or existing.category <> r->>'category' then
      raise exception 'Source ID already exists with different content; import rolled back' using errcode = '23505';
    end if;
  end loop;
  return inserted;
end;
$$;
revoke all on function spend.can_import_synthetic(uuid), spend.evaluate_import(), spend.import_synthetic_csv(uuid,jsonb) from public, anon;
grant execute on function spend.can_import_synthetic(uuid), spend.import_synthetic_csv(uuid,jsonb) to authenticated;
