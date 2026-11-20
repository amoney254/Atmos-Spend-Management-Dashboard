"use client";

import { useMemo } from "react";
import { createStore } from "./create-store";
import { useCardTxns } from "./card-store";
import { useExpenses } from "./expenses-store";
import { DEFAULT_FOLLOWUP_SETTINGS, type AgentMode, type FollowUp, type FollowUpSettings } from "@/lib/data/agents";
import { planFollowUps } from "@/lib/data/agent-plan";
import { actionTimestamp } from "@/lib/seed/clock";

export type AgentId = "receipts" | "coding" | "capture";

type AgentsState = {
  enabled: Record<AgentId, boolean>;
  /** Coding and capture modes; the receipt agent's mode lives in its settings. */
  modes: Record<"coding" | "capture", AgentMode>;
  settings: FollowUpSettings;
  paused: string[];
  nudges: Record<string, string[]>;
};

export const agentsStore = createStore<AgentsState>({ enabled: { receipts: true, coding: true, capture: true }, modes: { coding: "autonomous", capture: "autonomous" }, settings: DEFAULT_FOLLOWUP_SETTINGS, paused: [], nudges: {} });
export const useAgents = agentsStore.useStore;

export const agentActions = {
  toggle: (id: AgentId, on: boolean) => agentsStore.setState((s) => ({ ...s, enabled: { ...s.enabled, [id]: on } })),
  mode: (id: "coding" | "capture", mode: AgentMode) => agentsStore.setState((s) => ({ ...s, modes: { ...s.modes, [id]: mode } })),
  settings: (patch: Partial<FollowUpSettings>) => agentsStore.setState((s) => ({ ...s, settings: { ...s.settings, ...patch } })),
  nudge: (id: string) => agentsStore.setState((s) => ({ ...s, nudges: { ...s.nudges, [id]: [...(s.nudges[id] ?? []), new Date(actionTimestamp()).toISOString()] } })),
  pause: (id: string, paused: boolean) => agentsStore.setState((s) => ({ ...s, paused: paused ? [...new Set([...s.paused, id])] : s.paused.filter((x) => x !== id) })),
};

/** Every receipt follow-up: card charges and out-of-pocket expenses, planned by the current mode. */
export function useFollowUps(): FollowUp[] {
  const txns = useCardTxns();
  const expenses = useExpenses();
  const { settings, paused, nudges, enabled } = useAgents();
  return useMemo(() => planFollowUps(txns, expenses, { settings, paused, nudges, enabled: enabled.receipts }), [txns, expenses, settings, paused, nudges, enabled.receipts]);
}

export function useFollowUpFor(id: string | null | undefined): FollowUp | undefined {
  const all = useFollowUps();
  return id ? all.find((f) => f.subject.id === id) : undefined;
}
