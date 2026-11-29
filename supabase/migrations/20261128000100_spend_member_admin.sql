-- Phase 2: member administration (invite, change access, deactivate).
--
-- Sign-up stays invite-only: an admin adds a pending member row here, and the
-- person's first sign-in with that email links it (spend.claim_invites()).
-- Every change writes a semantic audit_log entry with the acting member, on
-- top of the generic row audit from spend.audit_row().
--
-- Phase 1 files are not edited; this file only adds.

-- People on file who don't sign in (cardholders, employees with expenses or
-- stipends). They never match claim_invites() (status stays 'active' with no
-- user_id) and can be invited later, which turns app_access on.
alter table spend.members add column app_access boolean not null default true;
comment on column spend.members.app_access is 'false = on file only (cardholder / employee); no sign-in until invited';

create index member_properties_company_idx on spend.member_properties (company_id);

-- The acting member for p_company, or raises.
create or replace function spend.require_member(p_company uuid)
returns spend.members
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v spend.members%rowtype;
begin
  select * into v from spend.members where company_id = p_company and user_id = auth.uid() and status = 'active';
  if not found then
    raise exception 'not a member of this company' using errcode = '42501';
  end if;
  return v;
end;
$$;

-- Replaces a member's property scope with p_codes (checked against the company).
create or replace function spend.set_member_properties(p_company uuid, p_member uuid, p_all boolean, p_codes text[])
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_missing text;
begin
  if not p_all and coalesce(cardinality(p_codes), 0) = 0 then
    raise exception 'choose at least one property, or all properties' using errcode = '22023';
  end if;
  select string_agg(c, ', ') into v_missing
    from unnest(coalesce(p_codes, '{}')) c
   where not exists (select 1 from spend.properties p where p.company_id = p_company and p.code = c);
  if v_missing is not null then
    raise exception 'unknown property %', v_missing using errcode = '22023';
  end if;
  delete from spend.member_properties where member_id = p_member;
  if not p_all then
    insert into spend.member_properties (company_id, member_id, property_id)
    select p_company, p_member, p.id from spend.properties p where p.company_id = p_company and p.code = any (p_codes);
  end if;
end;
$$;

-- Invite someone: creates a pending ('invited') member, or turns an on-file
-- cardholder into an invited member. Returns the member id.
create or replace function spend.invite_member(
  p_company uuid,
  p_email text,
  p_name text,
  p_role spend.member_role,
  p_title text,
  p_all_properties boolean,
  p_property_codes text[],
  p_approval_limit_cents bigint
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor spend.members%rowtype := spend.require_member(p_company);
  v_email text := lower(trim(coalesce(p_email, '')));
  v_existing spend.members%rowtype;
  v_id uuid;
begin
  if not spend.can_manage_settings(p_company) then
    raise exception 'only admins can invite members' using errcode = '42501';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'enter a valid email address' using errcode = '22023';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'enter a name' using errcode = '22023';
  end if;
  if p_role = 'admin' and v_actor.role <> 'admin' then
    raise exception 'only an admin can invite another admin' using errcode = '42501';
  end if;
  if p_approval_limit_cents is not null and p_approval_limit_cents < 0 then
    raise exception 'approval limit cannot be negative' using errcode = '22023';
  end if;

  select * into v_existing from spend.members where company_id = p_company and email = v_email for update;
  if found then
    if v_existing.app_access or v_existing.user_id is not null then
      raise exception '% is already a member', v_email using errcode = '23505';
    end if;
    update spend.members
       set name = trim(p_name), role = p_role, title = coalesce(nullif(trim(p_title), ''), v_existing.title),
           all_properties = p_all_properties, approval_limit_cents = p_approval_limit_cents,
           status = 'invited', app_access = true
     where id = v_existing.id;
    v_id := v_existing.id;
  else
    insert into spend.members (company_id, name, email, role, title, all_properties, approval_limit_cents, status, app_access)
    values (p_company, trim(p_name), v_email, p_role, coalesce(trim(p_title), ''), p_all_properties, p_approval_limit_cents, 'invited', true)
    returning id into v_id;
  end if;

  perform spend.set_member_properties(p_company, v_id, p_all_properties, p_property_codes);

  insert into spend.audit_log (company_id, actor_user_id, actor_member_id, action, entity_type, entity_id, detail)
  values (p_company, auth.uid(), v_actor.id, 'member.invited', 'members', v_id::text,
          jsonb_build_object('email', v_email, 'role', p_role, 'all_properties', p_all_properties,
                             'property_codes', case when p_all_properties then '{}'::text[] else coalesce(p_property_codes, '{}') end,
                             'approval_limit_cents', p_approval_limit_cents, 'was_on_file', v_existing.id is not null));
  return v_id;
end;
$$;

-- Change someone's role, scope and approval limit. Nobody changes their own
-- access (no self-escalation, no locking yourself out); only admins grant or
-- remove the admin role.
create or replace function spend.update_member_access(
  p_member uuid,
  p_role spend.member_role,
  p_title text,
  p_all_properties boolean,
  p_property_codes text[],
  p_approval_limit_cents bigint
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_target spend.members%rowtype;
  v_actor spend.members%rowtype;
  v_before_codes text[];
begin
  select * into v_target from spend.members where id = p_member for update;
  if not found then
    raise exception 'member not found' using errcode = 'P0002';
  end if;
  v_actor := spend.require_member(v_target.company_id);
  if not spend.can_manage_settings(v_target.company_id) then
    raise exception 'only admins can change access' using errcode = '42501';
  end if;
  if v_actor.id = v_target.id then
    raise exception 'you can''t change your own access' using errcode = '42501';
  end if;
  if (p_role = 'admin' or v_target.role = 'admin') and v_actor.role <> 'admin' then
    raise exception 'only an admin can grant or remove the admin role' using errcode = '42501';
  end if;
  if p_approval_limit_cents is not null and p_approval_limit_cents < 0 then
    raise exception 'approval limit cannot be negative' using errcode = '22023';
  end if;

  select coalesce(array_agg(p.code order by p.code), '{}') into v_before_codes
    from spend.member_properties mp join spend.properties p on p.id = mp.property_id where mp.member_id = v_target.id;

  update spend.members
     set role = p_role, title = coalesce(nullif(trim(p_title), ''), v_target.title),
         all_properties = p_all_properties, approval_limit_cents = p_approval_limit_cents
   where id = v_target.id;
  perform spend.set_member_properties(v_target.company_id, v_target.id, p_all_properties, p_property_codes);

  insert into spend.audit_log (company_id, actor_user_id, actor_member_id, action, entity_type, entity_id, detail)
  values (v_target.company_id, auth.uid(), v_actor.id, 'member.access_changed', 'members', v_target.id::text,
          jsonb_build_object(
            'role', jsonb_build_object('from', v_target.role, 'to', p_role),
            'all_properties', jsonb_build_object('from', v_target.all_properties, 'to', p_all_properties),
            'property_codes', jsonb_build_object('from', v_before_codes, 'to', case when p_all_properties then '{}'::text[] else coalesce(p_property_codes, '{}') end),
            'approval_limit_cents', jsonb_build_object('from', v_target.approval_limit_cents, 'to', p_approval_limit_cents)));
end;
$$;

-- Deactivate or reactivate. Deactivated members lose access at once (every
-- RLS helper requires status = 'active'). Reactivating someone who never
-- signed in puts them back to 'invited'.
create or replace function spend.set_member_status(p_member uuid, p_status spend.member_status)
returns spend.member_status
language plpgsql security definer
set search_path = ''
as $$
declare
  v_target spend.members%rowtype;
  v_actor spend.members%rowtype;
  v_new spend.member_status;
begin
  select * into v_target from spend.members where id = p_member for update;
  if not found then
    raise exception 'member not found' using errcode = 'P0002';
  end if;
  v_actor := spend.require_member(v_target.company_id);
  if not spend.can_manage_settings(v_target.company_id) then
    raise exception 'only admins can deactivate members' using errcode = '42501';
  end if;
  if v_actor.id = v_target.id then
    raise exception 'you can''t deactivate yourself' using errcode = '42501';
  end if;
  if v_target.role = 'admin' and v_actor.role <> 'admin' then
    raise exception 'only an admin can deactivate an admin' using errcode = '42501';
  end if;
  if p_status = 'deactivated' then
    v_new := 'deactivated';
  elsif p_status = 'active' then
    v_new := case when v_target.user_id is null and v_target.app_access then 'invited'::spend.member_status else 'active'::spend.member_status end;
  else
    raise exception 'status must be active or deactivated' using errcode = '22023';
  end if;
  if v_new = v_target.status then
    return v_new;
  end if;

  update spend.members set status = v_new where id = v_target.id;
  insert into spend.audit_log (company_id, actor_user_id, actor_member_id, action, entity_type, entity_id, detail)
  values (v_target.company_id, auth.uid(), v_actor.id,
          case when v_new = 'deactivated' then 'member.deactivated' else 'member.reactivated' end,
          'members', v_target.id::text, jsonb_build_object('from', v_target.status, 'to', v_new));
  return v_new;
end;
$$;

-- Member changes go through the functions above so they always carry a
-- semantic audit entry. Phase 1 granted direct writes; take them back.
revoke insert, update on spend.members from authenticated;
revoke insert, delete on spend.member_properties from authenticated;

revoke all on function spend.require_member(uuid), spend.set_member_properties(uuid, uuid, boolean, text[]) from public, anon, authenticated;
revoke all on function spend.invite_member(uuid, text, text, spend.member_role, text, boolean, text[], bigint),
  spend.update_member_access(uuid, spend.member_role, text, boolean, text[], bigint),
  spend.set_member_status(uuid, spend.member_status) from public, anon;
grant execute on function spend.invite_member(uuid, text, text, spend.member_role, text, boolean, text[], bigint),
  spend.update_member_access(uuid, spend.member_role, text, boolean, text[], bigint),
  spend.set_member_status(uuid, spend.member_status) to authenticated, service_role;
