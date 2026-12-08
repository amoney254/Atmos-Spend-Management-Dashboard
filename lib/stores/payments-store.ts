"use client";

import type { BankAccount, CardPolicy, FlexPayTerm, PropertyCode, VirtualAccount, VirtualAccountTxn } from "@/lib/types";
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

/** Repayments made from Make a Payment this session. `via: "flexpay"` means ΛTMOS paid the statement and the hotel repays later. */
export type ManualPayment = { id: string; kind: "card" | "flexpay"; loanIds: string[]; amount: number; date: ISODate; accountId: string; createdAt: string; via?: "ach" | "flexpay" };

/**
 * A card statement paid with FlexPay from Make a Payment: ΛTMOS pays the
 * statement on its due date and each property repays its share, plus the fee,
 * 30 or 60 days later from its Operating account.
 */
export type StatementFlexPay = { id: string; statementId: string; periodLabel: string; term: FlexPayTerm; payDate: ISODate; repayDate: ISODate; createdAt: string; shares: { owner: PropertyCode | "GROUP"; amount: number; fee: number; totalRepay: number }[] };
export const statementFlexPayStore = createStore<StatementFlexPay[]>([]);
export const useStatementFlexPay = statementFlexPayStore.useStore;
export function recordStatementFlexPay(p: Omit<StatementFlexPay, "id">) {
  statementFlexPayStore.setState((xs) => [...xs, { ...p, id: `SFP-${xs.length + 1}` }]);
}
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
