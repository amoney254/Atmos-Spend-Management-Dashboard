"use client";

// Member admin from the UI. Seed mode: the in-memory store as before.
// Supabase mode: saved through app/actions/members.ts (pending member row +
// audit entry; invite email when the server has a secret key).

import type { User } from "@/lib/types";
import { inviteMemberAction, setMemberStatusAction } from "@/app/actions/members";
import type { InviteInput } from "@/lib/repositories/types";
import { inviteUser, setUserStatus, usersStore } from "./billpay-store";
import { failureMessage, persist, SAVES_TO_DATABASE } from "./persist";
import { toast } from "./toast-store";

/**
 * Invite someone. Seed mode adds them to the list and shows the usual toast.
 * Supabase mode adds them once the database accepted the invite, and the
 * toast says whether the email went out.
 */
export function inviteMember(input: InviteInput) {
  if (!SAVES_TO_DATABASE) {
    inviteUser(input);
    toast(`Invitation sent to ${input.email}.`);
    return;
  }
  inviteMemberAction(input)
    .then((res) => {
      if (!res.ok) return toast(`Not invited. ${failureMessage(res)}`);
      usersStore.setState((us) => [...us, res.value.user]);
      const e = res.value.email;
      toast(
        e.sent
          ? `Invitation sent to ${input.email}.`
          : e.reason === "already_registered"
            ? `${input.email} added. They already have a sign-in, so no email was sent; they can sign in now.`
            : `${input.email} added as invited. The invite email wasn't sent; ask them to sign in with this email.`
      );
    })
    .catch(() => toast("Not invited. Couldn't save. Try again."));
}

export function setMemberStatus(id: string, status: "active" | "deactivated") {
  const before = usersStore.getState().find((u) => u.id === id);
  setUserStatus(id, status);
  persist(
    () => setMemberStatusAction(id, status),
    () => before && usersStore.setState((us) => us.map((u) => (u.id === id ? before : u))),
    (v) => usersStore.setState((us) => us.map((u): User => (u.id === id ? { ...u, status: v.status } : u)))
  );
}
