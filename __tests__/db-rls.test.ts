// @vitest-environment node
//
// Row-level security, append-only money tables and the approval function,
// tested against the real migrations in PGlite.

import type { PGlite } from "@electric-sql/pglite";
import { BILLS } from "@/lib/seed/bills";
import { asUser, authUserId, count, createTestDb } from "./db-helpers";
import { invoiceId, memberId } from "@/lib/db/seed-sql";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
}, 120_000);

afterAll(async () => {
  await db?.close();
});

const amanda = { sub: authUserId("u-amanda"), email: "amanda.yeung@hotelify.com" };
const dana = { sub: authUserId("u-dana"), email: "dana.whitfield@hotelify.com" };
const nina = { sub: authUserId("u-nina") };
const jordan = { sub: authUserId("u-jordan") };

const NYC_VISIBLE = BILLS.filter((b) => b.propertyCode === "NYC-MID" || b.allocation?.splits.some((s) => s.propertyCode === "NYC-MID")).length;

describe("tenant isolation", () => {
  it("anon can't read anything", async () => {
    await expect(asUser(db, null, (tx) => tx.query("select * from spend.invoices limit 1"), "anon")).rejects.toThrow(/permission denied/);
  });

  it("a signed-in user with no membership sees no rows", async () => {
    await db.query("insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000001', 'stranger@example.com')");
    const n = await asUser(db, { sub: "00000000-0000-4000-8000-000000000001" }, async (tx) => ({
      companies: await count(tx, "select * from spend.companies"),
      invoices: await count(tx, "select * from spend.invoices"),
      members: await count(tx, "select * from spend.members"),
    }));
    expect(n).toEqual({ companies: 0, invoices: 0, members: 0 });
  });

  it("members of another company can't see Hotelify", async () => {
    await db.exec(`
      insert into spend.companies (id, name, slug) values ('00000000-0000-4000-8000-0000000000c2', 'Other Hotels', 'other-hotels');
      insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000002', 'cfo@other.example');
      insert into spend.members (company_id, user_id, name, email, role, all_properties, status)
        values ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-000000000002', 'Other CFO', 'cfo@other.example', 'cfo', true, 'active');
    `);
    const n = await asUser(db, { sub: "00000000-0000-4000-8000-000000000002" }, async (tx) => ({
      companies: (await tx.query<{ name: string }>("select name from spend.companies")).rows.map((r) => r.name),
      invoices: await count(tx, "select * from spend.invoices"),
      members: await count(tx, "select * from spend.members"),
      vendors: await count(tx, "select * from spend.vendors"),
    }));
    expect(n).toEqual({ companies: ["Other Hotels"], invoices: 0, members: 1, vendors: 0 });
  });
});

describe("property scope", () => {
  it("an all-properties controller sees every property and invoice", async () => {
    const n = await asUser(db, amanda, async (tx) => ({
      properties: await count(tx, "select * from spend.properties"),
      invoices: await count(tx, "select * from spend.invoices"),
      audit: await count(tx, "select * from spend.audit_log"),
    }));
    expect(n.properties).toBe(12);
    expect(n.invoices).toBe(BILLS.length);
    expect(n.audit).toBeGreaterThan(0);
  });

  it("the Midtown GM sees Midtown only (plus invoices allocated to it)", async () => {
    const n = await asUser(db, dana, async (tx) => ({
      properties: (await tx.query<{ code: string }>("select code from spend.properties")).rows.map((r) => r.code),
      invoices: await count(tx, "select * from spend.invoices"),
      foreign: await count(tx, "select i.* from spend.invoices i join spend.properties p on p.id = i.property_id where p.code <> 'NYC-MID'"),
      lineItemsOfHidden: await count(tx, "select * from spend.invoice_line_items where invoice_id = $1", [invoiceId("B-1002")]),
      members: await count(tx, "select * from spend.members where app_access"),
      audit: await count(tx, "select * from spend.audit_log"),
    }));
    expect(n.properties).toEqual(["NYC-MID"]);
    expect(n.invoices).toBe(NYC_VISIBLE);
    expect(n.foreign).toBe(0);
    expect(n.lineItemsOfHidden).toBe(0);
    expect(n.members).toBe(18); // teammates are visible for approval chains
    expect(n.audit).toBe(0); // company-level history needs all properties
  });

  it("my_memberships reports role, scope and whether MFA is required", async () => {
    const [d] = await asUser(db, dana, async (tx) => (await tx.query<{ role: string; property_codes: string[]; requires_mfa: boolean; approval_limit_cents: string }>("select * from spend.my_memberships()")).rows);
    expect(d).toMatchObject({ role: "general_manager", property_codes: ["NYC-MID"], requires_mfa: true });
    expect(Number(d.approval_limit_cents)).toBe(2_500_000);
    const [n] = await asUser(db, nina, async (tx) => (await tx.query<{ requires_mfa: boolean }>("select * from spend.my_memberships()")).rows);
    expect(n.requires_mfa).toBe(false);
  });
});

describe("writes", () => {
  it("authenticated users can't update or delete money rows", async () => {
    await expect(asUser(db, amanda, (tx) => tx.query("update spend.approvals set note = 'x'"))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, amanda, (tx) => tx.query("delete from spend.invoice_line_items"))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, amanda, (tx) => tx.query("update spend.invoices set status = 'paid'"))).rejects.toThrow(/permission denied/);
  });

  it("money tables are append-only even for the table owner", async () => {
    await expect(db.query("update spend.approvals set note = 'x'")).rejects.toThrow(/append-only/);
    await expect(db.query("delete from spend.invoice_line_items where position = 0")).rejects.toThrow(/append-only/);
    await expect(db.query("delete from spend.audit_log")).rejects.toThrow(/append-only/);
    await expect(db.query("truncate spend.approvals")).rejects.toThrow(/append-only/);
  });

  it("invoice amounts are frozen; workflow columns may change and are audited", async () => {
    await expect(db.query("update spend.invoices set total_cents = total_cents + 1, subtotal_cents = subtotal_cents + 1 where seed_key = 'B-1002'")).rejects.toThrow(/immutable/);
    await expect(db.query("delete from spend.invoices where seed_key = 'B-1002'")).rejects.toThrow(/void/);
    await db.query("update spend.invoices set gl_account_code = '5120' where seed_key = 'B-1002'");
    const { rows } = await db.query<{ detail: { gl_account_code: { from: string; to: string } } }>("select detail from spend.audit_log where entity_type = 'invoices' and entity_id = $1 and action = 'update'", [invoiceId("B-1002")]);
    expect(rows.at(-1)?.detail.gl_account_code.to).toBe("5120");
  });

  it("database checks keep money consistent", async () => {
    const c = "(select id from spend.companies where slug = 'hotelify-group')";
    await expect(db.query(`insert into spend.flexpay_advances (company_id, invoice_id, term_days, rate_bps, amount_cents, fee_cents, total_repay_cents, vendor_paid_on, repay_on) values (${c}, $1, 30, 157, 100000, 1500, 101500, '2026-10-01', '2026-10-31')`, [invoiceId("B-1001")])).rejects.toThrow(/check constraint/);
    await db.query(`insert into spend.flexpay_advances (company_id, invoice_id, term_days, rate_bps, amount_cents, fee_cents, total_repay_cents, vendor_paid_on, repay_on) values (${c}, $1, 30, 157, 100000, 1570, 101570, '2026-10-01', '2026-11-02')`, [invoiceId("B-1001")]);
    await expect(db.query(`insert into spend.statements (company_id, period_start, period_end, due_date, balance_cents) values (${c}, '2026-10-01', '2026-10-31', '2026-11-30', 100)`)).rejects.toThrow(/check constraint/);
    await db.query(`insert into spend.statements (company_id, period_start, period_end, due_date, balance_cents) values (${c}, '2026-10-01', '2026-10-31', '2026-11-21', 100)`);
    await expect(db.query(`insert into spend.cards (company_id, type, last4, monthly_limit_cents, issued_on) values (${c}, 'physical', '4242424242424242', 100, '2026-01-01')`)).rejects.toThrow(/value too long|check constraint/);
  });

  it("an AP clerk can draft an invoice but not insert one as already approved", async () => {
    const c = "(select id from spend.companies where slug = 'hotelify-group')";
    await asUser(db, jordan, (tx) => tx.query(`insert into spend.invoices (company_id, department, subtotal_cents, total_cents, invoice_date, due_date, period, created_by) values (${c}, 'fnb', 1000, 1000, '2026-11-01', '2026-11-30', '2026-11', $1)`, [memberId("u-jordan")]));
    await expect(asUser(db, jordan, (tx) => tx.query(`insert into spend.invoices (company_id, department, subtotal_cents, total_cents, invoice_date, due_date, period, status, created_by) values (${c}, 'fnb', 1000, 1000, '2026-11-01', '2026-11-30', '2026-11', 'scheduled', $1)`, [memberId("u-jordan")]))).rejects.toThrow(/row-level security/);
    await expect(asUser(db, nina, (tx) => tx.query(`insert into spend.invoices (company_id, department, subtotal_cents, total_cents, invoice_date, due_date, period) values (${c}, 'fnb', 1000, 1000, '2026-11-01', '2026-11-30', '2026-11')`))).rejects.toThrow(/row-level security/);
  });
});

describe("spend.decide_invoice", () => {
  const decide = (claims: object, seedKey: string, decision: "approved" | "sent_back", note: string | null = null) =>
    asUser(db, claims, async (tx) => (await tx.query<{ r: { status: string; next_approver_member_id: string | null } }>("select spend.decide_invoice($1, $2, $3, $4) as r", [invoiceId(seedKey), decision, note, null])).rows[0].r);

  it("requires MFA (aal2) for roles that approve", async () => {
    await expect(decide({ ...amanda, aal: "aal1" }, "B-1001", "approved")).rejects.toThrow(/mfa_required/);
  });

  it("only the member whose turn it is can decide", async () => {
    // Dana approved step 0 of B-1001 already; step 1 is Amanda's.
    await expect(decide({ ...dana, aal: "aal2" }, "B-1001", "approved")).rejects.toThrow(/already approved/);
    await expect(decide({ ...amanda, aal: "aal2" }, "B-4931", "approved")).rejects.toThrow(/not waiting on you/);
    await expect(decide({ ...nina, aal: "aal2" }, "B-1001", "approved")).rejects.toThrow(/cannot approve/);
  });

  it("hides invoices outside the member's properties", async () => {
    await expect(decide({ ...dana, aal: "aal2" }, "B-1002", "approved")).rejects.toThrow(/not found/);
  });

  it("approving the last step schedules the invoice and writes approval + audit rows", async () => {
    const res = await decide({ ...amanda, aal: "aal2" }, "B-1001", "approved");
    expect(res).toMatchObject({ status: "scheduled", next_approver_member_id: null });
    const row = await db.query<{ status: string }>("select status from spend.invoices where id = $1", [invoiceId("B-1001")]);
    expect(row.rows[0].status).toBe("scheduled");
    const approvals = await db.query<{ step_index: number; approver_member_id: string }>("select step_index, approver_member_id from spend.approvals where invoice_id = $1 order by step_index", [invoiceId("B-1001")]);
    expect(approvals.rows).toEqual([
      { step_index: 0, approver_member_id: memberId("u-dana") },
      { step_index: 1, approver_member_id: memberId("u-amanda") },
    ]);
    const audit = await db.query<{ actor_member_id: string; actor_user_id: string; detail: { aal: string } }>("select actor_member_id, actor_user_id, detail from spend.audit_log where action = 'invoice.approved' and entity_id = $1", [invoiceId("B-1001")]);
    expect(audit.rows).toEqual([expect.objectContaining({ actor_member_id: memberId("u-amanda"), actor_user_id: amanda.sub, detail: expect.objectContaining({ aal: "aal2" }) })]);
    await expect(decide({ ...amanda, aal: "aal2" }, "B-1001", "approved")).rejects.toThrow(/not waiting for approval/);
  });

  it("a GM's approval moves the invoice to the next approver", async () => {
    const res = await decide({ ...dana, aal: "aal2" }, "B-4931", "approved");
    expect(res).toMatchObject({ status: "needs_approval", next_approver_member_id: memberId("u-priya") });
  });

  it("enforces the approval limit", async () => {
    await db.query("update spend.members set approval_limit_cents = 10000000 where id = $1", [memberId("u-amanda")]);
    await expect(decide({ ...amanda, aal: "aal2" }, "B-1004", "approved")).rejects.toThrow(/over your approval limit/);
    await db.query("update spend.members set approval_limit_cents = 25000000 where id = $1", [memberId("u-amanda")]);
  });

  it("sending back needs a note and records it", async () => {
    // A fresh Midtown invoice drafted by Jordan and submitted: Dana (the GM) is step 0.
    const id = (await asUser(db, jordan, (tx) => tx.query<{ id: string }>(
      `insert into spend.invoices (company_id, vendor_id, property_id, department, subtotal_cents, total_cents, invoice_date, due_date, period, created_by)
       select p.company_id, (select v.id from spend.vendors v where v.company_id = p.company_id order by v.seed_key limit 1), p.id, 'fnb', 5000, 5000, '2026-11-01', '2026-11-30', '2026-11', $1
         from spend.properties p where p.code = 'NYC-MID' returning id`, [memberId("u-jordan")]))).rows[0].id;
    const submitted = await asUser(db, jordan, async (tx) => (await tx.query<{ r: { approval_chain: string[] } }>("select spend.submit_invoice($1) as r", [id])).rows[0].r);
    expect(submitted.approval_chain[0]).toBe(memberId("u-dana"));
    const sendBack = (note: string) => asUser(db, { ...dana, aal: "aal2" }, async (tx) => (await tx.query<{ r: { status: string } }>("select spend.decide_invoice($1, 'sent_back', $2, null) as r", [id, note])).rows[0].r);
    await expect(sendBack("  ")).rejects.toThrow(/note is required/);
    expect(await sendBack("Wrong outlet")).toMatchObject({ status: "sent_back" });
    const r = await db.query<{ note: string; decision: string }>("select note, decision from spend.approvals where invoice_id = $1", [id]);
    expect(r.rows).toEqual([{ note: "Wrong outlet", decision: "sent_back" }]);
  });

  it("claim_invites links an invited member to the user with that email", async () => {
    const c = "(select id from spend.companies where slug = 'hotelify-group')";
    await db.query(`insert into spend.members (company_id, name, email, role, status) values (${c}, 'New Clerk', 'new.clerk@hotelify.com', 'ap_clerk', 'invited')`);
    await db.query("insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-000000000003', 'new.clerk@hotelify.com', now())");
    const claimed = await asUser(db, { sub: "00000000-0000-4000-8000-000000000003", email: "new.clerk@hotelify.com" }, async (tx) => (await tx.query<{ n: number }>("select spend.claim_invites() as n")).rows[0].n);
    expect(claimed).toBe(1);
    // Now a member: sees teammates, but no invoices until given properties.
    const n = await asUser(db, { sub: "00000000-0000-4000-8000-000000000003" }, async (tx) => ({ members: await count(tx, "select * from spend.members where app_access"), invoices: await count(tx, "select * from spend.invoices") }));
    expect(n).toEqual({ members: 19, invoices: 0 });
  });
});
