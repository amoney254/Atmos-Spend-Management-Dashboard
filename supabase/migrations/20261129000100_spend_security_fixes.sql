-- Security fixes from the PR #2 review (issuecomment-7249104630).
--
--   1. Settings changes need MFA (aal2) and go through checked functions:
--      members (invite / access / status), roles and approval rules. Direct
--      writes to those tables are revoked. The other settings tables
--      (companies, properties, policies, usali_mappings) keep their RLS
--      write policies, now with `and spend.mfa_verified()`.
--   2. claim_invites() only links a user whose email is confirmed in
--      auth.users (and uses that email, not the JWT claim).
--   3. No self-approval: invoices are inserted as the caller's own drafts
--      with no chain; spend.submit_invoice() computes the chain from
--      approval_rules on the server (never including the creator); and
--      spend.decide_invoice() rejects the creator and anyone who already
--      approved in this round.
--   Plus: resubmitting starts a new approval round; only roles that create
--   invoices can add line items; indexes on foreign keys; no TRUNCATE on
--   sync_log.
--
-- Earlier migration files are not edited; this file only adds or replaces.

-- --------------------------------------------------------------------------
-- 1. Settings: MFA and checked functions
-- --------------------------------------------------------------------------

-- Raises mfa_required when a settings manager is on a password-only session.
-- Non-managers fall through so the caller's own "only admins..." error shows.
create or replace function spend.assert_settings_mfa(p_company uuid)
returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if spend.can_manage_settings(p_company) and not spend.mfa_verified() then
    raise exception 'mfa_required' using errcode = '42501', hint = 'Verify your authenticator code, then try again.';
  end if;
end;
$$;

-- Settings managers must enrol MFA even if their role neither approves nor
-- pays (the app's MFA gate reads requires_mfa from here).
create or replace function spend.my_memberships()
returns table (
  member_id uuid,
  company_id uuid,
  company_name text,
  seed_key text,
  name text,
  email text,
  role spend.member_role,
  title text,
  all_properties boolean,
  property_codes text[],
  approval_limit_cents bigint,
  requires_mfa boolean
)
language sql stable security definer
set search_path = ''
as $$
  select m.id, m.company_id, c.name, m.seed_key, m.name, m.email, m.role, m.title, m.all_properties,
         coalesce((select array_agg(p.code order by p.code) from spend.member_properties mp join spend.properties p on p.id = mp.property_id where mp.member_id = m.id), '{}'),
         m.approval_limit_cents, r.requires_mfa or r.can_manage_settings
    from spend.members m
    join spend.companies c on c.id = m.company_id
    join spend.roles r on r.company_id = m.company_id and r.role = m.role
   where m.user_id = auth.uid() and m.status = 'active'
   order by c.name
$$;

-- Member admin: the phase 2 functions keep their checks (no self-edits, only
-- admins touch admins) and gain the MFA check. The originals are renamed and
-- only callable through these wrappers.
alter function spend.invite_member(uuid, text, text, spend.member_role, text, boolean, text[], bigint) rename to invite_member_checked;
alter function spend.update_member_access(uuid, spend.member_role, text, boolean, text[], bigint) rename to update_member_access_checked;
alter function spend.set_member_status(uuid, spend.member_status) rename to set_member_status_checked;
revoke all on function spend.invite_member_checked(uuid, text, text, spend.member_role, text, boolean, text[], bigint),
  spend.update_member_access_checked(uuid, spend.member_role, text, boolean, text[], bigint),
  spend.set_member_status_checked(uuid, spend.member_status) from public, anon, authenticated;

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
begin
  perform spend.assert_settings_mfa(p_company);
  return spend.invite_member_checked(p_company, p_email, p_name, p_role, p_title, p_all_properties, p_property_codes, p_approval_limit_cents);
end;
$$;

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
begin
  perform spend.assert_settings_mfa((select company_id from spend.members where id = p_member));
  perform spend.update_member_access_checked(p_member, p_role, p_title, p_all_properties, p_property_codes, p_approval_limit_cents);
end;
$$;

create or replace function spend.set_member_status(p_member uuid, p_status spend.member_status)
returns spend.member_status
language plpgsql security definer
set search_path = ''
as $$
begin
  perform spend.assert_settings_mfa((select company_id from spend.members where id = p_member));
  return spend.set_member_status_checked(p_member, p_status);
end;
$$;

-- Phase 2 revoked the grants; drop the leftover policies too.
drop policy if exists members_insert on spend.members;
drop policy if exists members_update on spend.members;
drop policy if exists member_properties_insert on spend.member_properties;
drop policy if exists member_properties_delete on spend.member_properties;

-- Roles: change what a role may do. Nobody edits their own role (no
-- self-escalation, no locking yourself out), and only an admin grants or
-- removes can_manage_settings or touches the admin role.
create or replace function spend.update_role(
  p_company uuid,
  p_role spend.member_role,
  p_label text,
  p_can_approve boolean,
  p_can_pay boolean,
  p_can_create_invoices boolean,
  p_can_manage_settings boolean
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor spend.members%rowtype := spend.require_member(p_company);
  v_before spend.roles%rowtype;
begin
  if not spend.can_manage_settings(p_company) then
    raise exception 'only admins can change roles' using errcode = '42501';
  end if;
  perform spend.assert_settings_mfa(p_company);
  select * into v_before from spend.roles where company_id = p_company and role = p_role for update;
  if not found then
    raise exception 'role not found' using errcode = 'P0002';
  end if;
  if v_actor.role = p_role then
    raise exception 'you can''t change your own role''s permissions' using errcode = '42501';
  end if;
  if v_actor.role <> 'admin' and (p_role = 'admin' or coalesce(p_can_manage_settings, false) is distinct from v_before.can_manage_settings) then
    raise exception 'only an admin can change the admin role or who manages settings' using errcode = '42501';
  end if;
  if coalesce(trim(p_label), '') = '' then
    raise exception 'enter a label' using errcode = '22023';
  end if;

  update spend.roles
     set label = trim(p_label), can_approve = coalesce(p_can_approve, false), can_pay = coalesce(p_can_pay, false),
         can_create_invoices = coalesce(p_can_create_invoices, false), can_manage_settings = coalesce(p_can_manage_settings, false)
   where company_id = p_company and role = p_role;

  insert into spend.audit_log (company_id, actor_user_id, actor_member_id, action, entity_type, entity_id, detail)
  values (p_company, auth.uid(), v_actor.id, 'role.changed', 'roles', p_role::text,
          jsonb_build_object(
            'can_approve', jsonb_build_object('from', v_before.can_approve, 'to', coalesce(p_can_approve, false)),
            'can_pay', jsonb_build_object('from', v_before.can_pay, 'to', coalesce(p_can_pay, false)),
            'can_create_invoices', jsonb_build_object('from', v_before.can_create_invoices, 'to', coalesce(p_can_create_invoices, false)),
            'can_manage_settings', jsonb_build_object('from', v_before.can_manage_settings, 'to', coalesce(p_can_manage_settings, false)),
            'aal', coalesce(auth.jwt() ->> 'aal', 'aal1')));
end;
$$;

drop policy if exists roles_update on spend.roles;
revoke update on spend.roles from authenticated;

-- Approval rules: create (p_id null) or edit one rule. Same JSON shape as
-- lib/types WorkflowRule (conditionGroups / steps).
create or replace function spend.save_approval_rule(
  p_company uuid,
  p_id uuid,
  p_name text,
  p_position integer,
  p_condition_groups jsonb,
  p_steps jsonb,
  p_active boolean
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor spend.members%rowtype := spend.require_member(p_company);
  v_before spend.approval_rules%rowtype;
  v_id uuid;
begin
  if not spend.can_manage_settings(p_company) then
    raise exception 'only admins can change approval rules' using errcode = '42501';
  end if;
  perform spend.assert_settings_mfa(p_company);
  if coalesce(trim(p_name), '') = '' then
    raise exception 'enter a rule name' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_condition_groups, 'null')) <> 'array'
     or exists (select 1 from jsonb_array_elements(p_condition_groups) g where jsonb_typeof(g) <> 'array') then
    raise exception 'condition groups must be a list of lists' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_steps, 'null')) <> 'array' or jsonb_array_length(p_steps) = 0 then
    raise exception 'a rule needs at least one approval step' using errcode = '22023';
  end if;

  if p_id is null then
    insert into spend.approval_rules (company_id, name, position, condition_groups, steps, active)
    values (p_company, trim(p_name), coalesce(p_position, 0), p_condition_groups, p_steps, coalesce(p_active, true))
    returning id into v_id;
  else
    select * into v_before from spend.approval_rules where id = p_id and company_id = p_company for update;
    if not found then
      raise exception 'rule not found' using errcode = 'P0002';
    end if;
    update spend.approval_rules
       set name = trim(p_name), position = coalesce(p_position, v_before.position), condition_groups = p_condition_groups,
           steps = p_steps, active = coalesce(p_active, v_before.active)
     where id = p_id;
    v_id := p_id;
  end if;

  insert into spend.audit_log (company_id, actor_user_id, actor_member_id, action, entity_type, entity_id, detail)
  values (p_company, auth.uid(), v_actor.id, case when p_id is null then 'approval_rule.created' else 'approval_rule.changed' end,
          'approval_rules', v_id::text,
          jsonb_build_object('name', trim(p_name), 'active', coalesce(p_active, v_before.active, true),
                             'condition_groups', p_condition_groups, 'steps', p_steps,
                             'before', case when p_id is null then null else to_jsonb(v_before) end,
                             'aal', coalesce(auth.jwt() ->> 'aal', 'aal1')));
  return v_id;
end;
$$;

drop policy if exists approval_rules_insert on spend.approval_rules;
drop policy if exists approval_rules_update on spend.approval_rules;
revoke insert, update on spend.approval_rules from authenticated;

-- Other settings tables: writes stay direct (the app saves policies this
-- way) but need MFA.
drop policy if exists companies_update on spend.companies;
create policy companies_update on spend.companies for update to authenticated
  using (spend.can_manage_settings(id) and spend.mfa_verified())
  with check (spend.can_manage_settings(id) and spend.mfa_verified());

drop policy if exists properties_write on spend.properties;
create policy properties_write on spend.properties for update to authenticated
  using (spend.can_manage_settings(company_id) and spend.mfa_verified())
  with check (spend.can_manage_settings(company_id) and spend.mfa_verified());

drop policy if exists policies_insert on spend.policies;
drop policy if exists policies_update on spend.policies;
create policy policies_insert on spend.policies for insert to authenticated
  with check (spend.can_manage_settings(company_id) and spend.mfa_verified());
create policy policies_update on spend.policies for update to authenticated
  using (spend.can_manage_settings(company_id) and spend.mfa_verified())
  with check (spend.can_manage_settings(company_id) and spend.mfa_verified());

drop policy if exists usali_mappings_insert on spend.usali_mappings;
drop policy if exists usali_mappings_update on spend.usali_mappings;
create policy usali_mappings_insert on spend.usali_mappings for insert to authenticated
  with check (spend.can_manage_settings(company_id) and spend.mfa_verified());
create policy usali_mappings_update on spend.usali_mappings for update to authenticated
  using (spend.can_manage_settings(company_id) and spend.mfa_verified())
  with check (spend.can_manage_settings(company_id) and spend.mfa_verified());

-- --------------------------------------------------------------------------
-- 2. Invites: confirmed email only
-- --------------------------------------------------------------------------

-- Same as 20261128000900 (one company per user), but the email comes from
-- auth.users and must be confirmed. An unconfirmed sign-up with an invited
-- address claims nothing.
create or replace function spend.claim_invites()
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text;
  v_company uuid;
  v_count integer;
begin
  if auth.uid() is null then
    return 0;
  end if;
  select lower(u.email) into v_email
    from auth.users u
   where u.id = auth.uid() and u.email_confirmed_at is not null;
  if coalesce(v_email, '') = '' then
    return 0;
  end if;
  select m.company_id into v_company
    from spend.members m
   where m.user_id = auth.uid()
   order by m.created_at, m.id
   limit 1;
  if v_company is null then
    select m.company_id into v_company
      from spend.members m
     where lower(m.email) = v_email and m.user_id is null and m.status = 'invited'
     order by m.created_at, m.id
     limit 1;
  end if;
  if v_company is null then
    return 0;
  end if;
  update spend.members
     set user_id = auth.uid(), status = 'active', last_active_at = now()
   where lower(email) = v_email and user_id is null and status = 'invited' and company_id = v_company;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- --------------------------------------------------------------------------
-- 3. Invoices: no self-approval, chain decided by the server
-- --------------------------------------------------------------------------

-- A new invoice is the caller's own draft, with no approval chain yet.
drop policy if exists invoices_insert on spend.invoices;
create policy invoices_insert on spend.invoices for insert to authenticated
  with check (
    status = 'draft'
    and created_by = spend.my_member_id(company_id)
    and approval_chain = '{}'
    and approval_round = 1
    and exists (select 1 from spend.roles r where r.company_id = invoices.company_id and r.role = spend.my_role(invoices.company_id) and r.can_create_invoices)
    and spend.can_see_property(company_id, property_id, allocated_property_ids)
  );

-- Line items: only roles that create invoices, on a draft they can see.
drop policy if exists invoice_line_items_insert on spend.invoice_line_items;
create policy invoice_line_items_insert on spend.invoice_line_items for insert to authenticated
  with check (
    exists (select 1 from spend.invoices i where i.id = invoice_id and i.status = 'draft' and i.company_id = invoice_line_items.company_id)
    and exists (select 1 from spend.roles r where r.company_id = invoice_line_items.company_id and r.role = spend.my_role(invoice_line_items.company_id) and r.can_create_invoices)
  );

-- One workflow condition against an invoice. Mirrors conditionMatches() in
-- lib/logic/approvals.ts (amounts in the rule JSON are dollars).
create or replace function spend.approval_condition_matches(c jsonb, inv spend.invoices, p_codes text[], p_vendor_is_new boolean)
returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce(case c ->> 'kind'
    when 'amount-over' then inv.total_cents > round((c ->> 'amount')::numeric * 100)
    when 'department-is' then inv.department::text = c ->> 'department'
    when 'property-is' then (c ->> 'propertyCode') = any (p_codes)
    when 'method-is-flexpay' then inv.payment_method = 'flexpay'
    when 'vendor-is-new' then p_vendor_is_new
    when 'gl-is-capex' then inv.gl_account_code in ('1610', '1620') or inv.department = 'capex'
    else false
  end, false)
$$;

-- The ordered approver member ids for an invoice, from the company's active
-- approval_rules. Mirrors resolveApprovalChain() in lib/logic/approvals.ts:
-- rules match when any condition group fully matches (no groups = every
-- invoice); a "General Manager" step is the property's GM, or the first AP
-- Manager for invoices without a single property; other role steps are
-- every active holder ("any" = the first); user steps name members by id or
-- seed key. People appear once, ordered GM, AP Manager, Regional
-- Controller, CFO, others. Unlike the browser version it never includes the
-- invoice's creator, and only people whose role can approve.
create or replace function spend.resolve_approval_chain(p_invoice uuid)
returns uuid[]
language plpgsql stable security definer
set search_path = ''
as $$
declare
  inv spend.invoices%rowtype;
  v_codes text[];
  v_vendor_new boolean;
  v_rule spend.approval_rules%rowtype;
  v_step jsonb;
  v_found uuid[];
  v_ids uuid[] := '{}';
  v_id uuid;
  v_result uuid[];
begin
  select * into inv from spend.invoices where id = p_invoice;
  if not found then
    return '{}';
  end if;

  select coalesce(array_agg(p.code), '{}') into v_codes
    from spend.properties p
   where p.company_id = inv.company_id and (p.id = inv.property_id or p.id = any (inv.allocated_property_ids));

  v_vendor_new := inv.vendor_id is not null and not exists (
    select 1 from spend.invoices o
     where o.id <> inv.id and o.vendor_id = inv.vendor_id and o.status not in ('draft', 'void') and o.invoice_date <= inv.invoice_date);

  for v_rule in
    select * from spend.approval_rules r
     where r.company_id = inv.company_id and r.active
     order by r.position, r.created_at, r.id
  loop
    if jsonb_array_length(v_rule.condition_groups) > 0 and not exists (
      select 1 from jsonb_array_elements(v_rule.condition_groups) g
       where not exists (
         select 1 from jsonb_array_elements(g) c
          where not spend.approval_condition_matches(c, inv, v_codes, v_vendor_new))
    ) then
      continue;
    end if;

    for v_step in select s from jsonb_array_elements(v_rule.steps) s loop
      v_found := null;
      if v_step ->> 'kind' = 'role' and v_step ->> 'role' = 'General Manager' then
        select array[m.id] into v_found
          from spend.properties p
          join spend.members m on m.id = p.gm_member_id
          join spend.roles r on r.company_id = m.company_id and r.role = m.role
         where inv.property_id is not null and p.id = inv.property_id
           and m.status = 'active' and m.app_access and r.can_approve and m.id is distinct from inv.created_by;
        if v_found is null then
          select array[m.id] into v_found
            from spend.members m
            join spend.roles r on r.company_id = m.company_id and r.role = m.role
           where m.company_id = inv.company_id and m.role = 'ap_manager'
             and m.status = 'active' and m.app_access and r.can_approve and m.id is distinct from inv.created_by
           order by m.created_at, m.id
           limit 1;
        end if;
      elsif v_step ->> 'kind' = 'role' then
        select array_agg(x.id order by x.created_at, x.id) into v_found
          from (
            select m.id, m.created_at
              from spend.members m
              join spend.roles r on r.company_id = m.company_id and r.role = m.role
             where m.company_id = inv.company_id and r.label = v_step ->> 'role'
               and m.status = 'active' and m.app_access and r.can_approve and m.id is distinct from inv.created_by
             order by m.created_at, m.id
             limit case when v_step ->> 'mode' = 'any' then 1 end
          ) x;
      elsif v_step ->> 'kind' = 'users' then
        select array_agg(x.id order by x.ord) into v_found
          from (
            select m.id, u.ord
              from jsonb_array_elements_text(coalesce(v_step -> 'userIds', '[]')) with ordinality u(ref, ord)
              join spend.members m on m.company_id = inv.company_id and (m.id::text = u.ref or m.seed_key = u.ref)
              join spend.roles r on r.company_id = m.company_id and r.role = m.role
             where m.status = 'active' and m.app_access and r.can_approve and m.id is distinct from inv.created_by
             order by u.ord
             limit case when v_step ->> 'mode' = 'any' then 1 end
          ) x;
      end if;

      foreach v_id in array coalesce(v_found, '{}') loop
        if not (v_id = any (v_ids)) then
          v_ids := v_ids || v_id;
        end if;
      end loop;
    end loop;
  end loop;

  select coalesce(array_agg(u.id order by
           case m.role when 'general_manager' then 0 when 'ap_manager' then 1 when 'regional_controller' then 2 when 'cfo' then 3 else 4 end,
           u.ord), '{}')
    into v_result
    from unnest(v_ids) with ordinality u(id, ord)
    join spend.members m on m.id = u.id;
  return v_result;
end;
$$;

-- Submit a draft (or resubmit a sent-back invoice) for approval. The server
-- computes the chain; resubmitting starts a new round so approvals from the
-- earlier round no longer count.
create or replace function spend.submit_invoice(p_invoice uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_inv spend.invoices%rowtype;
  v_member spend.members%rowtype;
  v_chain uuid[];
  v_round integer;
begin
  select * into v_inv from spend.invoices where id = p_invoice for update;
  if not found then
    raise exception 'invoice not found' using errcode = 'P0002';
  end if;
  select * into v_member from spend.members
   where company_id = v_inv.company_id and user_id = auth.uid() and status = 'active';
  if not found or not spend.can_see_property(v_inv.company_id, v_inv.property_id, v_inv.allocated_property_ids) then
    raise exception 'invoice not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from spend.roles r where r.company_id = v_inv.company_id and r.role = v_member.role and r.can_create_invoices) then
    raise exception 'your role cannot submit invoices' using errcode = '42501';
  end if;
  if v_inv.status not in ('draft', 'sent_back') then
    raise exception 'only drafts and sent-back invoices can be submitted (status %)', v_inv.status using errcode = '55000';
  end if;
  if v_inv.vendor_id is null then
    raise exception 'choose a vendor before submitting' using errcode = '22023';
  end if;

  v_chain := spend.resolve_approval_chain(v_inv.id);
  if cardinality(v_chain) = 0 then
    raise exception 'no approver matches this invoice; check the approval rules' using errcode = '55000';
  end if;
  v_round := case when v_inv.status = 'sent_back' then v_inv.approval_round + 1 else v_inv.approval_round end;

  update spend.invoices
     set status = 'needs_approval', approval_chain = v_chain, approval_round = v_round
   where id = v_inv.id;

  insert into spend.audit_log (company_id, actor_user_id, actor_member_id, action, entity_type, entity_id, detail)
  values (v_inv.company_id, auth.uid(), v_member.id,
          case when v_inv.status = 'sent_back' then 'invoice.resubmitted' else 'invoice.submitted' end,
          'invoices', v_inv.id::text, jsonb_build_object('round', v_round, 'approval_chain', v_chain));

  return jsonb_build_object('invoice_id', v_inv.id, 'status', 'needs_approval', 'round', v_round,
                            'approval_chain', to_jsonb(v_chain), 'next_approver_member_id', v_chain[1]);
end;
$$;

-- decide_invoice from 20261127000800, plus: the creator can't decide their
-- own invoice, and nobody approves two steps of the same round.
create or replace function spend.decide_invoice(
  p_invoice_id uuid,
  p_decision spend.approval_decision,
  p_note text default null,
  p_via text default null
)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_inv spend.invoices%rowtype;
  v_member spend.members%rowtype;
  v_role spend.roles%rowtype;
  v_step integer;
  v_next uuid;
  v_status spend.invoice_status;
  v_following uuid;
begin
  select * into v_inv from spend.invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'invoice not found' using errcode = 'P0002';
  end if;

  select * into v_member from spend.members
   where company_id = v_inv.company_id and user_id = auth.uid() and status = 'active';
  if not found or not spend.can_see_property(v_inv.company_id, v_inv.property_id, v_inv.allocated_property_ids) then
    raise exception 'invoice not found' using errcode = 'P0002';
  end if;

  select * into v_role from spend.roles where company_id = v_inv.company_id and role = v_member.role;
  if not v_role.can_approve then
    raise exception 'your role cannot approve invoices' using errcode = '42501';
  end if;
  if v_role.requires_mfa and not spend.mfa_verified() then
    raise exception 'mfa_required' using errcode = '42501', hint = 'Verify your authenticator code, then try again.';
  end if;

  if v_inv.status <> 'needs_approval' then
    raise exception 'invoice is not waiting for approval (status %)', v_inv.status using errcode = '55000';
  end if;

  if v_inv.created_by is not null and v_member.id = v_inv.created_by then
    raise exception 'you can''t approve an invoice you created' using errcode = '42501';
  end if;
  if exists (select 1 from spend.approvals a
              where a.invoice_id = v_inv.id and a.round = v_inv.approval_round
                and a.approver_member_id = v_member.id and a.decision = 'approved') then
    raise exception 'you already approved this invoice' using errcode = '42501';
  end if;

  -- First step in the current round without an approval.
  select s.idx::integer - 1, s.member_id into v_step, v_next
    from unnest(v_inv.approval_chain) with ordinality as s(member_id, idx)
   where not exists (
     select 1 from spend.approvals a
      where a.invoice_id = v_inv.id and a.round = v_inv.approval_round and a.step_index = s.idx - 1 and a.decision = 'approved')
   order by s.idx
   limit 1;

  if v_next is null or v_next <> v_member.id then
    raise exception 'this invoice is not waiting on you' using errcode = '42501';
  end if;

  if p_decision = 'approved' and v_member.approval_limit_cents is not null and v_inv.total_cents > v_member.approval_limit_cents then
    raise exception 'invoice total is over your approval limit' using errcode = '42501';
  end if;
  if p_decision = 'sent_back' and coalesce(trim(p_note), '') = '' then
    raise exception 'a note is required to send an invoice back' using errcode = '22023';
  end if;

  insert into spend.approvals (company_id, invoice_id, round, step_index, approver_member_id, approver_role, decision, note, via)
  values (v_inv.company_id, v_inv.id, v_inv.approval_round, v_step, v_member.id, v_member.role, p_decision, nullif(trim(p_note), ''), p_via);

  if p_decision = 'approved' then
    v_following := v_inv.approval_chain[v_step + 2];   -- arrays are 1-based; v_step is 0-based
    v_status := case when v_following is null then 'scheduled' else 'needs_approval' end;
  else
    v_status := 'sent_back';
  end if;

  if v_status <> v_inv.status then
    update spend.invoices set status = v_status where id = v_inv.id;
  end if;

  insert into spend.audit_log (company_id, actor_user_id, actor_member_id, action, entity_type, entity_id, detail)
  values (v_inv.company_id, auth.uid(), v_member.id, 'invoice.' || p_decision::text, 'invoices', v_inv.id::text,
          jsonb_build_object('round', v_inv.approval_round, 'step', v_step, 'note', p_note, 'via', p_via,
                             'status', v_status, 'next_approver_member_id', v_following, 'aal', coalesce(auth.jwt() ->> 'aal', 'aal1')));

  return jsonb_build_object('invoice_id', v_inv.id, 'status', v_status, 'step', v_step, 'next_approver_member_id', v_following);
end;
$$;

-- --------------------------------------------------------------------------
-- Append-only table missing a TRUNCATE guard (receipts got one in
-- 20261128000300)
-- --------------------------------------------------------------------------

create trigger sync_log_no_truncate before truncate on spend.sync_log for each statement execute function spend.forbid_truncate();

-- --------------------------------------------------------------------------
-- Indexes on foreign keys used by RLS and joins (single-column FKs that had
-- no index starting with that column)
-- --------------------------------------------------------------------------

create index if not exists approvals_approver_idx on spend.approvals (approver_member_id);
create index if not exists approvals_company_idx on spend.approvals (company_id);
create index if not exists card_events_actor_idx on spend.card_events (actor_member_id);
create index if not exists card_requests_card_idx on spend.card_requests (card_id);
create index if not exists card_requests_cardholder_idx on spend.card_requests (cardholder_member_id);
create index if not exists card_requests_property_idx on spend.card_requests (property_id);
create index if not exists card_requests_requested_by_idx on spend.card_requests (requested_by);
create index if not exists card_transactions_property_idx on spend.card_transactions (property_id);
create index if not exists card_transactions_supersedes_idx on spend.card_transactions (supersedes_id);
create index if not exists cashback_card_transaction_idx on spend.cashback (card_transaction_id);
create index if not exists cashback_statement_idx on spend.cashback (statement_id);
create index if not exists expenses_card_transaction_idx on spend.expenses (card_transaction_id);
create index if not exists flexpay_advances_approved_by_idx on spend.flexpay_advances (approved_by);
create index if not exists flexpay_advances_invoice_idx on spend.flexpay_advances (invoice_id);
create index if not exists flexpay_advances_property_idx on spend.flexpay_advances (property_id);
create index if not exists flexpay_advances_supersedes_idx on spend.flexpay_advances (supersedes_id);
create index if not exists invoice_line_items_company_idx on spend.invoice_line_items (company_id);
create index if not exists invoices_created_by_idx on spend.invoices (created_by);
create index if not exists journal_lines_card_transaction_idx on spend.journal_lines (card_transaction_id);
create index if not exists journal_lines_invoice_idx on spend.journal_lines (invoice_id);
create index if not exists journal_lines_payment_idx on spend.journal_lines (payment_id);
create index if not exists journal_lines_property_idx on spend.journal_lines (property_id);
create index if not exists journal_lines_reverses_idx on spend.journal_lines (reverses_id);
create index if not exists payment_events_company_idx on spend.payment_events (company_id);
create index if not exists payments_created_by_idx on spend.payments (created_by);
create index if not exists payments_property_idx on spend.payments (property_id);
create index if not exists payments_statement_idx on spend.payments (statement_id);
create index if not exists payments_supersedes_idx on spend.payments (supersedes_id);
create index if not exists properties_gm_member_idx on spend.properties (gm_member_id);
create index if not exists receipt_matches_card_transaction_idx on spend.receipt_matches (card_transaction_id);
create index if not exists receipt_matches_company_idx on spend.receipt_matches (company_id);
create index if not exists receipt_matches_matched_by_idx on spend.receipt_matches (matched_by);
create index if not exists receipts_card_transaction_idx on spend.receipts (card_transaction_id);
create index if not exists receipts_property_idx on spend.receipts (property_id);
create index if not exists receipts_uploaded_by_idx on spend.receipts (uploaded_by);
create index if not exists reimbursements_member_idx on spend.reimbursements (member_id);
create index if not exists reimbursements_payment_idx on spend.reimbursements (payment_id);
create index if not exists reimbursements_supersedes_idx on spend.reimbursements (supersedes_id);
create index if not exists statements_supersedes_idx on spend.statements (supersedes_id);
create index if not exists sync_log_company_idx on spend.sync_log (company_id);
create index if not exists usali_mappings_company_idx on spend.usali_mappings (company_id);

-- --------------------------------------------------------------------------
-- Grants
-- --------------------------------------------------------------------------

revoke all on function spend.assert_settings_mfa(uuid),
  spend.approval_condition_matches(jsonb, spend.invoices, text[], boolean),
  spend.resolve_approval_chain(uuid) from public, anon, authenticated;
revoke all on function spend.update_role(uuid, spend.member_role, text, boolean, boolean, boolean, boolean),
  spend.save_approval_rule(uuid, uuid, text, integer, jsonb, jsonb, boolean),
  spend.submit_invoice(uuid),
  spend.invite_member(uuid, text, text, spend.member_role, text, boolean, text[], bigint),
  spend.update_member_access(uuid, spend.member_role, text, boolean, text[], bigint),
  spend.set_member_status(uuid, spend.member_status) from public, anon;
grant execute on function spend.update_role(uuid, spend.member_role, text, boolean, boolean, boolean, boolean),
  spend.save_approval_rule(uuid, uuid, text, integer, jsonb, jsonb, boolean),
  spend.submit_invoice(uuid),
  spend.invite_member(uuid, text, text, spend.member_role, text, boolean, text[], bigint),
  spend.update_member_access(uuid, spend.member_role, text, boolean, text[], bigint),
  spend.set_member_status(uuid, spend.member_status) to authenticated, service_role;
