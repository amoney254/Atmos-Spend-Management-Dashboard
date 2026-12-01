import { describe, expect, it } from "vitest";
import { BILLS } from "@/lib/seed/bills";
import { USERS } from "@/lib/seed/users";
import { WORKFLOW_RULES } from "@/lib/seed/workflow-rules";
import { PROPERTIES } from "@/lib/seed/properties";
import { canApprove, resolveApprovalChain } from "@/lib/logic/approvals";
import type { Bill } from "@/lib/types";

const nameOf = (id: string) => USERS.find((u) => u.id === id)!.name;
const gm = (b: Pick<Bill, "propertyCode">) => (b.propertyCode ? PROPERTIES.find((p) => p.code === b.propertyCode)!.gmUserId : null);
const bill = (id: string) => BILLS.find((b) => b.id === id)!;
const chain = (b: Bill, vendorIsNew = false) => resolveApprovalChain(b, WORKFLOW_RULES, USERS, { gmUserIdFor: gm, vendorIsNew }).map((s) => nameOf(s.userId));

describe("resolveApprovalChain", () => {
  it("B-1001: GM then Regional Controller", () => {
    expect(chain(bill("B-1001"))).toEqual(["Dana Whitfield", "Amanda Yeung"]);
  });

  it("B-1004: GM, Regional Controller, then CFO", () => {
    expect(chain(bill("B-1004"))).toEqual(["Dana Whitfield", "Amanda Yeung", "Marcus Bell"]);
  });

  it("B-1009: GM then Regional Controller (FlexPay and over $10,000 merge)", () => {
    expect(chain(bill("B-1009"))).toEqual(["Luis Ortega", "Amanda Yeung"]);
  });

  it("small invoices only need the GM", () => {
    expect(chain(bill("B-1007"))).toEqual(["Luis Ortega"]);
    expect(chain(bill("B-1008"))).toEqual(["Sam Patel"]);
  });

  it("adds the AP Manager for a vendor's first invoice, in role order", () => {
    expect(chain(bill("B-1001"), true)).toEqual(["Dana Whitfield", "Priya Raman", "Amanda Yeung"]);
  });

  it("routes portfolio allocations to the AP Manager in place of a GM", () => {
    expect(chain({ ...bill("B-1003"), createdBy: "u-jordan" })).toEqual(["Priya Raman", "Amanda Yeung"]);
    // The actual creator is Priya; SQL excludes her even from the GM fallback.
    expect(chain(bill("B-1003"))).toEqual(["Amanda Yeung"]);
  });

  it("matches the seeded approval steps", () => {
    for (const id of ["B-1001", "B-1004", "B-1009"]) {
      expect(bill(id).approvals.map((s) => nameOf(s.userId))).toEqual(chain(bill(id)));
    }
  });
});

describe("canApprove", () => {
  const amanda = USERS.find((u) => u.id === "u-amanda")!;
  const dana = USERS.find((u) => u.id === "u-dana")!;

  it("is true only for the current pending approver", () => {
    expect(canApprove(amanda, bill("B-1001"))).toBe(true);
    expect(canApprove(dana, bill("B-1001"))).toBe(false);
    expect(canApprove(amanda, bill("B-1007"))).toBe(false);
  });

  it("respects the approval limit at every step", () => {
    const big = { ...bill("B-1001"), total: 260_000 };
    expect(canApprove(amanda, big)).toBe(false);
    // An intermediate step must also fit the limit.
    expect(canApprove(amanda, { ...bill("B-1004"), total: 260_000 })).toBe(false);
  });

  it("seeds a realistic approval queue: 20–40 invoices, mostly small, a few waiting on Amanda", () => {
    const queue = BILLS.filter((b) => b.status === "needs-approval");
    expect(queue.length).toBeGreaterThanOrEqual(20);
    expect(queue.length).toBeLessThanOrEqual(40);
    expect(queue.filter((b) => b.total < 12_000).length).toBeGreaterThan(queue.length / 2);
    const amandas = BILLS.filter((b) => canApprove(amanda, b));
    expect(amandas.length).toBeGreaterThanOrEqual(5);
    expect(amandas.length).toBeLessThanOrEqual(queue.length);
  });
});

it("excludes creators and non-approving demo roles when resolving named steps", () => {
  const candidate = { ...bill("B-1001"), createdBy: "u-amanda" };
  const rule = { ...WORKFLOW_RULES[0], active: true, conditionGroups: [], steps: [{ kind: "users" as const, mode: "all" as const, userIds: USERS.map((u) => u.id) }] };
  const resolved = resolveApprovalChain(candidate, [rule], USERS, { gmUserIdFor: gm, vendorIsNew: false });
  expect(resolved.some((s) => s.userId === candidate.createdBy)).toBe(false);
  expect(resolved.some((s) => s.role === "Viewer" || s.role === "AP Clerk" || s.role === "Department Head")).toBe(false);
});
