"use client";

// Shared by the client-side action wrappers: the UI changes right away (as in
// the demo), and in supabase mode the change is also saved through a Server
// Function. If the database refuses, the change is rolled back and a toast
// explains. In seed mode nothing is sent.

import { DATA_SOURCE } from "@/lib/env";
import type { ActionResult } from "@/lib/repositories/types";
import { toast } from "./toast-store";

export const SAVES_TO_DATABASE = DATA_SOURCE === "supabase";

const FAILURE: Record<Exclude<ActionResult, { ok: true }>["code"], string> = {
  mfa_required: "Verify your authenticator code, then try again.",
  forbidden: "You don't have permission to do that.",
  not_found: "That isn't available to you.",
  invalid: "That changed. Refresh and try again.",
  conflict: "That already exists.",
  error: "Couldn't save. Try again.",
};

/** The sentence to show for a failed save. */
export function failureMessage(res: Exclude<ActionResult<unknown>, { ok: true }>): string {
  if (res.code === "invalid" || res.code === "forbidden" || res.code === "conflict") return capitalize(res.message);
  return FAILURE[res.code];
}

function capitalize(s: string): string {
  const t = s.trim();
  return t ? `${t[0].toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? "" : "."}` : FAILURE.error;
}

/** Saves in the background; on failure runs `rollback` and shows a toast. */
export function persist<T>(save: () => Promise<ActionResult<T>>, rollback: () => void, onSaved?: (value: T) => void): void {
  if (!SAVES_TO_DATABASE) return;
  save()
    .then((res) => {
      if (res.ok) return onSaved?.(res.value);
      rollback();
      toast(`Not saved. ${failureMessage(res)}`);
    })
    .catch(() => {
      rollback();
      toast(`Not saved. ${FAILURE.error}`);
    });
}
