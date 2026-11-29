// @vitest-environment node
//
// Many members in one company. A fresh company (Harbor Hotels) with three
// properties: the group admin invites several people with different roles
// and property scopes, they sign in and claim their invites, and each sees
// exactly their slice of the data. Runs the real migrations in PGlite.

import type { PGlite } from "@electric-sql/pglite";
import { asUser, authUserId, count, createTestDb } from "./db-helpers";

let db: PGlite;

const C = "00000000-0000-4000-8000-00000000aa01";
const P = { mid: "00000000-0000-4000-8000-00000000ab01", bkn: "00000000-0000-4000-8000-00000000ab02", jfk: "00000000-0000-4000-8000-00000000ab03" };
const uid = (n: number) => `00000000-0000-4000-8000-0000000ac${String(n).padStart(3, "0")}`;

// Who gets invited, and what each should see.
const PEOPLE = {
  admin: { sub: uid(1), email: "owner@harbor.example", aal: "aal2" as const },
  midGm: { sub: uid(2), email: "gm.midtown@harbor.example" },
  bknGm: { sub: uid(3), email: "gm.brooklyn@harbor.example" },
  controller: { sub: uid(4), email: "controller@harbor.example" },
  viewer: { sub: uid(5), email: "auditor@harbor.example" },
  clerk: { sub: uid(6), email: "clerk@harbor.example" },
};

type InviteArgs = { name: string; email: string; role: string; all?: boolean; codes?: string[]; limitCents?: number | null };
// spend.invite_member(company, email, name, role, title, all_properties, property_codes, approval_limit_cents)
const invite = (claims: object, a: InviteArgs) =>
  asUser(db, claims, async (tx) =>
    (await tx.query<{ id: string }>("select spend.invite_member($1, $2, $3, $4::spend.member_role, null, $5, $6::text[], $7) as id", [C, a.email, a.name, a.role, a.all ?? false, a.codes ?? [], a.limitCents ?? null])).rows[0].id
  );

const signIn = async (who: { sub: string; email: string }) => {
  await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now()) on conflict do nothing", [who.sub, who.email]);
  return asUser(db, who, async (tx) => (await tx.query<{ n: number }>("select spend.claim_invites() as n")).rows[0].n);
};

const visible = (who: { sub: string }) =>
  asUser(db, { sub: who.sub, aal: "aal2" }, async (tx) => ({
    properties: (await tx.query<{ code: string }>("select code from spend.properties order by code")).rows.map((r) => r.code),
    invoices: (await tx.query<{ description: string }>("select description from spend.invoices order by description")).rows.map((r) => r.description),
    members: await count(tx, "select * from spend.members"),
    audit: await count(tx, "select * from spend.audit_log"),
  }));

beforeAll(async () => {
  db = await createTestDb(); // includes Hotelify, so we also check the two companies stay apart
  await db.exec(`
    insert into spend.companies (id, name, slug) values ('${C}', 'Harbor Hotels', 'harbor-hotels');
    insert into spend.properties (id, company_id, code, name, short_name, city, state, region, brand, rooms) values
      ('${P.mid}', '${C}', 'HBR-MID', 'Harbor Midtown', 'Midtown', 'New York', 'NY', 'Northeast', 'Harbor', 200),
      ('${P.bkn}', '${C}', 'HBR-BKN', 'Harbor Brooklyn', 'Brooklyn', 'New York', 'NY', 'Northeast', 'Harbor', 150),
      ('${P.jfk}', '${C}', 'HBR-JFK', 'Harbor JFK', 'JFK', 'New York', 'NY', 'Northeast', 'Harbor', 300);
    insert into spend.invoices (company_id, property_id, allocated_property_ids, department, subtotal_cents, total_cents, invoice_date, due_date, period, description) values
      ('${C}', '${P.mid}', '{}', 'fnb', 1000, 1000, '2026-11-01', '2026-12-01', '2026-11', 'midtown'),
      ('${C}', '${P.bkn}', '{}', 'fnb', 1000, 1000, '2026-11-01', '2026-12-01', '2026-11', 'brooklyn'),
      ('${C}', '${P.jfk}', '{}', 'fnb', 1000, 1000, '2026-11-01', '2026-12-01', '2026-11', 'jfk'),
      ('${C}', null, '{${P.mid},${P.jfk}}', 'ag', 1000, 1000, '2026-11-01', '2026-12-01', '2026-11', 'shared midtown+jfk'),
      ('${C}', null, '{}', 'ag', 1000, 1000, '2026-11-01', '2026-12-01', '2026-11', 'group');
    -- The first admin is set up by hand (SQL editor), as docs/BACKEND.md describes.
    insert into spend.members (company_id, name, email, role, all_properties, status)
      values ('${C}', 'Harbor Owner', '${PEOPLE.admin.email}', 'admin', true, 'invited');
  `);
  expect(await signIn(PEOPLE.admin)).toBe(1);

  const admin = { ...PEOPLE.admin, aal: "aal2" as const };
  await invite(admin, { name: "Mia Midtown", email: PEOPLE.midGm.email, role: "general_manager", codes: ["HBR-MID"], limitCents: 2_500_000 });
  await invite(admin, { name: "Ben Brooklyn", email: PEOPLE.bknGm.email, role: "general_manager", codes: ["HBR-BKN"], limitCents: 2_500_000 });
  await invite(admin, { name: "Cora Controller", email: PEOPLE.controller.email, role: "regional_controller", codes: ["HBR-MID", "HBR-BKN"], limitCents: 25_000_000 });
  await invite(admin, { name: "Vic Viewer", email: PEOPLE.viewer.email, role: "viewer", all: true, limitCents: 0 });
  await invite(admin, { name: "Cal Clerk", email: PEOPLE.clerk.email, role: "ap_clerk", codes: ["HBR-JFK"], limitCents: 0 });
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("several members in one company", () => {
  it("the admin's invites show up for the whole company, each with its own role and scope", async () => {
    const rows = await asUser(db, PEOPLE.admin, async (tx) =>
      (
        await tx.query<{ email: string; role: string; status: string; all_properties: boolean; codes: string[] }>(
          `select m.email, m.role, m.status, m.all_properties,
                  coalesce(array(select p.code from spend.member_properties mp join spend.properties p on p.id = mp.property_id where mp.member_id = m.id order by p.code), '{}') as codes
             from spend.members m order by m.email`
        )
      ).rows
    );
    expect(rows).toEqual([
      { email: PEOPLE.viewer.email, role: "viewer", status: "invited", all_properties: true, codes: [] },
      { email: PEOPLE.clerk.email, role: "ap_clerk", status: "invited", all_properties: false, codes: ["HBR-JFK"] },
      { email: PEOPLE.controller.email, role: "regional_controller", status: "invited", all_properties: false, codes: ["HBR-BKN", "HBR-MID"] },
      { email: PEOPLE.bknGm.email, role: "general_manager", status: "invited", all_properties: false, codes: ["HBR-BKN"] },
      { email: PEOPLE.midGm.email, role: "general_manager", status: "invited", all_properties: false, codes: ["HBR-MID"] },
      { email: PEOPLE.admin.email, role: "admin", status: "active", all_properties: true, codes: [] },
    ]);
  });

  it("each invitee is linked on first sign-in", async () => {
    for (const who of [PEOPLE.midGm, PEOPLE.bknGm, PEOPLE.controller, PEOPLE.viewer, PEOPLE.clerk]) expect(await signIn(who)).toBe(1);
    expect(await count(db, `select * from spend.members where company_id = '${C}' and status = 'active' and user_id is not null`)).toBe(6);
  });

  it("the group admin sees everything", async () => {
    expect(await visible(PEOPLE.admin)).toEqual({
      properties: ["HBR-BKN", "HBR-JFK", "HBR-MID"],
      invoices: ["brooklyn", "group", "jfk", "midtown", "shared midtown+jfk"],
      members: 6,
      audit: expect.any(Number),
    });
    expect((await visible(PEOPLE.admin)).audit).toBeGreaterThan(0);
  });

  it("the Midtown GM sees only Midtown (plus invoices shared with it)", async () => {
    expect(await visible(PEOPLE.midGm)).toEqual({ properties: ["HBR-MID"], invoices: ["midtown", "shared midtown+jfk"], members: 6, audit: 0 });
  });

  it("the Brooklyn GM in the same company sees only Brooklyn", async () => {
    expect(await visible(PEOPLE.bknGm)).toEqual({ properties: ["HBR-BKN"], invoices: ["brooklyn"], members: 6, audit: 0 });
  });

  it("a member scoped to two properties sees both, and nothing group-level", async () => {
    expect(await visible(PEOPLE.controller)).toEqual({ properties: ["HBR-BKN", "HBR-MID"], invoices: ["brooklyn", "midtown", "shared midtown+jfk"], members: 6, audit: 0 });
  });

  it("an all-properties viewer sees everything but can't invite", async () => {
    expect(await visible(PEOPLE.viewer)).toMatchObject({ properties: ["HBR-BKN", "HBR-JFK", "HBR-MID"], invoices: ["brooklyn", "group", "jfk", "midtown", "shared midtown+jfk"], members: 6 });
    await expect(invite(PEOPLE.viewer, { name: "X", email: "x@harbor.example", role: "viewer", all: true })).rejects.toThrow(/only admins/);
  });

  it("my_memberships returns one membership per person with their own role and scope", async () => {
    const rows = async (who: { sub: string }) => (await asUser(db, who, (tx) => tx.query<{ company_name: string; role: string; property_codes: string[] }>("select company_name, role, property_codes from spend.my_memberships()"))).rows;
    expect(await rows(PEOPLE.midGm)).toEqual([{ company_name: "Harbor Hotels", role: "general_manager", property_codes: ["HBR-MID"] }]);
    expect(await rows(PEOPLE.controller)).toEqual([{ company_name: "Harbor Hotels", role: "regional_controller", property_codes: ["HBR-BKN", "HBR-MID"] }]);
    expect(await rows(PEOPLE.admin)).toEqual([{ company_name: "Harbor Hotels", role: "admin", property_codes: [] }]);
  });

  it("the two companies stay apart", async () => {
    const harbor = await asUser(db, PEOPLE.admin, async (tx) => count(tx, "select * from spend.invoices where company_id <> $1", [C]));
    const hotelify = await asUser(db, { sub: authUserId("u-amanda") }, async (tx) => count(tx, "select * from spend.members where company_id = $1", [C]));
    expect({ harbor, hotelify }).toEqual({ harbor: 0, hotelify: 0 });
  });
});

describe("spend.invite_member", () => {
  const admin = PEOPLE.admin;

  it("only settings admins can invite", async () => {
    await expect(invite(PEOPLE.midGm, { name: "X", email: "x@harbor.example", role: "viewer", all: true })).rejects.toThrow(/only admins/);
    // An admin of another company isn't a member here at all.
    await expect(invite({ sub: authUserId("u-amanda") }, { name: "X", email: "x@harbor.example", role: "viewer", all: true })).rejects.toThrow(/not a member of this company/);
  });

  it("rejects duplicates, missing scope and other companies' properties", async () => {
    await expect(invite(admin, { name: "Again", email: "GM.Midtown@harbor.example", role: "viewer", all: true })).rejects.toThrow(/already a member/);
    await expect(invite(admin, { name: "No scope", email: "none@harbor.example", role: "viewer", codes: [] })).rejects.toThrow(/at least one property/);
    await expect(invite(admin, { name: "Wrong co", email: "wrong@harbor.example", role: "viewer", codes: ["NYC-MID"] })).rejects.toThrow(/unknown property/);
    await expect(invite(admin, { name: "Bad", email: "not-an-email", role: "viewer", all: true })).rejects.toThrow(/valid email/);
    // The scope table itself refuses another company's property.
    await expect(db.query(`insert into spend.member_properties (company_id, member_id, property_id) select '${C}', m.id, p.id from spend.members m, spend.properties p where m.email = $1 and p.code = 'NYC-MID'`, [PEOPLE.midGm.email])).rejects.toThrow(/foreign key/);
  });

  it("admins can't link an account by hand", async () => {
    await expect(asUser(db, admin, (tx) => tx.query(`insert into spend.members (company_id, user_id, name, email, role, status) values ($1, $2, 'Hijack', 'h@harbor.example', 'admin', 'active')`, [C, authUserId("u-dana")]))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, admin, (tx) => tx.query("update spend.members set user_id = $1 where email = $2", [authUserId("u-dana"), PEOPLE.viewer.email]))).rejects.toThrow(/permission denied/);
  });

  it("admins can deactivate one member without touching the others", async () => {
    const id = (await db.query<{ id: string }>("select id from spend.members where email = $1", [PEOPLE.clerk.email])).rows[0].id;
    await expect(asUser(db, PEOPLE.midGm, (tx) => tx.query("select spend.set_member_status($1, 'deactivated')", [id]))).rejects.toThrow(/only admins/);
    await asUser(db, admin, (tx) => tx.query("select spend.set_member_status($1, 'deactivated')", [id]));
    expect(await visible(PEOPLE.clerk)).toEqual({ properties: [], invoices: [], members: 0, audit: 0 });
    expect(await visible(PEOPLE.midGm)).toMatchObject({ properties: ["HBR-MID"], invoices: ["midtown", "shared midtown+jfk"] });
  });
});

describe("one company per user (for now)", () => {
  it("claims invites from one company only; a later invite elsewhere stays pending", async () => {
    // Someone invited to Harbor first, then to Hotelify.
    const who = { sub: uid(7), email: "two.jobs@example.com" };
    await invite(PEOPLE.admin, { name: "Two Jobs", email: who.email, role: "viewer", all: true });
    await db.query("insert into spend.members (company_id, name, email, role, status, created_at) values ((select id from spend.companies where slug = 'hotelify-group'), 'Two Jobs', $1, 'viewer', 'invited', now() + interval '1 minute')", [who.email]);
    expect(await signIn(who)).toBe(1);
    const companies = (await asUser(db, who, (tx) => tx.query<{ company_name: string }>("select company_name from spend.my_memberships()"))).rows.map((r) => r.company_name);
    expect(companies).toEqual(["Harbor Hotels"]);
    expect(await count(db, "select * from spend.members where email = $1 and status = 'invited'", [who.email])).toBe(1);
    // Signing in again doesn't pick up the other company.
    expect(await signIn(who)).toBe(0);
  });
});
