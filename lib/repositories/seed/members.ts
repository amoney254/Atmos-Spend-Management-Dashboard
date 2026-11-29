import type { User } from "@/lib/types";
import { actionTimestamp } from "@/lib/seed/clock";
import type { MemberAdminRepository } from "../types";
import { EMAIL, fail, ok, SETTINGS_ROLES } from "./rules";

/** In-memory member admin over a users array (mutated in place). */
export function createSeedMemberAdmin(users: User[], actor: () => User | undefined): MemberAdminRepository {
  let n = 0;
  return {
    async invite(input) {
      const me = actor();
      if (!me || !SETTINGS_ROLES.has(me.role)) return fail("forbidden", "only admins can invite members");
      const email = input.email.trim().toLowerCase();
      if (!EMAIL.test(email)) return fail("invalid", "enter a valid email address");
      if (!input.name.trim()) return fail("invalid", "enter a name");
      if (input.role === "Admin" && me.role !== "Admin") return fail("forbidden", "only an admin can invite another admin");
      if (input.scope !== "all" && input.scope.length === 0) return fail("invalid", "choose at least one property, or all properties");
      if (users.some((u) => u.email.toLowerCase() === email)) return fail("conflict", `${email} is already a member`);
      const user: User = { id: `u-invite-${++n}`, name: input.name.trim(), email, role: input.role, title: input.title.trim() || input.role, scope: input.scope, approvalLimit: input.approvalLimit, lastActiveAt: actionTimestamp(), status: "invited" };
      users.push(user);
      return ok({ memberId: user.id, user: structuredClone(user) });
    },

    async updateAccess(memberId, input) {
      const me = actor();
      const target = users.find((u) => u.id === memberId);
      if (!target) return fail("not_found", "member not found");
      if (!me || !SETTINGS_ROLES.has(me.role)) return fail("forbidden", "only admins can change access");
      if (me.id === target.id) return fail("forbidden", "you can't change your own access");
      if ((input.role === "Admin" || target.role === "Admin") && me.role !== "Admin") return fail("forbidden", "only an admin can grant or remove the admin role");
      if (input.scope !== "all" && input.scope.length === 0) return fail("invalid", "choose at least one property, or all properties");
      Object.assign(target, { role: input.role, title: input.title.trim() || target.title, scope: input.scope, approvalLimit: input.approvalLimit });
      return ok(null);
    },

    async setStatus(memberId, status) {
      const me = actor();
      const target = users.find((u) => u.id === memberId);
      if (!target) return fail("not_found", "member not found");
      if (!me || !SETTINGS_ROLES.has(me.role)) return fail("forbidden", "only admins can deactivate members");
      if (me.id === target.id) return fail("forbidden", "you can't deactivate yourself");
      if (target.role === "Admin" && me.role !== "Admin") return fail("forbidden", "only an admin can deactivate an admin");
      target.status = status;
      return ok({ status });
    },
  };
}
