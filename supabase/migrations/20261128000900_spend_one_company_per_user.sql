-- Phase 2 decisions (Samarth, 2026-11-28):
--   1. Sign-up is invite-only (unchanged): admins invite, first sign-in links.
--   2. A company has any number of members, each with their own role and
--      property scope. A user belongs to ONE company for now (no company
--      switcher in the app). This may change; when it does, drop the
--      company pick in claim_invites below and add a switcher.

-- A member's property scope must stay inside the member's company, however
-- the rows are written.
alter table spend.members add constraint members_company_id_id_key unique (company_id, id);
alter table spend.member_properties
  add constraint member_properties_member_company_fk
    foreign key (company_id, member_id) references spend.members (company_id, id) on delete cascade,
  add constraint member_properties_property_company_fk
    foreign key (company_id, property_id) references spend.properties (company_id, id) on delete cascade;

-- One company per user: claim pending invites only in the company the user
-- already belongs to or, for a new user, the company with the oldest pending
-- invite. Invites from other companies stay pending (visible to their admins
-- as "Invited").
create or replace function spend.claim_invites()
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_company uuid;
  v_count integer;
begin
  if auth.uid() is null or v_email = '' then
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
