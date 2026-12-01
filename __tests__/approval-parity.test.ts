// @vitest-environment node
import { beforeAll, afterAll, it, expect } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, authUserId, createTestDb } from "./db-helpers";
import { DEMO_COMPANY_ID, memberId, propertyId } from "@/lib/db/seed-sql";
import { BILLS } from "@/lib/seed/bills";
import { USERS } from "@/lib/seed/users";
import { canApprove, conditionMatches } from "@/lib/logic/approvals";
import { createSeedRepositories } from "@/lib/repositories/seed";
import type { Bill } from "@/lib/types";

let db: PGlite;
beforeAll(async () => { db = await createTestDb(); }, 120_000);
afterAll(async () => { await db?.close(); });

const cases = [
  [9999, 10000, true], [10000, 10000, true], [10001, 10000, false],
  [10001, null, true], [1, 0, false], [0, 0, true],
] as const;
for (const intermediate of [false, true]) {
  it.each(cases)(`SQL, UI and seed agree at %i cents / %s limit (intermediate=${intermediate})`, async (cents, limit, allowed) => {
    const actor = { ...USERS.find((u) => u.id === "u-amanda")!, approvalLimit: limit === null ? null : limit / 100 };
    const bill: Bill = { ...BILLS[0], id: "parity", createdBy: "u-jordan", status: "needs-approval", total: cents / 100,
      approvals: [{ userId: actor.id, role: actor.role, status: "pending" }, ...(intermediate ? [{ userId: "u-marcus", role: "CFO" as const, status: "waiting" as const }] : [])] };
    expect(canApprove(actor, bill)).toBe(allowed);
    const seed = createSeedRepositories({ actorId: actor.id, users: [actor], bills: [bill] });
    expect((await seed.approvals.decide({ invoiceId: bill.id, decision: "approved" })).ok).toBe(allowed);
    await db.query("update spend.members set approval_limit_cents = $1 where id = $2", [limit, memberId(actor.id)]);
    const { rows: [row] } = await db.query<{ id: string }>(`insert into spend.invoices
      (company_id, property_id, department, subtotal_cents, total_cents, invoice_date, due_date, period, created_by, status, approval_chain)
      values ($1, $2, 'fnb', $3, $3, '2026-11-01', '2026-11-30', '2026-11', $4, 'needs_approval', $5::uuid[]) returning id`,
      [DEMO_COMPANY_ID, propertyId("NYC-MID"), cents, memberId("u-jordan"), bill.approvals.map((s) => memberId(s.userId))]);
    const result = asUser(db, { sub: authUserId(actor.id), aal: "aal2" }, (tx) => tx.query("select spend.decide_invoice($1, 'approved', null, null)", [row.id]));
    if (allowed) await expect(result).resolves.toBeDefined();
    else await expect(result).rejects.toThrow("invoice total is over your approval limit");
  });
}

it.each(["creator", "repeat"])("seed rejects the %s as SQL does", async (kind) => {
  const actor = USERS.find((u) => u.id === "u-amanda")!;
  const bill: Bill = { ...BILLS[0], createdBy: kind === "creator" ? actor.id : "u-jordan", status: "needs-approval",
    approvals: [...(kind === "repeat" ? [{ userId: actor.id, role: actor.role, status: "approved" as const }] : []), { userId: actor.id, role: actor.role, status: "pending" }] };
  const seed = createSeedRepositories({ actorId: actor.id, users: [actor], bills: [bill] });
  for (const decision of ["approved", "sent_back"] as const) {
    expect(await seed.approvals.decide({ invoiceId: bill.id, decision, note: "Review" })).toMatchObject({ ok: false, code: "forbidden", message: kind === "creator" ? "you can't approve an invoice you created" : "you already approved this invoice" });
  }
});

for (const threshold of [10_000, 100_000]) {
  it.each([-1, 0, 1])(`workflow threshold $${threshold} agrees with SQL at %i cents offset`, async (offset) => {
    const cents = threshold * 100 + offset;
    const condition = { kind: "amount-over" as const, amount: threshold };
    const result = await db.query<{ matches: boolean }>(`select spend.approval_condition_matches(
      $1::jsonb, jsonb_populate_record(null::spend.invoices, $2::jsonb), '{}'::text[], false) as matches`,
      [JSON.stringify(condition), JSON.stringify({ total_cents: cents })]);
    expect(result.rows[0].matches).toBe(offset > 0);
    expect(conditionMatches(condition, { ...BILLS[0], total: cents / 100 }, { vendorIsNew: false })).toBe(result.rows[0].matches);
  });
}
