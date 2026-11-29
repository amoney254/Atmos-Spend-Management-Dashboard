-- Phase 2: card actions (freeze / unfreeze / close, limits, card requests).
--
-- Money rows stay append-only. Cards themselves are controls, not money, so
-- their status and limits change in place, but only through the functions
-- below, and every change also lands in spend.card_events (append-only
-- history, visible to whoever can see the card) and spend.audit_log.
-- Nothing here stores card numbers: the issuer creates cards and returns a
-- token + last4; a request waits in spend.card_requests until then.

-- UI-only attributes that don't need columns (merchant lock, billing
-- frequency, expected next charge, allocation rule for shared cards).
alter table spend.cards add column details jsonb not null default '{}'::jsonb;
-- Issuer extras fixed at insert time (receipt/memo requirements, flags,
-- allocation shares). card_transactions stays append-only.
alter table spend.card_transactions add column details jsonb not null default '{}'::jsonb;

create index cards_company_idx on spend.cards (company_id);
create index cards_cardholder_idx on spend.cards (cardholder_member_id);
create index cards_property_idx on spend.cards (property_id);
create index statements_company_idx on spend.statements (company_id, period_end desc);
create index cashback_company_idx on spend.cashback (company_id, entry_date desc);

create table spend.card_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  card_id uuid not null references spend.cards (id),
  kind text not null check (kind in ('frozen', 'unfrozen', 'closed', 'limit_changed')),
  detail jsonb not null default '{}'::jsonb,
  actor_member_id uuid references spend.members (id),
  at timestamptz not null default now()
);
create index card_events_card_idx on spend.card_events (card_id, at desc);
create index card_events_company_idx on spend.card_events (company_id, at desc);

create table spend.card_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  requested_by uuid not null references spend.members (id),
  cardholder_member_id uuid not null references spend.members (id),
  property_id uuid references spend.properties (id),          -- null = Group card
  type spend.card_type not null,
  nickname text not null default '',
  monthly_limit_cents bigint not null check (monthly_limit_cents > 0),
  per_charge_cap_cents bigint check (per_charge_cap_cents is null or per_charge_cap_cents > 0),
  allowed_categories text[] not null default '{}',
  default_gl_account_code text,
  expiry text check (expiry is null or expiry ~ '^[0-9]{2}/[0-9]{2}$'),
  details jsonb not null default '{}'::jsonb,
  status text not null default 'requested' check (status in ('requested', 'issued', 'declined', 'cancelled')),
  card_id uuid references spend.cards (id),                   -- set when the issuer creates the card
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'issued') = (card_id is not null))
);
create index card_requests_company_idx on spend.card_requests (company_id, created_at desc);

create trigger card_events_append_only before update or delete on spend.card_events for each row execute function spend.forbid_update_delete();
create trigger card_events_no_truncate before truncate on spend.card_events for each statement execute function spend.forbid_truncate();
create trigger card_requests_touch before update on spend.card_requests for each row execute function spend.touch_updated_at();
create trigger card_requests_audit after insert or update on spend.card_requests for each row execute function spend.audit_row();
create trigger card_requests_no_delete before delete on spend.card_requests for each row execute function spend.forbid_update_delete();

alter table spend.card_events enable row level security;
alter table spend.card_requests enable row level security;

-- Visible when the card is (cards_select applies inside the subquery).
create policy card_events_select on spend.card_events for select to authenticated
  using (exists (select 1 from spend.cards c where c.id = card_id));
create policy card_requests_select on spend.card_requests for select to authenticated
  using (
    requested_by = spend.my_member_id(company_id)
    or cardholder_member_id = spend.my_member_id(company_id)
    or spend.can_see_property(company_id, property_id)
  );

-- Shared portfolio cards (Group cards that split each charge across
-- properties) are visible to every member, because their property pays a
-- share of each charge; property-scoped members already see those charges.
create policy cards_select_allocated on spend.cards for select to authenticated
  using (property_id is null and details ? 'allocation' and company_id in (select spend.my_company_ids()));

-- Roles that manage cards for the whole company.
create or replace function spend.is_card_manager(p_company uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select spend.has_role(p_company, array['admin', 'cfo', 'regional_controller', 'ap_manager']::spend.member_role[])
$$;

-- Freeze, unfreeze or close a card.
--   * card managers: any card they can see
--   * a cardholder: may freeze their own card (never unfreeze or close it)
--   * MFA (aal2) is required for unfreeze / close by roles that require MFA;
--     freezing is never blocked, so a lost card can always be stopped
--   * closed and locked (used single-use) cards don't change
create or replace function spend.set_card_status(p_card uuid, p_status spend.card_status, p_reason text default null)
returns spend.card_status
language plpgsql security definer
set search_path = ''
as $$
declare
  v_card spend.cards%rowtype;
  v_actor spend.members%rowtype;
  v_requires_mfa boolean;
  v_kind text;
begin
  select * into v_card from spend.cards where id = p_card for update;
  if not found then
    raise exception 'card not found' using errcode = 'P0002';
  end if;
  select * into v_actor from spend.members where company_id = v_card.company_id and user_id = auth.uid() and status = 'active';
  if not found or not (spend.can_see_property(v_card.company_id, v_card.property_id) or v_card.cardholder_member_id = v_actor.id) then
    raise exception 'card not found' using errcode = 'P0002';
  end if;
  if p_status not in ('active', 'frozen', 'closed') then
    raise exception 'status must be active, frozen or closed' using errcode = '22023';
  end if;
  if v_card.status in ('closed', 'locked') then
    raise exception 'card is % and can''t change', v_card.status using errcode = '55000';
  end if;
  if p_status = v_card.status then
    return v_card.status;
  end if;

  if not spend.is_card_manager(v_card.company_id) then
    if not (v_card.cardholder_member_id = v_actor.id and p_status = 'frozen') then
      raise exception 'your role can''t change this card' using errcode = '42501';
    end if;
  end if;
  select r.requires_mfa into v_requires_mfa from spend.roles r where r.company_id = v_card.company_id and r.role = v_actor.role;
  if p_status <> 'frozen' and v_requires_mfa and not spend.mfa_verified() then
    raise exception 'mfa_required' using errcode = '42501', hint = 'Verify your authenticator code, then try again.';
  end if;

  v_kind := case p_status when 'frozen' then 'frozen' when 'closed' then 'closed' else 'unfrozen' end;
  update spend.cards set status = p_status where id = v_card.id;
  insert into spend.card_events (company_id, card_id, kind, detail, actor_member_id)
  values (v_card.company_id, v_card.id, v_kind, jsonb_build_object('from', v_card.status, 'to', p_status, 'reason', p_reason), v_actor.id);
  insert into spend.audit_log (company_id, actor_user_id, actor_member_id, action, entity_type, entity_id, detail)
  values (v_card.company_id, auth.uid(), v_actor.id, 'card.' || v_kind, 'cards', v_card.id::text,
          jsonb_build_object('from', v_card.status, 'to', p_status, 'reason', p_reason, 'last4', v_card.last4, 'aal', coalesce(auth.jwt() ->> 'aal', 'aal1')));
  return p_status;
end;
$$;

-- Change a card's monthly limit and/or per-charge cap (null = leave as is).
-- Card managers only, with MFA.
create or replace function spend.set_card_limit(p_card uuid, p_monthly_limit_cents bigint, p_per_charge_cap_cents bigint default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_card spend.cards%rowtype;
  v_actor spend.members%rowtype;
  v_monthly bigint;
  v_cap bigint;
begin
  select * into v_card from spend.cards where id = p_card for update;
  if not found then
    raise exception 'card not found' using errcode = 'P0002';
  end if;
  select * into v_actor from spend.members where company_id = v_card.company_id and user_id = auth.uid() and status = 'active';
  if not found or not (spend.can_see_property(v_card.company_id, v_card.property_id) or v_card.cardholder_member_id = v_actor.id) then
    raise exception 'card not found' using errcode = 'P0002';
  end if;
  if not spend.is_card_manager(v_card.company_id) then
    raise exception 'your role can''t change card limits' using errcode = '42501';
  end if;
  if not spend.mfa_verified() then
    raise exception 'mfa_required' using errcode = '42501', hint = 'Verify your authenticator code, then try again.';
  end if;
  if v_card.status in ('closed', 'locked') then
    raise exception 'card is % and can''t change', v_card.status using errcode = '55000';
  end if;
  v_monthly := coalesce(p_monthly_limit_cents, v_card.monthly_limit_cents);
  v_cap := coalesce(p_per_charge_cap_cents, v_card.per_charge_cap_cents);
  if v_monthly <= 0 or (v_cap is not null and v_cap <= 0) then
    raise exception 'limits must be more than zero' using errcode = '22023';
  end if;
  if v_monthly = v_card.monthly_limit_cents and v_cap is not distinct from v_card.per_charge_cap_cents then
    return;
  end if;

  update spend.cards set monthly_limit_cents = v_monthly, per_charge_cap_cents = v_cap where id = v_card.id;
  insert into spend.card_events (company_id, card_id, kind, detail, actor_member_id)
  values (v_card.company_id, v_card.id, 'limit_changed',
          jsonb_build_object('monthly_limit_cents', jsonb_build_object('from', v_card.monthly_limit_cents, 'to', v_monthly),
                             'per_charge_cap_cents', jsonb_build_object('from', v_card.per_charge_cap_cents, 'to', v_cap)), v_actor.id);
  insert into spend.audit_log (company_id, actor_user_id, actor_member_id, action, entity_type, entity_id, detail)
  values (v_card.company_id, auth.uid(), v_actor.id, 'card.limit_changed', 'cards', v_card.id::text,
          jsonb_build_object('monthly_limit_cents', jsonb_build_object('from', v_card.monthly_limit_cents, 'to', v_monthly),
                             'per_charge_cap_cents', jsonb_build_object('from', v_card.per_charge_cap_cents, 'to', v_cap),
                             'last4', v_card.last4, 'aal', coalesce(auth.jwt() ->> 'aal', 'aal1')));
end;
$$;

-- Ask for a new card. Card managers may request for anyone and any property
-- they can see; everyone else only for themselves at their own properties.
-- The issuer integration turns requests into cards (status 'issued').
create or replace function spend.request_card(
  p_company uuid,
  p_cardholder uuid,
  p_type spend.card_type,
  p_property_code text,
  p_nickname text,
  p_monthly_limit_cents bigint,
  p_per_charge_cap_cents bigint,
  p_allowed_categories text[],
  p_default_gl_account_code text,
  p_expiry text,
  p_details jsonb
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor spend.members%rowtype := spend.require_member(p_company);
  v_holder spend.members%rowtype;
  v_property uuid;
  v_id uuid;
begin
  select * into v_holder from spend.members where id = p_cardholder and company_id = p_company and status <> 'deactivated';
  if not found then
    raise exception 'cardholder not found' using errcode = 'P0002';
  end if;
  if p_property_code is not null then
    select id into v_property from spend.properties where company_id = p_company and code = p_property_code;
    if v_property is null then
      raise exception 'unknown property %', p_property_code using errcode = '22023';
    end if;
  end if;
  if not spend.can_see_property(p_company, v_property) then
    raise exception 'you can''t request cards for that property' using errcode = '42501';
  end if;
  if not spend.is_card_manager(p_company) and v_holder.id <> v_actor.id then
    raise exception 'you can only request a card for yourself' using errcode = '42501';
  end if;
  if coalesce(p_monthly_limit_cents, 0) <= 0 then
    raise exception 'enter a monthly limit' using errcode = '22023';
  end if;

  insert into spend.card_requests (company_id, requested_by, cardholder_member_id, property_id, type, nickname, monthly_limit_cents,
                                   per_charge_cap_cents, allowed_categories, default_gl_account_code, expiry, details)
  values (p_company, v_actor.id, v_holder.id, v_property, p_type, coalesce(p_nickname, ''), p_monthly_limit_cents,
          p_per_charge_cap_cents, coalesce(p_allowed_categories, '{}'), p_default_gl_account_code, p_expiry, coalesce(p_details, '{}'::jsonb))
  returning id into v_id;

  insert into spend.audit_log (company_id, actor_user_id, actor_member_id, action, entity_type, entity_id, detail)
  values (p_company, auth.uid(), v_actor.id, 'card.requested', 'card_requests', v_id::text,
          jsonb_build_object('type', p_type, 'cardholder_member_id', v_holder.id, 'property_code', p_property_code, 'monthly_limit_cents', p_monthly_limit_cents));
  return v_id;
end;
$$;

-- Card changes go through the functions above. Phase 1 granted direct UPDATE
-- on cards (policy cards_update); take the grant back so every change has a
-- card_events row.
revoke update on spend.cards from authenticated;

grant select on spend.card_events, spend.card_requests to authenticated;
grant select, insert on spend.card_events, spend.card_requests to service_role;
grant update on spend.card_requests to service_role;

revoke all on function spend.is_card_manager(uuid) from public, anon;
revoke all on function spend.set_card_status(uuid, spend.card_status, text),
  spend.set_card_limit(uuid, bigint, bigint),
  spend.request_card(uuid, uuid, spend.card_type, text, text, bigint, bigint, text[], text, text, jsonb) from public, anon;
grant execute on function spend.is_card_manager(uuid),
  spend.set_card_status(uuid, spend.card_status, text),
  spend.set_card_limit(uuid, bigint, bigint),
  spend.request_card(uuid, uuid, spend.card_type, text, text, bigint, bigint, text[], text, text, jsonb) to authenticated, service_role;
