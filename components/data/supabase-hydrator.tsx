"use client";

import { useEffect } from "react";
import type { Bill, User } from "@/lib/types";
import { billsStore, usersStore } from "@/lib/stores/billpay-store";

/**
 * Supabase mode: replaces the seed members and invoices in the client stores
 * with what the server read for the signed-in user (already filtered by RLS).
 * Every screen that reads useBills()/useUsers() then shows real data.
 */
export function SupabaseHydrator({ users, bills }: { users: User[]; bills: Bill[] }) {
  useEffect(() => {
    usersStore.setState(users);
    billsStore.setState(bills);
  }, [users, bills]);
  return null;
}
