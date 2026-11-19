"use client";

import { useMemo } from "react";
import { buildJournal } from "@/lib/data/journal";
import { MAX_PENDING } from "@/lib/seed/sage-sync";
import { useBills } from "./billpay-store";
import { useCardTxns, useStatements } from "./card-store";
import { useLoans } from "./derived";

export function useJournal() {
  const bills = useBills();
  const loans = useLoans();
  const txns = useCardTxns();
  const statements = useStatements();
  return useMemo(() => buildJournal(bills, loans, txns, statements, MAX_PENDING), [bills, loans, txns, statements]);
}
