import { CURRENT_USER_ID, USERS } from "@/lib/seed/users";
import type { User } from "@/lib/types";

export { CURRENT_USER_ID, USERS };

const BY_ID = new Map(USERS.map((u) => [u.id, u]));

export function userById(id: string, users: User[] = USERS): User | undefined {
  return users === USERS ? BY_ID.get(id) : users.find((u) => u.id === id);
}

/** Display name for an actor id ("system" → "Atmos"). */
export function actorName(id: string, users: User[] = USERS): string {
  if (id === "system") return "Atmos";
  return userById(id, users)?.name ?? id;
}

export const CURRENT_USER: User = BY_ID.get(CURRENT_USER_ID)!;
