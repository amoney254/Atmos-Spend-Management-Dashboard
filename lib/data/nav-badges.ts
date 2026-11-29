"use client";

import { useMemo } from "react";
import type { NavBadgeKey } from "@/components/layout/nav-config";
import { useBills, useRecurring, useVendorRequests, useVendors } from "@/lib/stores/billpay-store";
import { useExpenses } from "@/lib/stores/expenses-store";
import { useCurrentUser } from "@/components/data/viewer-context";
import { billsNeedingApprovalBy } from "./bills";

/** Live sidebar and notification counts, computed from the stores. */
export function useNavBadges(): Record<NavBadgeKey, number> & { missingItems: number } {
  const bills = useBills();
  const requests = useVendorRequests();
  const vendors = useVendors();
  const recurring = useRecurring();
  const expenses = useExpenses();
  const userId = useCurrentUser().id;
  return useMemo(
    () => ({
      billsForApproval: billsNeedingApprovalBy(bills, userId).length,
      vendorsForApproval: requests.filter((r) => r.status === "pending").length,
      failedPayments: bills.filter((b) => b.status === "failed").length,
      billDrafts: bills.filter((b) => b.status === "draft").length,
      recurringBills: recurring.filter((r) => r.active).length,
      vendors: vendors.filter((v) => v.status === "active").length,
      missingItems: bills.filter((b) => b.missingItems.length > 0 && ["needs-approval", "draft", "sent-back", "scheduled"].includes(b.status)).length + expenses.filter((e) => e.receipt === "missing").length,
    }),
    [bills, requests, vendors, recurring, expenses, userId]
  );
}
