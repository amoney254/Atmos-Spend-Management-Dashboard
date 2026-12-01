import { APPROVING_ROLES, approvalAmountAllowed, routeApprovalSteps } from "./approval-rules";
import type { Bill, Department, Role, User, WorkflowCondition, WorkflowRule } from "@/lib/types";
import { isFlexPay } from "./flexpay";

/** Steps from multiple rules merge in this order, without duplicates. */
export const ROLE_ORDER: Role[] = ["General Manager", "AP Manager", "Regional Controller", "CFO"];

export type ChainContext = {
  /** The property GM for single-property bills. */
  gmUserIdFor: (bill: Pick<Bill, "propertyCode" | "allocation">) => string | null;
  /** True when this is the vendor's first bill. */
  vendorIsNew: boolean;
};

export type ResolvedStep = { userId: string; role: Role; ruleIds: string[]; status?: "skipped"; reason?: "over_limit" };

type BillForRules = Pick<Bill, "total" | "department" | "glAccount" | "propertyCode" | "allocation" | "payment"> & Partial<Pick<Bill, "createdBy">>;

const CAPEX_GL = new Set(["1610", "1620"]);

export function conditionMatches(c: WorkflowCondition, bill: BillForRules, ctx: Pick<ChainContext, "vendorIsNew">): boolean {
  switch (c.kind) {
    case "amount-over":
      return bill.total > c.amount;
    case "department-is":
      return bill.department === c.department;
    case "property-is":
      return bill.propertyCode === c.propertyCode || !!bill.allocation?.splits.some((s) => s.propertyCode === c.propertyCode);
    case "method-is-flexpay":
      return isFlexPay(bill.payment.method);
    case "vendor-is-new":
      return ctx.vendorIsNew;
    case "gl-is-capex":
      return CAPEX_GL.has(bill.glAccount) || bill.department === "capex";
  }
}

export function ruleMatches(rule: WorkflowRule, bill: BillForRules, ctx: Pick<ChainContext, "vendorIsNew">): boolean {
  if (!rule.active) return false;
  if (rule.conditionGroups.length === 0) return true;
  return rule.conditionGroups.some((group) => group.every((c) => conditionMatches(c, bill, ctx)));
}

function rankOf(role: Role): number {
  const i = ROLE_ORDER.indexOf(role);
  return i === -1 ? ROLE_ORDER.length : i;
}

/**
 * Ordered approver steps for a bill, from the active workflow rules. Role
 * steps resolve to people: General Manager → the property's GM (for bills
 * allocated across properties, the AP Manager), other roles → every active
 * user with that role. Steps merge in ROLE_ORDER without duplicate people.
 */
export function resolveApprovalChain(bill: BillForRules, rules: WorkflowRule[], users: User[], ctx: ChainContext): ResolvedStep[] {
  const active = users.filter((u) => u.status === "active" && APPROVING_ROLES.has(u.role) && u.id !== bill.createdBy);
  const byUser = new Map<string, ResolvedStep>();

  for (const rule of rules) {
    if (!ruleMatches(rule, bill, ctx)) continue;
    for (const step of rule.steps) {
      let resolved: { userId: string; role: Role }[] = [];
      if (step.kind === "role") {
        if (step.role === "General Manager") {
          const gm = ctx.gmUserIdFor(bill);
          if (gm && active.some((u) => u.id === gm)) resolved = [{ userId: gm, role: "General Manager" }];
          else {
            const apm = active.find((u) => u.role === "AP Manager");
            if (apm) resolved = [{ userId: apm.id, role: "AP Manager" }];
          }
        } else {
          const holders = active.filter((u) => u.role === step.role);
          resolved = (step.mode === "any" ? holders.slice(0, 1) : holders).map((u) => ({ userId: u.id, role: u.role }));
        }
      } else {
        const named = step.userIds.map((id) => active.find((u) => u.id === id)).filter((u): u is User => !!u);
        resolved = (step.mode === "any" ? named.slice(0, 1) : named).map((u) => ({ userId: u.id, role: u.role }));
      }
      for (const r of resolved) {
        const existing = byUser.get(r.userId);
        if (existing) {
          if (!existing.ruleIds.includes(rule.id)) existing.ruleIds.push(rule.id);
        } else byUser.set(r.userId, { ...r, ruleIds: [rule.id] });
      }
    }
  }

  const ordered = [...byUser.values()].sort((a, b) => rankOf(a.role) - rankOf(b.role));
  return routeApprovalSteps(bill, ordered.map((s) => ({ ...s, status: "waiting" })), users).steps.map((s) => ({
    userId: s.userId, role: s.role, ruleIds: byUser.get(s.userId)?.ruleIds ?? [],
    ...(s.status === "skipped" ? { status: "skipped" as const, reason: "over_limit" as const } : {}),
  }));
}

export function currentApproverId(bill: Pick<Bill, "approvals" | "status">): string | null {
  if (bill.status !== "needs-approval") return null;
  return bill.approvals.find((s) => s.status === "pending")?.userId ?? null;
}

/** SQL applies the approval limit to every step, including intermediate ones. */
export function withinApprovalLimit(user: Pick<User, "id" | "approvalLimit">, bill: Pick<Bill, "approvals" | "total">): boolean {
  return approvalAmountAllowed(bill.total, user.approvalLimit);
}

/** True only if the user is the current pending approver and within their approval limit. */
export function canApprove(user: Pick<User, "id" | "approvalLimit">, bill: Pick<Bill, "approvals" | "status" | "total">): boolean {
  return currentApproverId(bill) === user.id && withinApprovalLimit(user, bill);
}

/** Why `user` can't approve `bill`, for tooltips. Null when they can. */
export function cannotApproveReason(user: Pick<User, "id" | "approvalLimit">, bill: Pick<Bill, "approvals" | "status" | "total">, nameOf: (id: string) => string): string | null {
  if (bill.status !== "needs-approval") return "Not waiting for approval";
  const current = currentApproverId(bill);
  if (current !== user.id) return current ? `Waiting for ${nameOf(current)}` : "No pending approver";
  if (!withinApprovalLimit(user, bill)) return `Over your approval limit of $${new Intl.NumberFormat("en-US").format(user.approvalLimit ?? 0)}`;
  return null;
}

/** USALI department that owns a GL code's expense. */
export function isCapexDepartment(d: Department): boolean {
  return d === "capex";
}
