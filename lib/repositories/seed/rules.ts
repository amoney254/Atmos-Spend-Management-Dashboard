// Permission rules shared by the in-memory repositories. They mirror the SQL
// functions (spend.invite_member, set_card_status, decide_expense, ...) so the
// demo behaves like the database would. The database is what enforces them.

import type { PropertyOwner, Role, User } from "@/lib/types";
import { roleRequiresMfa } from "@/lib/auth/policy";
import type { ActionErrorCode, ActionResult } from "../types";

export const SETTINGS_ROLES: ReadonlySet<Role> = new Set<Role>(["Admin", "CFO", "Regional Controller"]);
export const CARD_MANAGER_ROLES: ReadonlySet<Role> = new Set<Role>(["Admin", "CFO", "Regional Controller", "AP Manager"]);
export const APPROVING_ROLES: ReadonlySet<Role> = new Set<Role>(["Admin", "CFO", "Regional Controller", "AP Manager", "General Manager"]);

export function fail<T = never>(code: ActionErrorCode, message: string): ActionResult<T> {
  return { ok: false, code, message };
}

export function ok<T>(value: T): ActionResult<T> {
  return { ok: true, value };
}

/** Whether a member sees a property-owned row. Group rows (no property) need every property. */
export function seesProperty(user: Pick<User, "scope">, code: PropertyOwner | null | undefined): boolean {
  if (user.scope === "all") return true;
  return !!code && code !== "GROUP" && user.scope.includes(code);
}

export function needsMfa(user: Pick<User, "role">, mfaVerified: boolean): boolean {
  return roleRequiresMfa(user.role) && !mfaVerified;
}

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
