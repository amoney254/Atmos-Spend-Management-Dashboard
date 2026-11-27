import type { PropertyCode } from "@/lib/types";
import type { MembershipRow } from "@/lib/db/types";
import { ROLE_FROM_DB } from "@/lib/db/mappers";
import { nullableCentsToDollars } from "@/lib/db/cents";
import type { Membership } from "./types";

export function membershipFromRow(row: MembershipRow): Membership {
  return {
    memberId: row.member_id,
    companyId: row.company_id,
    companyName: row.company_name,
    uiUserId: row.seed_key ?? row.member_id,
    name: row.name,
    email: row.email,
    role: ROLE_FROM_DB[row.role],
    title: row.title,
    scope: row.all_properties ? "all" : (row.property_codes as PropertyCode[]),
    approvalLimit: nullableCentsToDollars(row.approval_limit_cents),
    requiresMfa: row.requires_mfa,
  };
}

/** Phase 1 has one company per user; when there are several, the first (by name) is used. */
export function primaryMembership(rows: MembershipRow[]): Membership | null {
  return rows.length ? membershipFromRow(rows[0]) : null;
}
