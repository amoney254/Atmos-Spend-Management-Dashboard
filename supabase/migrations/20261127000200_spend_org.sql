-- Org: companies (foundation), roles, members, properties, departments.
-- Plus the helpers every RLS policy uses.

-- What each role may do, per company. requires_mfa is on for every role that
-- approves or pays (TOTP via Supabase MFA, enforced in spend.decide_invoice
-- and by the app's MFA gate).
create table spend.roles (
  company_id uuid not null references spend.companies (id) on delete restrict,
  role spend.member_role not null,
  label text not null,
  can_approve boolean not null default false,
  can_pay boolean not null default false,
  can_create_invoices boolean not null default false,
  can_manage_settings boolean not null default false,
  requires_mfa boolean generated always as (can_approve or can_pay) stored,
  updated_at timestamptz not null default now(),
  primary key (company_id, role)
);

create table spend.members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  user_id uuid references auth.users (id) on delete set null,   -- null until the invite is accepted
  seed_key text,                                                 -- stable demo id ('u-amanda'); null for real users
  name text not null,
  email text not null check (email = lower(email)),
  role spend.member_role not null,
  title text not null default '',
  all_properties boolean not null default false,                 -- false = only member_properties
  approval_limit_cents bigint check (approval_limit_cents is null or approval_limit_cents >= 0), -- null = unlimited, 0 = cannot approve
  status spend.member_status not null default 'invited',
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, email),
  unique (company_id, seed_key),
  unique (company_id, user_id),
  foreign key (company_id, role) references spend.roles (company_id, role)
);
create index members_user_idx on spend.members (user_id) where user_id is not null;

create table spend.properties (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references spend.companies (id) on delete restrict,
  code text not null check (code ~ '^[A-Z]{3}-[A-Z]{3}$'),
  name text not null,
  short_name text not null,
  city text not null,
  state text not null,
  region text not null,
  brand text not null,
  rooms integer not null check (rooms > 0),
  gm_member_id uuid references spend.members (id),
  outlets jsonb not null default '[]'::jsonb,       -- [{id, name}] restaurants/bars (Sage dimension)
  details jsonb not null default '{}'::jsonb,       -- statistical figures from Sage Intacct (occupancy, headcount, budgets)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, code),
  unique (company_id, id)
);

-- Property scope for members without all_properties (e.g. a Midtown GM).
create table spend.member_properties (
  company_id uuid not null references spend.companies (id) on delete restrict,
  member_id uuid not null references spend.members (id) on delete cascade,
  property_id uuid not null references spend.properties (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_id, property_id)
);
create index member_properties_property_idx on spend.member_properties (property_id);

create table spend.departments (
  company_id uuid not null references spend.companies (id) on delete restrict,
  code spend.usali_department not null,
  name text not null,
  primary key (company_id, code)
);

-- Every new company gets the default role catalogue and USALI departments.
create or replace function spend.init_company()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into spend.roles (company_id, role, label, can_approve, can_pay, can_create_invoices, can_manage_settings) values
    (new.id, 'admin',               'Admin',               true,  true,  true,  true),
    (new.id, 'cfo',                 'CFO',                 true,  true,  true,  true),
    (new.id, 'regional_controller', 'Regional Controller', true,  true,  true,  true),
    (new.id, 'ap_manager',          'AP Manager',          true,  true,  true,  false),
    (new.id, 'ap_clerk',            'AP Clerk',            false, false, true,  false),
    (new.id, 'general_manager',     'General Manager',     true,  false, true,  false),
    (new.id, 'department_head',     'Department Head',     false, false, true,  false),
    (new.id, 'viewer',              'Viewer',              false, false, false, false);
  insert into spend.departments (company_id, code, name) values
    (new.id, 'rooms', 'Rooms'), (new.id, 'fnb', 'Food & Beverage'), (new.id, 'ag', 'Administrative & General'),
    (new.id, 'sm', 'Sales & Marketing'), (new.id, 'utilities', 'Utilities'), (new.id, 'its', 'Information & Telecom Systems'),
    (new.id, 'pom', 'Property Operations & Maintenance'), (new.id, 'nonop', 'Non-operating'), (new.id, 'capex', 'Capital expenditure');
  return new;
end;
$$;
create trigger companies_init after insert on spend.companies
  for each row execute function spend.init_company();

-- --------------------------------------------------------------------------
-- RLS helpers. SECURITY DEFINER so policies can read membership without
-- recursing through members' own RLS. All are STABLE and pin search_path.
-- --------------------------------------------------------------------------

-- Companies the signed-in user is an active member of.
create or replace function spend.my_company_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select m.company_id from spend.members m where m.user_id = auth.uid() and m.status = 'active'
$$;

create or replace function spend.my_member_id(p_company uuid)
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select m.id from spend.members m where m.user_id = auth.uid() and m.company_id = p_company and m.status = 'active'
$$;

create or replace function spend.my_role(p_company uuid)
returns spend.member_role
language sql stable security definer
set search_path = ''
as $$
  select m.role from spend.members m where m.user_id = auth.uid() and m.company_id = p_company and m.status = 'active'
$$;

-- Property ids the user can see in a company (every property when all_properties).
create or replace function spend.my_property_ids(p_company uuid)
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select p.id
    from spend.members m
    join spend.properties p on p.company_id = m.company_id
   where m.user_id = auth.uid() and m.company_id = p_company and m.status = 'active'
     and (m.all_properties or exists (select 1 from spend.member_properties mp where mp.member_id = m.id and mp.property_id = p.id))
$$;

-- True when the user may see a row owned by p_property (or allocated across
-- p_allocated). Rows with no property (Group-level) need all_properties.
create or replace function spend.can_see_property(p_company uuid, p_property uuid, p_allocated uuid[] default '{}')
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from spend.members m
     where m.user_id = auth.uid() and m.company_id = p_company and m.status = 'active'
       and (
         m.all_properties
         or exists (
           select 1 from spend.member_properties mp
            where mp.member_id = m.id
              and (mp.property_id = p_property or mp.property_id = any (coalesce(p_allocated, '{}')))
         )
       )
  )
$$;

create or replace function spend.has_role(p_company uuid, p_roles spend.member_role[])
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(spend.my_role(p_company) = any (p_roles), false)
$$;

create or replace function spend.can_manage_settings(p_company uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from spend.members m join spend.roles r on r.company_id = m.company_id and r.role = m.role
     where m.user_id = auth.uid() and m.company_id = p_company and m.status = 'active' and r.can_manage_settings
  )
$$;

-- The session's authenticator assurance level is aal2 (TOTP verified).
create or replace function spend.mfa_verified()
returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
$$;

-- --------------------------------------------------------------------------
-- Triggers
-- --------------------------------------------------------------------------

create trigger roles_touch before update on spend.roles for each row execute function spend.touch_updated_at();
create trigger members_touch before update on spend.members for each row execute function spend.touch_updated_at();
create trigger properties_touch before update on spend.properties for each row execute function spend.touch_updated_at();

create trigger roles_audit after insert or update or delete on spend.roles for each row execute function spend.audit_row();
create trigger members_audit after insert or update or delete on spend.members for each row execute function spend.audit_row();
create trigger member_properties_audit after insert or delete on spend.member_properties for each row execute function spend.audit_row();
create trigger properties_audit after insert or update or delete on spend.properties for each row execute function spend.audit_row();

-- --------------------------------------------------------------------------
-- RLS
-- --------------------------------------------------------------------------

alter table spend.roles enable row level security;
alter table spend.members enable row level security;
alter table spend.properties enable row level security;
alter table spend.member_properties enable row level security;
alter table spend.departments enable row level security;

create policy companies_select on spend.companies for select to authenticated
  using (id in (select spend.my_company_ids()));
create policy companies_update on spend.companies for update to authenticated
  using (spend.can_manage_settings(id)) with check (spend.can_manage_settings(id));

-- Group-level history: only members who see every property.
create policy audit_log_select on spend.audit_log for select to authenticated
  using (spend.can_see_property(company_id, null));

create policy roles_select on spend.roles for select to authenticated
  using (company_id in (select spend.my_company_ids()));
create policy roles_update on spend.roles for update to authenticated
  using (spend.can_manage_settings(company_id)) with check (spend.can_manage_settings(company_id));

-- Teammates are visible company-wide (approval chains name them).
create policy members_select on spend.members for select to authenticated
  using (company_id in (select spend.my_company_ids()));
create policy members_insert on spend.members for insert to authenticated
  with check (spend.can_manage_settings(company_id));
create policy members_update on spend.members for update to authenticated
  using (spend.can_manage_settings(company_id)) with check (spend.can_manage_settings(company_id));

create policy properties_select on spend.properties for select to authenticated
  using (spend.can_see_property(company_id, id));
create policy properties_write on spend.properties for update to authenticated
  using (spend.can_manage_settings(company_id)) with check (spend.can_manage_settings(company_id));

create policy member_properties_select on spend.member_properties for select to authenticated
  using (company_id in (select spend.my_company_ids()));
create policy member_properties_insert on spend.member_properties for insert to authenticated
  with check (spend.can_manage_settings(company_id));
create policy member_properties_delete on spend.member_properties for delete to authenticated
  using (spend.can_manage_settings(company_id));

create policy departments_select on spend.departments for select to authenticated
  using (company_id in (select spend.my_company_ids()));
