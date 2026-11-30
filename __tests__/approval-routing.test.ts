// @vitest-environment node
import { beforeAll, afterAll, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import { createTestDb, asUser, authUserId, migrationFiles } from "./db-helpers";
import { DEMO_COMPANY_ID as C, memberId, propertyId } from "@/lib/db/seed-sql";
import { USERS } from "@/lib/seed/users";
import { BILLS } from "@/lib/seed/bills";
import { resolveApprovalChain } from "@/lib/logic/approvals";
import { routeApprovalSteps, routeBillApprovals } from "@/lib/logic/approval-rules";
import { createSeedRepositories } from "@/lib/repositories/seed";
import { rowsToBill } from "@/lib/db/mappers";
import type { InvoiceRow, ApprovalRow } from "@/lib/db/types";
import type { Bill, User, WorkflowRule } from "@/lib/types";
let db: PGlite;
beforeAll(async () => { db = await createTestDb(); }, 120_000);
afterAll(async () => { await db?.close(); });

const scenarios = [
  { name: "skip $10k manager for $20k invoice", limits: [10000, 50000, 100000], chain: ["u-dana", "u-priya"], skips: 1 },
  { name: "skip middle approver after first approval", limits: [30000, 10000, 100000], chain: ["u-dana", "u-priya", "u-amanda"], skips: 1 },
  { name: "multiple skips", limits: [10000, 15000, 100000], chain: ["u-dana", "u-priya", "u-amanda"], skips: 2 },
  { name: "all skipped escalates", limits: [10000, 15000, 100000], chain: ["u-dana", "u-priya"], skips: 2, admin: true },
  { name: "all skipped stays pending without sufficient admin", limits: [10000, 15000, 100000], chain: ["u-dana", "u-priya"], skips: 2, blocked: true },
  { name: "creator in chain plus skip and duplicate", limits: [10000, 15000, 100000], chain: ["u-dana", "u-priya", "u-amanda", "u-amanda"], creator: "u-priya", skips: 1 },
  { name: "below limit normal flow", limits: [30000, 50000, 100000], chain: ["u-dana", "u-priya"], skips: 0 },
  { name: "exact limit normal flow", limits: [20000, 50000, 100000], chain: ["u-dana"], skips: 0 },
  { name: "empty chain stays pending", limits: [10000, 15000, 100000], chain: [], skips: 0, blocked: true },
];
for (const scenario of scenarios) it(`SQL / shared rules / seed parity: ${scenario.name}`, async () => {
  const creator = scenario.creator ?? "u-jordan";
  const users: User[] = USERS.map((u) => ({ ...u,
    ...(u.id === "u-marcus" ? { role: "Admin" as const, approvalLimit: scenario.admin ? null : 10000 } : {}),
    ...(["u-dana", "u-priya", "u-amanda"].includes(u.id) ? { approvalLimit: scenario.limits[["u-dana", "u-priya", "u-amanda"].indexOf(u.id)] } : {}),
  }));
  for (const u of users.filter((u) => ["u-dana", "u-priya", "u-amanda", "u-marcus"].includes(u.id))) {
    await db.query("update spend.members set approval_limit_cents = $1 where id = $2", [u.approvalLimit === null ? null : u.approvalLimit * 100, memberId(u.id)]);
  }
  await db.query("update spend.members set role = 'admin' where id = $1", [memberId("u-marcus")]);
  await db.query("update spend.approval_rules set active = false where company_id = $1", [C]);
  const rule: WorkflowRule = { id: "routing", name: "Routing", active: true, conditionGroups: [], steps: [{ kind: "users", userIds: scenario.chain, mode: "all" }] };
  await db.query("insert into spend.approval_rules(company_id, name, steps) values($1, 'Routing', $2::jsonb)", [C, JSON.stringify(rule.steps)]);
  const { rows: [inv] } = await db.query<{ id: string }>(`insert into spend.invoices(company_id, vendor_id, property_id, department, subtotal_cents, total_cents, invoice_date, due_date, period, created_by)
    values($1, (select id from spend.vendors where company_id = $1 limit 1), $2, 'fnb', 2000000, 2000000, '2026-11-01', '2026-11-30', '2026-11', $3) returning id`, [C, propertyId("NYC-MID"), memberId(creator)]);
  const { rows: [{ result }] } = await asUser(db, { sub: authUserId(creator), aal: "aal2" }, (tx) => tx.query<{ result: { next_approver_member_id: string | null } }>("select spend.submit_invoice($1) result", [inv.id]));
  const bill: Bill = { ...BILLS[0], id: inv.id, createdBy: creator, propertyCode: "NYC-MID", allocation: undefined, total: 20000, status: "needs-approval", approvals: [] };
  const chain = resolveApprovalChain(bill, [rule], users, { gmUserIdFor: () => "u-dana", vendorIsNew: false });
  const routed = routeApprovalSteps(bill, chain.map((s) => ({ ...s, status: s.status ?? "waiting" })), users);
  const row = (await db.query<InvoiceRow>("select * from spend.invoices where id = $1", [inv.id])).rows[0];
  const decisions = (await db.query<ApprovalRow>("select * from spend.approvals where invoice_id = $1", [inv.id])).rows;
  expect(row.approval_chain).toEqual(routed.steps.map((s) => memberId(s.userId)));
  expect(decisions.filter((a) => a.decision === "skipped")).toHaveLength(scenario.skips);
  expect(decisions.every((a) => a.note === "over_limit")).toBe(true);
  expect(result.next_approver_member_id).toBe(routed.steps.find((s) => s.status === "pending") ? memberId(routed.steps.find((s) => s.status === "pending")!.userId) : null);
  expect(routed.needsRuleChange).toBe(!!scenario.blocked);
  expect(row.details.approvalRoutingIssue).toBe(scenario.blocked ? "needs_rule_change" : undefined);
  const ui = { member: (id: string) => users.find((u) => memberId(u.id) === id)!.id, memberRole: (id: string) => users.find((u) => memberId(u.id) === id)?.role, property: () => "NYC-MID" as const, vendor: (id: string) => id };
  expect(rowsToBill(row, [], decisions, ui).approvals.map((s) => s.status)).toEqual(routed.steps.map((s) => s.status));
  const audit = await db.query("select * from spend.audit_log where entity_id = $1 and action = 'invoice.approval_skipped'", [inv.id]);
  expect(audit.rows).toHaveLength(scenario.skips);
  await db.query("select spend.route_invoice_approvals($1)", [inv.id]);
  expect((await db.query("select * from spend.audit_log where entity_id = $1 and action = 'invoice.approval_skipped'", [inv.id])).rows).toHaveLength(scenario.skips);
  let current = { ...bill, approvals: routed.steps };
  for (const s of routed.steps.filter((s) => s.status !== "skipped")) {
    const seed = createSeedRepositories({ bills: [current], users, actorId: s.userId });
    const outcome = await seed.approvals.decide({ invoiceId: inv.id, decision: "approved" });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) current = outcome.bill;
    const sql = await asUser(db, { sub: authUserId(s.userId), aal: "aal2" }, (tx) => tx.query<{ result: { status: string } }>("select spend.decide_invoice($1, 'approved') result", [inv.id]));
    expect(sql.rows[0].result.status).toBe(current.status.replaceAll("-", "_"));
  }
  if (scenario.blocked) expect(current.status).toBe("needs-approval");
  else expect(current.status).toBe("scheduled");
  await expect(asUser(db, { sub: authUserId(creator), aal: "aal2" }, (tx) => tx.query("select spend.route_invoice_approvals($1)", [inv.id]))).rejects.toThrow(/permission denied/);
  if (scenario.skips) await expect(db.query("update spend.approvals set note = 'changed' where invoice_id = $1", [inv.id])).rejects.toThrow();
});

it("demo routing records skips once and preserves completed approvals", () => {
  const users = USERS.map((u) => u.id === "u-priya" ? { ...u, approvalLimit: 10000 } : u);
  const bill: Bill = { ...BILLS[0], createdBy: "u-jordan", total: 20000, status: "needs-approval", history: [], approvals: [
    { userId: "u-priya", role: "AP Manager", status: "pending" }, { userId: "u-amanda", role: "Regional Controller", status: "waiting" },
  ] };
  const routed = routeBillApprovals(bill, users);
  expect(routed.history).toEqual([expect.objectContaining({ action: "Skipped, over limit" })]);
  expect(routeBillApprovals(routed, users)).toEqual(routed);
});

it("new migration repairs existing chains transactionally without rewriting approvals", async () => {
  const legacy = new PGlite();
  try {
    await legacy.exec(fs.readFileSync("supabase/tests/supabase-shim.sql", "utf8"));
    const files = migrationFiles();
    for (const file of files.slice(0, -1)) await legacy.exec(fs.readFileSync(file, "utf8"));
    await legacy.query("insert into spend.companies(id, name, slug) values($1, 'Migration', 'migration')", [C]);
    for (const [id, role, limit] of [["u-priya", "ap_manager", 1000000], ["u-marcus", "cfo", null]] as const) {
      await legacy.query("insert into spend.members(id, company_id, name, email, role, approval_limit_cents, status, all_properties) values($1, $2, $3, $4, $5, $6, 'active', true)", [memberId(id), C, id, `${id}@example.test`, role, limit]);
    }
    const ids: string[] = [];
    for (const chain of [[memberId("u-priya"), memberId("u-marcus")], [memberId("u-priya")], [memberId("u-marcus"), memberId("u-priya")]]) {
      const row = await legacy.query<{ id: string }>(`insert into spend.invoices(company_id, department, subtotal_cents, total_cents, invoice_date, due_date, period, status, approval_chain)
        values($1, 'fnb', 2000000, 2000000, '2026-11-01', '2026-11-30', '2026-11', 'needs_approval', $2::uuid[]) returning id`, [C, chain]);
      ids.push(row.rows[0].id);
    }
    const approved = (await legacy.query<{ id: string }>("insert into spend.approvals(company_id, invoice_id, round, step_index, approver_member_id, approver_role, decision) values($1, $2, 1, 0, $3, 'cfo', 'approved') returning id", [C, ids[2], memberId("u-marcus")])).rows[0].id;
    await legacy.transaction((tx) => tx.exec(fs.readFileSync(files.at(-1)!, "utf8")));
    for (const id of ids) expect((await legacy.query("select * from spend.approvals where invoice_id = $1 and decision = 'skipped' and note = 'over_limit'", [id])).rows).toHaveLength(1);
    expect((await legacy.query<{ status: string; details: Record<string, unknown> }>("select status, details from spend.invoices where id = $1", [ids[1]])).rows[0]).toMatchObject({ status: "needs_approval", details: { approvalRoutingIssue: "needs_rule_change" } });
    expect((await legacy.query<{ status: string }>("select status from spend.invoices where id = $1", [ids[2]])).rows[0].status).toBe("scheduled");
    expect((await legacy.query<{ decision: string }>("select decision from spend.approvals where id = $1", [approved])).rows[0].decision).toBe("approved");
    expect((await legacy.query("select * from spend.audit_log where action = 'invoice.approval_skipped'")).rows).toHaveLength(3);
  } finally { await legacy.close(); }
});
