-- Functions the app calls, and grants.

-- The signed-in user's memberships (one row per company). Used by the app's
-- auth module to resolve role, property scope and whether MFA is required.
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
         m.approval_limit_cents, r.requires_mfa
    from spend.members m
    join spend.companies c on c.id = m.company_id
    join spend.roles r on r.company_id = m.company_id and r.role = m.role
   where m.user_id = auth.uid() and m.status = 'active'
   order by c.name
$$;

-- Links an invited member row to the signed-in auth user on first sign-in
-- (matched on verified email). Returns the number of memberships claimed.
create or replace function spend.claim_invites()
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_count integer;
begin
  if auth.uid() is null or v_email = '' then
    return 0;
  end if;
  update spend.members
     set user_id = auth.uid(), status = 'active', last_active_at = now()
   where lower(email) = v_email and user_id is null and status = 'invited';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Approve or send back an invoice as the signed-in member.
-- Enforces: company membership, property scope, role can approve, MFA (aal2)
-- for roles that require it, it's this member's turn in the chain, and the
-- approval limit. Writes one spend.approvals row and one audit_log entry,
-- and moves the invoice to 'scheduled' when the last step approves or to
-- 'sent_back' when sent back.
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
-- Grants. anon gets nothing. authenticated reads through RLS and writes only
-- where a policy allows; money tables have no UPDATE/DELETE grant at all.
-- --------------------------------------------------------------------------

revoke all on schema spend from public;
grant usage on schema spend to authenticated, service_role;

revoke all on all tables in schema spend from public, anon, authenticated;
grant select on all tables in schema spend to authenticated;

grant insert on spend.members, spend.member_properties, spend.vendors, spend.invoices, spend.invoice_line_items,
  spend.approval_rules, spend.policies, spend.expenses, spend.receipts, spend.usali_mappings to authenticated;
grant update on spend.companies, spend.roles, spend.members, spend.properties, spend.approval_rules,
  spend.policies, spend.usali_mappings, spend.cards to authenticated;
grant delete on spend.member_properties to authenticated;

-- service_role (server-side jobs: issuer/bank feeds, Sage sync) bypasses RLS
-- but still cannot UPDATE/DELETE money rows: the append-only triggers fire for it too.
grant select, insert on all tables in schema spend to service_role;
grant update on spend.companies, spend.roles, spend.members, spend.properties, spend.vendors, spend.invoices,
  spend.approval_rules, spend.cards, spend.expenses, spend.policies, spend.gl_accounts, spend.usali_mappings to service_role;
grant delete on spend.member_properties to service_role;
grant usage on all sequences in schema spend to authenticated, service_role;

revoke all on all functions in schema spend from public, anon;
grant execute on all functions in schema spend to authenticated, service_role;
-- Trigger-only functions are not meant to be called directly.
revoke execute on function spend.forbid_update_delete(), spend.forbid_truncate(), spend.touch_updated_at(),
  spend.audit_row(), spend.init_company(), spend.guard_invoice_update(), spend.guard_expense_update() from authenticated;
