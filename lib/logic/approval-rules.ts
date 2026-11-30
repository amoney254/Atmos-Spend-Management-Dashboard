import { dollarsToCents } from "@/lib/db/cents";
import type { ApprovalStep, Bill, Role, User } from "@/lib/types";

/** Demo defaults from spend.init_company; live role capabilities come from SQL. */
export const APPROVING_ROLES: ReadonlySet<Role> = new Set<Role>(["Admin", "CFO", "Regional Controller", "AP Manager", "General Manager"]);

/** Mirrors spend.decide_invoice: every step, inclusive limit, null unlimited.
 * Amounts here are dollars; SQL compares integer cents. Zero permits only zero.
 * Sending back is not an approval and does not consume approval authority.
 */
export function approvalAmountAllowed(total: number, limit: number | null): boolean {
  return limit === null || BigInt(dollarsToCents(total)) <= BigInt(dollarsToCents(limit));
}

/** Mirrors spend.route_invoice_approvals. Completed steps are never rewritten.
 * Admin is the schema's owner-equivalent; fallback still needs scope and authority.
 */
export function routeApprovalSteps(
  bill: Pick<Bill, "total" | "propertyCode" | "allocation"> & Partial<Pick<Bill, "createdBy">>,
  steps: ApprovalStep[], users: User[],
): { steps: ApprovalStep[]; needsRuleChange: boolean } {
  const seen = new Set<string>();
  let pending = false;
  const routed = steps.filter((s) => {
    if (s.userId === bill.createdBy || seen.has(s.userId)) return false;
    seen.add(s.userId);
    return true;
  }).map((s): ApprovalStep => {
    if (s.status === "approved" || s.status === "skipped") return s;
    const user = users.find((u) => u.id === s.userId);
    if (user && !approvalAmountAllowed(bill.total, user.approvalLimit)) return { ...s, status: "skipped", reason: "over_limit" };
    const status = pending ? "waiting" : "pending";
    pending = true;
    return { ...s, status };
  });
  if (!pending && !routed.some((s) => s.status === "approved")) {
    const admin = users.find((u) => u.role === "Admin" && u.status === "active" && u.id !== bill.createdBy && !seen.has(u.id)
      && approvalAmountAllowed(bill.total, u.approvalLimit)
      && (u.scope === "all" || [bill.propertyCode, ...(bill.allocation?.splits.map((s) => s.propertyCode) ?? [])].some((code) => code && u.scope.includes(code))));
    if (admin) {
      routed.push({ userId: admin.id, role: admin.role, status: "pending" });
      pending = true;
    }
  }
  return { steps: routed, needsRuleChange: !pending && !routed.some((s) => s.status === "approved") };
}

/** Demo equivalent of the append-only skip/escalation audit events. */
export function routeBillApprovals(bill: Bill, users: User[]): Bill {
  if (bill.status !== "needs-approval") return bill;
  const result = routeApprovalSteps(bill, bill.approvals, users);
  const timestamp = new Date().toISOString();
  const events = result.steps.flatMap((s) => s.status === "skipped" && !bill.approvals.some((old) => old.userId === s.userId && old.status === "skipped")
    ? [{ actor: "system", action: "Skipped, over limit", detail: s.userId, timestamp }]
    : !bill.approvals.some((old) => old.userId === s.userId)
      ? [{ actor: "system", action: "Escalated to Admin", detail: s.userId, timestamp }] : []);
  if (result.needsRuleChange && bill.approvalRoutingIssue !== "needs_rule_change") events.push({ actor: "system", action: "Needs approval rule change", detail: "no_sufficient_approver", timestamp });
  return { ...bill, approvals: result.steps, approvalRoutingIssue: result.needsRuleChange ? "needs_rule_change" : undefined, history: [...events, ...bill.history] };
}
