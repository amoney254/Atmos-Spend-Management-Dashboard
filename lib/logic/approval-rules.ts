import type { Role } from "@/lib/types";

/** Demo defaults from spend.init_company; live role capabilities come from SQL. */
export const APPROVING_ROLES: ReadonlySet<Role> = new Set<Role>(["Admin", "CFO", "Regional Controller", "AP Manager", "General Manager"]);

/** Mirrors spend.decide_invoice: every step, inclusive limit, null unlimited.
 * Amounts here are dollars; SQL compares integer cents. Zero permits only zero.
 * Sending back is not an approval and does not consume approval authority.
 */
export function approvalAmountAllowed(total: number, limit: number | null): boolean {
  return limit === null || total <= limit;
}
