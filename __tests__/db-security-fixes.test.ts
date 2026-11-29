// @vitest-environment node
//
// Fixes from the PR #2 security review, against the real migrations + demo
// seed in PGlite:
//   1. settings changes (members, roles, approval rules, other settings
//      tables) need MFA and go through checked functions;
//   2. claim_invites() needs a confirmed email;
//   3. no self-approval: the creator is the caller, the server picks the
//      chain, the creator can't decide, nobody approves twice;
// plus resubmit rounds, line-item permissions and the truncate guard.

import type { PGlite } from "@electric-sql/pglite";
import { asUser, authUserId, createTestDb } from "./db-helpers";
import { DEMO_COMPANY_ID, invoiceId, memberId, propertyId } from "@/lib/db/seed-sql";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
}, 120_000);

afterAll(async () => {
  await db?.close();
});

const C = DEMO_COMPANY_ID;
const who = (key: string, aal: "aal1" | "aal2" = "aal1") => ({ sub: authUserId(key), aal });
const amanda = who("u-amanda"); // Regional Controller: manages settings
const amanda2 = who("u-amanda", "aal2");
const marcus2 = who("u-marcus", "aal2"); // CFO: manages settings
const priya2 = who("u-priya", "aal2"); // AP Manager
const jordan = who("u-jordan"); // AP Clerk
const dana2 = who("u-dana", "aal2"); // Midtown GM
const nina = who("u-nina"); // Viewer

const q = async <T>(claims: object, sql: string, params: unknown[] = []) => asUser(db, claims, async (tx) => (await tx.query<T>(sql, params)).rows);
const one = async <T>(claims: object, sql: string, params: unknown[] = []) => (await q<T>(claims, sql, params))[0];
const lastAudit = async (action: string, entity: string) =>
  (await db.query<{ actor_member_id: string; detail: Record<string, unknown> }>("select actor_member_id, detail from spend.audit_log where action = $1 and entity_id = $2 order by id desc limit 1", [action, entity])).rows[0];

describe("1. settings need MFA and checked functions", () => {
  it("a settings manager on a password-only session can't raise their own access (the reviewed exploit)", async () => {
    await expect(q(amanda, "update spend.members set role = 'admin', approval_limit_cents = null where id = $1", [memberId("u-amanda")])).rejects.toThrow(/permission denied/);
    await expect(q(amanda2, "update spend.members set role = 'admin', approval_limit_cents = null where id = $1", [memberId("u-amanda")])).rejects.toThrow(/permission denied/);
    await expect(q(amanda2, "select spend.update_member_access($1, 'admin', '', true, '{}', null)", [memberId("u-amanda")])).rejects.toThrow(/your own access/);
    const me = (await db.query<{ role: string; approval_limit_cents: string }>("select role, approval_limit_cents from spend.members where id = $1", [memberId("u-amanda")])).rows[0];
    expect(me).toEqual({ role: "regional_controller", approval_limit_cents: 25000000 });
  });

  it("member admin functions need aal2", async () => {
    await expect(q(amanda, "select spend.update_member_access($1, 'viewer', '', true, '{}', 0)", [memberId("u-jordan")])).rejects.toThrow(/mfa_required/);
    await expect(q(amanda, "select spend.set_member_status($1, 'deactivated')", [memberId("u-nina")])).rejects.toThrow(/mfa_required/);
    await expect(q(amanda, "select spend.invite_member($1, 'x@hotelify.com', 'X', 'viewer', '', true, '{}', 0)", [C])).rejects.toThrow(/mfa_required/);
    // Non-managers still get the plain refusal.
    await expect(q(jordan, "select spend.invite_member($1, 'x@hotelify.com', 'X', 'viewer', '', true, '{}', 0)", [C])).rejects.toThrow(/only admins/);
  });

  it("the unchecked member functions and the chain resolver aren't callable by clients", async () => {
    await expect(q(amanda2, "select spend.update_member_access_checked($1, 'viewer', '', true, '{}', 0)", [memberId("u-jordan")])).rejects.toThrow(/permission denied/);
    await expect(q(amanda2, "select spend.resolve_approval_chain($1)", [invoiceId("B-1001")])).rejects.toThrow(/permission denied/);
    await expect(q(amanda2, "select spend.assert_settings_mfa($1)", [C])).rejects.toThrow(/permission denied/);
  });

  it("roles can't be written directly", async () => {
    await expect(q(amanda2, "update spend.roles set can_approve = true, can_pay = true where company_id = $1 and role = 'viewer'", [C])).rejects.toThrow(/permission denied/);
  });

  it("spend.update_role: aal2, never your own role, only admins touch settings rights; audited", async () => {
    const call = (claims: object, role: string, approve: boolean, pay: boolean, create: boolean, settings: boolean) =>
      q(claims, "select spend.update_role($1, $2::spend.member_role, $3, $4, $5, $6, $7)", [C, role, "Label", approve, pay, create, settings]);
    await expect(call(amanda, "viewer", true, false, false, false)).rejects.toThrow(/mfa_required/);
    await expect(call(jordan, "viewer", true, false, false, false)).rejects.toThrow(/only admins/);
    await expect(call(amanda2, "regional_controller", true, true, true, true)).rejects.toThrow(/your own role/);
    await expect(call(amanda2, "viewer", false, false, false, true)).rejects.toThrow(/only an admin/);
    await expect(call(amanda2, "admin", true, true, true, true)).rejects.toThrow(/only an admin/);
    await call(amanda2, "viewer", true, false, false, false);
    expect((await db.query<{ can_approve: boolean; requires_mfa: boolean }>("select can_approve, requires_mfa from spend.roles where company_id = $1 and role = 'viewer'", [C])).rows[0]).toEqual({ can_approve: true, requires_mfa: true });
    const audit = await lastAudit("role.changed", "viewer");
    expect(audit.actor_member_id).toBe(memberId("u-amanda"));
    expect(audit.detail).toMatchObject({ can_approve: { from: false, to: true }, aal: "aal2" });
    await call(marcus2, "viewer", false, false, false, false);
  });

  it("approval rules: no direct writes; spend.save_approval_rule needs a settings manager with aal2; audited", async () => {
    await expect(q(amanda2, "insert into spend.approval_rules (company_id, name, steps) values ($1, 'x', '[]')", [C])).rejects.toThrow(/permission denied/);
    await expect(q(amanda2, "update spend.approval_rules set active = false where company_id = $1", [C])).rejects.toThrow(/permission denied/);

    const save = (claims: object, id: string | null, groups: unknown, steps: unknown, active = true) =>
      one<{ id: string }>(claims, "select spend.save_approval_rule($1, $2, 'Big F&B', 9, $3::jsonb, $4::jsonb, $5) as id", [C, id, JSON.stringify(groups), JSON.stringify(steps), active]);
    const steps = [{ kind: "role", role: "CFO", mode: "any" }];
    await expect(save(amanda, null, [], steps)).rejects.toThrow(/mfa_required/);
    await expect(save(priya2, null, [], steps)).rejects.toThrow(/only admins/);
    await expect(save(amanda2, null, [], [])).rejects.toThrow(/at least one approval step/);
    await expect(save(amanda2, null, [{ kind: "gl-is-capex" }], steps)).rejects.toThrow(/list of lists/);

    const { id } = await save(amanda2, null, [[{ kind: "department-is", department: "fnb" }, { kind: "amount-over", amount: 50_000 }]], steps, false);
    expect((await lastAudit("approval_rule.created", id)).actor_member_id).toBe(memberId("u-amanda"));
    await save(marcus2, id, [[{ kind: "department-is", department: "fnb" }]], steps, false);
    expect((await lastAudit("approval_rule.changed", id)).detail).toMatchObject({ before: expect.objectContaining({ name: "Big F&B" }) });
  });

  it("companies, properties, policies and USALI mappings need aal2", async () => {
    expect(await q(amanda, "update spend.companies set name = name where id = $1 returning id", [C])).toHaveLength(0);
    expect(await q(amanda2, "update spend.companies set name = name where id = $1 returning id", [C])).toHaveLength(1);
    expect(await q(amanda, "update spend.properties set rooms = rooms where id = $1 returning id", [propertyId("NYC-MID")])).toHaveLength(0);
    expect(await q(amanda2, "update spend.properties set rooms = rooms where id = $1 returning id", [propertyId("NYC-MID")])).toHaveLength(1);
    expect(await q(amanda, "update spend.policies set updated_at = updated_at where company_id = $1 returning id", [C])).toHaveLength(0);
    expect((await q(amanda2, "update spend.policies set updated_at = updated_at where company_id = $1 returning id", [C])).length).toBeGreaterThan(0);
    expect(await q(amanda, "update spend.usali_mappings set company_id = company_id where company_id = $1 returning 1", [C])).toHaveLength(0);
  });

  it("settings managers must enrol MFA even if their role doesn't approve or pay", async () => {
    await db.query("update spend.roles set can_approve = false, can_pay = false where company_id = $1 and role = 'cfo'", [C]);
    const [m] = await q<{ requires_mfa: boolean }>(who("u-marcus"), "select requires_mfa from spend.my_memberships()");
    expect(m.requires_mfa).toBe(true);
    await db.query("update spend.roles set can_approve = true, can_pay = true where company_id = $1 and role = 'cfo'", [C]);
  });
});

describe("2. claim_invites needs a confirmed email", () => {
  const sub = "00000000-0000-4000-8000-0000000000e1";
  const email = "seat.thief@hotelify.com";

  beforeAll(async () => {
    await db.query("insert into spend.members (company_id, name, email, role, status) values ($1, 'Invited Person', $2, 'ap_manager', 'invited')", [C, email]);
    await db.query("insert into auth.users (id, email) values ($1, $2)", [sub, email]);
  });

  it("an unconfirmed sign-up with an invited address claims nothing, even with the email in its JWT", async () => {
    expect((await one<{ n: number }>({ sub, email }, "select spend.claim_invites() as n")).n).toBe(0);
    expect((await db.query("select 1 from spend.members where email = $1 and user_id is null and status = 'invited'", [email])).rows).toHaveLength(1);
  });

  it("the JWT email claim is ignored; the confirmed auth.users email is used", async () => {
    const other = "00000000-0000-4000-8000-0000000000e2";
    await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, 'someone.else@example.com', now())", [other]);
    expect((await one<{ n: number }>({ sub: other, email }, "select spend.claim_invites() as n")).n).toBe(0);
  });

  it("once the email is confirmed, the invite is claimed", async () => {
    await db.query("update auth.users set email_confirmed_at = now() where id = $1", [sub]);
    expect((await one<{ n: number }>({ sub }, "select spend.claim_invites() as n")).n).toBe(1);
  });
});

describe("3. no self-approval", () => {
  const draft = (claims: object, createdBy: string, extra: { chain?: string[]; cents?: number; department?: string; property?: string } = {}) =>
    one<{ id: string }>(
      claims,
      `insert into spend.invoices (company_id, vendor_id, property_id, department, subtotal_cents, total_cents, invoice_date, due_date, period, created_by, approval_chain)
       values ($1, (select v.id from spend.vendors v join spend.invoices i on i.vendor_id = v.id where v.company_id = $1 and i.status = 'paid' order by v.seed_key limit 1),
               $2, $3::spend.usali_department, $4, $4, '2026-11-01', '2026-11-30', '2026-11', $5, $6::uuid[])
       returning id`,
      [C, extra.property ?? propertyId("NYC-MID"), extra.department ?? "fnb", extra.cents ?? 5_000_00, createdBy, extra.chain ?? []]
    );
  const submit = (claims: object, id: string) => one<{ r: { approval_chain: string[]; round: number; status: string } }>(claims, "select spend.submit_invoice($1) as r", [id]).then((x) => x.r);
  const decide = (claims: object, id: string, decision: "approved" | "sent_back", note: string | null = null) =>
    one<{ r: { status: string } }>(claims, "select spend.decide_invoice($1, $2, $3, null) as r", [id, decision, note]).then((x) => x.r);

  it("an invoice is inserted as the caller's own draft, with no chain", async () => {
    await expect(draft(jordan, memberId("u-amanda"))).rejects.toThrow(/row-level security/);
    await expect(draft(jordan, memberId("u-jordan"), { chain: [memberId("u-jordan")] })).rejects.toThrow(/row-level security/);
    expect((await draft(jordan, memberId("u-jordan"))).id).toBeTruthy();
  });

  it("invoices can't be updated directly (chain, status or creator)", async () => {
    const { id } = await draft(jordan, memberId("u-jordan"));
    await expect(q(jordan, "update spend.invoices set approval_chain = $2::uuid[] where id = $1", [id, [memberId("u-jordan")]])).rejects.toThrow(/permission denied/);
  });

  it("the server computes the chain from approval_rules", async () => {
    const small = await draft(jordan, memberId("u-jordan"));
    expect((await submit(jordan, small.id)).approval_chain).toEqual([memberId("u-dana")]);
    const big = await draft(jordan, memberId("u-jordan"), { cents: 50_000_00 });
    expect((await submit(jordan, big.id)).approval_chain).toEqual([memberId("u-dana"), memberId("u-amanda")]);
    const capex = await draft(jordan, memberId("u-jordan"), { department: "capex", cents: 150_000_00 });
    expect((await submit(jordan, capex.id)).approval_chain).toEqual([memberId("u-dana"), memberId("u-amanda"), memberId("u-marcus")]);
    expect(await lastAudit("invoice.submitted", capex.id)).toBeDefined();
  });

  it("the chain never includes the creator", async () => {
    const { id } = await draft(dana2, memberId("u-dana"), { cents: 50_000_00 });
    // GM step: Dana is the GM but created it, so it falls back to the AP Manager.
    expect((await submit(dana2, id)).approval_chain).toEqual([memberId("u-priya"), memberId("u-amanda")]);
  });

  it("only roles that create invoices submit, and only drafts or sent-back invoices", async () => {
    const { id } = await draft(jordan, memberId("u-jordan"));
    await expect(submit(nina, id)).rejects.toThrow(/cannot submit/);
    await submit(jordan, id);
    await expect(submit(jordan, id)).rejects.toThrow(/only drafts and sent-back/);
  });

  it("the creator can't approve their own invoice (seeded B-1003: Priya created it and is step 0)", async () => {
    await expect(decide(priya2, invoiceId("B-1003"), "approved")).rejects.toThrow(/you created/);
  });

  it("one person can't approve two steps of the same round", async () => {
    // A chain the server would never build (inserted as the table owner).
    const { id } = (await db.query<{ id: string }>(
      `insert into spend.invoices (company_id, property_id, department, subtotal_cents, total_cents, invoice_date, due_date, period, status, created_by, approval_chain)
       values ($1, $2, 'fnb', 100000, 100000, '2026-11-01', '2026-11-30', '2026-11', 'needs_approval', $3, $4::uuid[]) returning id`,
      [C, propertyId("NYC-MID"), memberId("u-jordan"), [memberId("u-dana"), memberId("u-dana")]]
    )).rows[0];
    expect(await decide(dana2, id, "approved")).toMatchObject({ status: "needs_approval" });
    await expect(decide(dana2, id, "approved")).rejects.toThrow(/already approved/);
  });

  it("resubmitting a sent-back invoice starts a new round; earlier approvals don't count", async () => {
    const { id } = await draft(jordan, memberId("u-jordan"), { cents: 20_000_00 });
    await submit(jordan, id);
    await decide(dana2, id, "approved");
    await decide(amanda2, id, "sent_back", "Wrong GL");
    const again = await submit(jordan, id);
    expect(again).toMatchObject({ status: "needs_approval", round: 2 });
    expect(await lastAudit("invoice.resubmitted", id)).toBeDefined();
    // Amanda can't skip ahead: Dana must approve again in round 2.
    await expect(decide(amanda2, id, "approved")).rejects.toThrow(/not waiting on you/);
    await decide(dana2, id, "approved");
    expect(await decide(amanda2, id, "approved")).toMatchObject({ status: "scheduled" });
  });
});

describe("should-fix items", () => {
  it("a Viewer can't add line items to a draft; an AP clerk can", async () => {
    const { id } = await one<{ id: string }>(jordan,
      "insert into spend.invoices (company_id, department, subtotal_cents, total_cents, invoice_date, due_date, period, created_by) values ($1, 'fnb', 1000, 1000, '2026-11-01', '2026-11-30', '2026-11', $2) returning id",
      [C, memberId("u-jordan")]);
    const add = (claims: object, pos: number) =>
      q(claims, "insert into spend.invoice_line_items (company_id, invoice_id, position, description, unit_price_cents, amount_cents) values ($1, $2, $3, 'Thing', 1000, 1000)", [C, id, pos]);
    await expect(add(nina, 0)).rejects.toThrow(/row-level security/);
    await add(jordan, 0);
  });

  it("sync_log can't be truncated, even by the owner", async () => {
    await expect(db.query("truncate spend.sync_log")).rejects.toThrow();
  });

  it("every single-column foreign key in spend has an index", async () => {
    const r = await db.query<{ tbl: string; col: string }>(`
      select c.conrelid::regclass::text as tbl, a.attname as col
        from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
       where c.contype = 'f' and array_length(c.conkey, 1) = 1 and c.connamespace = 'spend'::regnamespace
         and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])`);
    expect(r.rows).toEqual([]);
  });
});
