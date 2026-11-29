"use client";

import { useEffect } from "react";
import type { AtmosCard, Bill, CardStatement, CardTransaction, Expense, ExpensePolicy, ReceiptInboxItem, ReimbursementBatch, User } from "@/lib/types";
import { billsStore, usersStore } from "@/lib/stores/billpay-store";
import { cardsStore, cardTxnsStore, statementsStore } from "@/lib/stores/card-store";
import { batchesStore, expensePoliciesStore, expensesStore, receiptsStore } from "@/lib/stores/expenses-store";

export type HydratedData = {
  users: User[];
  bills: Bill[];
  cards: AtmosCard[];
  cardTxns: CardTransaction[];
  statements: CardStatement[];
  expenses: Expense[];
  receipts: ReceiptInboxItem[];
  policies: ExpensePolicy[];
  batches: ReimbursementBatch[];
};

/**
 * Supabase mode: replaces the seed data in the client stores with what the
 * server read for the signed-in member (already filtered by RLS). Every
 * screen that reads these stores then shows real data.
 */
export function SupabaseHydrator({ data }: { data: HydratedData }) {
  useEffect(() => {
    usersStore.setState(data.users);
    billsStore.setState(data.bills);
    cardsStore.setState(data.cards);
    cardTxnsStore.setState(data.cardTxns);
    statementsStore.setState(data.statements);
    expensesStore.setState(data.expenses);
    receiptsStore.setState(data.receipts);
    expensePoliciesStore.setState(data.policies);
    batchesStore.setState(data.batches);
  }, [data]);
  return null;
}
