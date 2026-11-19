"use client";

import { useMemo } from "react";
import type { Bill, Department, GlAccount, SageData } from "@/lib/types";
import { SAGE } from "@/lib/seed/sage";
import { validateBillForPosting, type PostingProblem } from "@/lib/logic/accounting-validation";
import { DEPARTMENTS } from "@/lib/config/usali";
import { createStore } from "./create-store";

/** What Atmos last pulled from Sage Intacct. */
export const sageStore = createStore<SageData>(SAGE);
export const useSage = sageStore.useStore;

export function addSageVendor(id: string, name: string) {
  sageStore.setState((s) => (s.vendors.some((v) => v.id === id) ? s : { ...s, vendors: [...s.vendors, { id, name, active: true }] }));
}

/** Posting problems for a bill against the current Sage data. */
export function usePostingProblems(bill: Pick<Bill, "glAccount" | "propertyCode" | "allocation" | "department" | "period" | "vendorId"> | undefined): PostingProblem[] {
  const sage = useSage();
  return useMemo(() => (bill ? validateBillForPosting(bill, sage) : []), [bill, sage]);
}

export function problemsFor(bill: Pick<Bill, "glAccount" | "propertyCode" | "allocation" | "department" | "period" | "vendorId">): PostingProblem[] {
  return validateBillForPosting(bill, sageStore.getState());
}

/** Active Sage accounts grouped by USALI department, for every GL select. */
export function activeAccountGroups(accounts: GlAccount[], filter: (a: GlAccount) => boolean = (a) => a.type === "expense" || a.department === "capex"): { department: Department; accounts: GlAccount[] }[] {
  return DEPARTMENTS.map((d) => ({ department: d, accounts: accounts.filter((a) => a.active && a.department === d && filter(a)) })).filter((g) => g.accounts.length > 0);
}
