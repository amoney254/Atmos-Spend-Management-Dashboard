import type { Role, User } from "@/lib/types";
import type { AssuranceLevel } from "./policy";

/** The signed-in person, independent of the auth provider. */
export type AuthUser = { id: string; email: string | null; name: string | null };

/** The user's membership in one company (from spend.my_memberships()). */
export type Membership = {
  memberId: string;
  companyId: string;
  companyName: string;
  /** Id the UI uses for this member: the seed key when there is one ("u-amanda"), else the member id. */
  uiUserId: User["id"];
  name: string;
  email: string;
  role: Role;
  title: string;
  scope: User["scope"];
  approvalLimit: number | null;
  requiresMfa: boolean;
};

export type Viewer = {
  user: AuthUser;
  membership: Membership | null;
  aal: { current: AssuranceLevel | null; next: AssuranceLevel | null };
};

/** What client components get about the viewer (no tokens). */
export type ViewerSummary = Pick<Membership, "uiUserId" | "name" | "email" | "role" | "title" | "companyName" | "requiresMfa" | "scope" | "approvalLimit">;
