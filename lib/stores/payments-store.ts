"use client";

import type { BankAccount, CardPolicy, VirtualAccount, VirtualAccountTxn } from "@/lib/types";
import { BANK_ACCOUNTS, VIRTUAL_ACCOUNTS, VIRTUAL_ACCOUNT_TXNS } from "@/lib/seed/banking";
import { CARD_POLICIES } from "@/lib/seed/policies";
import { createStore } from "./create-store";
import type { ISODate } from "@/lib/dates";

export const bankAccountsStore = createStore<BankAccount[]>(BANK_ACCOUNTS);
export const useBankAccounts = bankAccountsStore.useStore;
export const virtualAccountsStore = createStore<VirtualAccount[]>(VIRTUAL_ACCOUNTS);
export const useVirtualAccounts = virtualAccountsStore.useStore;
export const virtualAccountTxnsStore = createStore<VirtualAccountTxn[]>(VIRTUAL_ACCOUNT_TXNS);
export const useVirtualAccountTxns = virtualAccountTxnsStore.useStore;

/** Autopay debits each property's share from its own virtual account, set by the routing rules. */
export type AutopaySettings = { cardStatements: boolean; flexpay: boolean };
export const autopayStore = createStore<AutopaySettings>({ cardStatements: true, flexpay: true });
export const useAutopay = autopayStore.useStore;

/** Repayments made from Make a Payment this session. */
export type ManualPayment = { id: string; kind: "card" | "flexpay"; loanIds: string[]; amount: number; date: ISODate; accountId: string; createdAt: string };
export const manualPaymentsStore = createStore<ManualPayment[]>([]);
export const useManualPayments = manualPaymentsStore.useStore;

export const cardPoliciesStore = createStore<CardPolicy[]>(CARD_POLICIES);
export const useCardPolicies = cardPoliciesStore.useStore;

export function setAutopay(patch: Partial<AutopaySettings>) {
  autopayStore.setState((s) => ({ ...s, ...patch }));
}

export function recordManualPayment(p: Omit<ManualPayment, "id">) {
  manualPaymentsStore.setState((ps) => [{ ...p, id: `MP-${ps.length + 1}` }, ...ps]);
}

export function saveCardPolicy(policy: CardPolicy) {
  cardPoliciesStore.setState((ps) => ps.map((p) => (p.id === policy.id ? policy : p)));
}
