"use client";

import { useMemo } from "react";
import { createStore } from "./create-store";
import { useCardTxns } from "./card-store";
import { useExpenses } from "./expenses-store";
import { DEFAULT_FOLLOWUP_SETTINGS, buildFollowUp, expenseSubject, receiptAgentTxns, txnSubject, type FollowUp, type FollowUpSettings } from "@/lib/data/agents";
import { actionTimestamp } from "@/lib/seed/clock";
import { TODAY } from "@/lib/seed/now";

export type AgentId = "receipts" | "coding" | "capture";

type AgentsState = {
  enabled: Record<AgentId, boolean>;
  settings: FollowUpSettings;
  paused: string[];
  nudges: Record<string, string[]>;
};

export const agentsStore = createStore<AgentsState>({ enabled: { receipts: true, coding: true, capture: true }, settings: DEFAULT_FOLLOWUP_SETTINGS, paused: [], nudges: {} });
export const useAgents = agentsStore.useStore;

export const agentActions = {
  toggle: (id: AgentId, on: boolean) => agentsStore.setState((s) => ({ ...s, enabled: { ...s.enabled, [id]: on } })),
  settings: (patch: Partial<FollowUpSettings>) => agentsStore.setState((s) => ({ ...s, settings: { ...s.settings, ...patch } })),
  nudge: (id: string) => agentsStore.setState((s) => ({ ...s, nudges: { ...s.nudges, [id]: [...(s.nudges[id] ?? []), new Date(actionTimestamp()).toISOString()] } })),
  pause: (id: string, paused: boolean) => agentsStore.setState((s) => ({ ...s, paused: paused ? [...new Set([...s.paused, id])] : s.paused.filter((x) => x !== id) })),
};

/** Every receipt follow-up: card charges and out-of-pocket expenses. */
export function useFollowUps(): FollowUp[] {
  const txns = useCardTxns();
  const expenses = useExpenses();
  const { settings, paused, nudges, enabled } = useAgents();
  return useMemo(() => {
    const opts = (id: string, received: boolean) => ({ received, settings, paused: paused.includes(id) || !enabled.receipts, nudges: nudges[id] });
    const fromTxns = receiptAgentTxns(txns, TODAY).map((t) => buildFollowUp(txnSubject(t), opts(t.id, t.receipt)));
    const fromExpenses = expenses.filter((e) => e.source === "out-of-pocket" && e.receipt === "missing" && e.approvalStatus === "submitted").map((e) => buildFollowUp(expenseSubject(e), opts(e.id, false)));
    return [...fromTxns, ...fromExpenses];
  }, [txns, expenses, settings, paused, nudges, enabled.receipts]);
}

export function useFollowUpFor(id: string | null | undefined): FollowUp | undefined {
  const all = useFollowUps();
  return id ? all.find((f) => f.subject.id === id) : undefined;
}
