-- Keep the public decision RPC restricted to approved/sent_back. Only routing
-- can append skipped decisions. Text + CHECK avoids enum new-value transaction
-- restrictions, including when repairing existing pending invoices below.
alter table spend.approvals alter column decision type text using decision::text;
alter table spend.approvals add constraint approvals_decision_check
  check (decision in ('approved', 'sent_back', 'skipped'));

-- Internal only. Callers lock the invoice; decisions and skip records are append-only.
create or replace function spend.route_invoice_approvals(p_invoice uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  inv spend.invoices%rowtype;
  s record;
  next_id uuid;
  admin_id uuid;
  blocked boolean;
begin
  select * into inv from spend.invoices where id = p_invoice for update;
  if inv.status <> 'needs_approval' then return null; end if;
  for s in
    select u.id, u.idx::integer - 1 as step, m.role, m.approval_limit_cents
    from unnest(inv.approval_chain) with ordinality u(id, idx)
    join spend.members m on m.id = u.id
    where not exists (select 1 from spend.approvals a where a.invoice_id = inv.id
      and a.round = inv.approval_round and a.step_index = u.idx - 1 and a.decision in ('approved', 'skipped'))
    order by u.idx
  loop
    if s.approval_limit_cents is not null and inv.total_cents > s.approval_limit_cents then
      insert into spend.approvals(company_id, invoice_id, round, step_index, approver_member_id, approver_role, decision, note)
      values(inv.company_id, inv.id, inv.approval_round, s.step, s.id, s.role, 'skipped', 'over_limit');
      insert into spend.audit_log(company_id, actor_user_id, action, entity_type, entity_id, detail)
      values(inv.company_id, auth.uid(), 'invoice.approval_skipped', 'invoices', inv.id::text,
        jsonb_build_object('round', inv.approval_round, 'step', s.step, 'approver_member_id', s.id, 'reason', 'over_limit'));
    elsif next_id is null then
      next_id := s.id;
    end if;
  end loop;
  -- An actual sufficient approval may complete a chain with skipped steps.
  -- A chain consisting entirely of skips must never auto-approve.
  if next_id is null and not exists(select 1 from spend.approvals a where a.invoice_id = inv.id
      and a.round = inv.approval_round and a.decision = 'approved') then
    select m.id into admin_id from spend.members m
    join spend.roles r on r.company_id = m.company_id and r.role = m.role
    where m.company_id = inv.company_id and m.role = 'admin' and m.status = 'active' and m.app_access
      and r.can_approve and m.id is distinct from inv.created_by and not (m.id = any(inv.approval_chain))
      and (m.approval_limit_cents is null or m.approval_limit_cents >= inv.total_cents)
      and (m.all_properties or exists(select 1 from spend.member_properties mp
        where mp.member_id = m.id and (mp.property_id = inv.property_id or mp.property_id = any(inv.allocated_property_ids))))
    order by m.created_at, m.id limit 1;
    if admin_id is not null then
      update spend.invoices set approval_chain = approval_chain || admin_id where id = inv.id;
      next_id := admin_id;
      insert into spend.audit_log(company_id, actor_user_id, action, entity_type, entity_id, detail)
      values(inv.company_id, auth.uid(), 'invoice.approval_escalated', 'invoices', inv.id::text,
        jsonb_build_object('round', inv.approval_round, 'approver_member_id', admin_id));
    end if;
    blocked := next_id is null;
  else blocked := false;
  end if;
  if blocked and coalesce(inv.details ->> 'approvalRoutingIssue', '') <> 'needs_rule_change' then
    insert into spend.audit_log(company_id, actor_user_id, action, entity_type, entity_id, detail)
    values(inv.company_id, auth.uid(), 'invoice.approval_rule_change_required', 'invoices', inv.id::text,
      jsonb_build_object('round', inv.approval_round, 'reason', 'no_sufficient_approver'));
  end if;
  update spend.invoices set details = case when blocked then
    jsonb_set(details, '{approvalRoutingIssue}', '"needs_rule_change"'::jsonb)
    else details - 'approvalRoutingIssue' end where id = inv.id;
  return next_id;
end;
$$;
revoke all on function spend.route_invoice_approvals(uuid) from public, anon, authenticated;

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
  v_next uuid;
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
  v_round := case when v_inv.status = 'sent_back' then v_inv.approval_round + 1 else v_inv.approval_round end;

  update spend.invoices
     set status = 'needs_approval', approval_chain = v_chain, approval_round = v_round
   where id = v_inv.id;

  insert into spend.audit_log (company_id, actor_user_id, actor_member_id, action, entity_type, entity_id, detail)
  values (v_inv.company_id, auth.uid(), v_member.id,
          case when v_inv.status = 'sent_back' then 'invoice.resubmitted' else 'invoice.submitted' end,
          'invoices', v_inv.id::text, jsonb_build_object('round', v_round, 'approval_chain', v_chain));

  v_next := spend.route_invoice_approvals(v_inv.id);
  select approval_chain into v_chain from spend.invoices where id = v_inv.id;

  return jsonb_build_object('invoice_id', v_inv.id, 'status', 'needs_approval', 'round', v_round,
                            'approval_chain', to_jsonb(v_chain), 'next_approver_member_id', v_next);
end;
$$;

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

  if p_decision = 'approved' and v_member.approval_limit_cents is not null and v_inv.total_cents > v_member.approval_limit_cents then
    raise exception 'invoice total is over your approval limit' using errcode = '42501';
  end if;
  perform spend.route_invoice_approvals(v_inv.id);
  select * into v_inv from spend.invoices where id = p_invoice_id;

  -- First unresolved step in the current round.
  select s.idx::integer - 1, s.member_id into v_step, v_next
    from unnest(v_inv.approval_chain) with ordinality as s(member_id, idx)
   where not exists (
     select 1 from spend.approvals a
      where a.invoice_id = v_inv.id and a.round = v_inv.approval_round and a.step_index = s.idx - 1 and a.decision in ('approved', 'skipped'))
   order by s.idx
   limit 1;

  if v_next is null or v_next <> v_member.id then
    raise exception 'this invoice is not waiting on you' using errcode = '42501';
  end if;

  if p_decision = 'sent_back' and coalesce(trim(p_note), '') = '' then
    raise exception 'a note is required to send an invoice back' using errcode = '22023';
  end if;

  insert into spend.approvals (company_id, invoice_id, round, step_index, approver_member_id, approver_role, decision, note, via)
  values (v_inv.company_id, v_inv.id, v_inv.approval_round, v_step, v_member.id, v_member.role, p_decision::text, nullif(trim(p_note), ''), p_via);

  if p_decision = 'approved' then
    v_following := spend.route_invoice_approvals(v_inv.id);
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

-- Repair pending chains without rewriting any historical decision.
do $$ declare inv record; begin
  for inv in select id from spend.invoices where status = 'needs_approval' loop
    if spend.route_invoice_approvals(inv.id) is null
       and exists(select 1 from spend.approvals a join spend.invoices i on i.id = a.invoice_id
         where i.id = inv.id and a.round = i.approval_round and a.decision = 'approved') then
      update spend.invoices set status = 'scheduled' where id = inv.id;
      insert into spend.audit_log(company_id, action, entity_type, entity_id, detail)
      select company_id, 'invoice.approval_routing_completed', 'invoices', id::text,
        jsonb_build_object('round', approval_round, 'status', 'scheduled') from spend.invoices where id = inv.id;
    end if;
  end loop;
end $$;
