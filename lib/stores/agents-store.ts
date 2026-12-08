"use client";

import { useMemo } from "react";
import { createStore } from "./create-store";
import { useCardTxns } from "./card-store";
import { useExpenses } from "./expenses-store";
import { DEFAULT_FOLLOWUP_SETTINGS, type FollowUp, type FollowUpSettings } from "@/lib/data/agents";
import { DEMO_BOUNDS, type BoundsState, type HotelBounds } from "@/lib/logic/receipt-bounds";
import type { PropertyOwner } from "@/lib/types";
import { planFollowUps } from "@/lib/data/agent-plan";
import { actionTimestamp } from "@/lib/seed/clock";

export type AgentId = "receipts";

type AgentsState = {
  enabled: Record<AgentId, boolean>;
  settings: FollowUpSettings;
  /** Each hotel's leniency and urgency: a group default and per-property overrides. */
  bounds: BoundsState;
  paused: string[];
  nudges: Record<string, string[]>;
};

export const agentsStore = createStore<AgentsState>({ enabled: { receipts: true }, settings: DEFAULT_FOLLOWUP_SETTINGS, bounds: DEMO_BOUNDS, paused: [], nudges: {} });
export const useAgents = agentsStore.useStore;

export const agentActions = {
  toggle: (id: AgentId, on: boolean) => agentsStore.setState((s) => ({ ...s, enabled: { ...s.enabled, [id]: on } })),
  groupBounds: (patch: Partial<HotelBounds>) => agentsStore.setState((s) => ({ ...s, bounds: { ...s.bounds, group: { ...s.bounds.group, ...patch } } })),
  propertyBounds: (code: PropertyOwner, patch: Partial<HotelBounds>) => agentsStore.setState((s) => ({ ...s, bounds: { ...s.bounds, byProperty: { ...s.bounds.byProperty, [code]: { ...s.bounds.byProperty[code], ...patch } } } })),
  resetProperty: (code: PropertyOwner) =>
    agentsStore.setState((s) => {
      const byProperty = { ...s.bounds.byProperty };
      delete byProperty[code];
      return { ...s, bounds: { ...s.bounds, byProperty } };
    }),
  settings: (patch: Partial<FollowUpSettings>) => agentsStore.setState((s) => ({ ...s, settings: { ...s.settings, ...patch } })),
  nudge: (id: string) => agentsStore.setState((s) => ({ ...s, nudges: { ...s.nudges, [id]: [...(s.nudges[id] ?? []), new Date(actionTimestamp()).toISOString()] } })),
  pause: (id: string, paused: boolean) => agentsStore.setState((s) => ({ ...s, paused: paused ? [...new Set([...s.paused, id])] : s.paused.filter((x) => x !== id) })),
};

/** Every receipt follow-up: card charges and out-of-pocket expenses, planned by the current mode. */
export function useFollowUps(): FollowUp[] {
  const txns = useCardTxns();
  const expenses = useExpenses();
  const { settings, paused, nudges, enabled, bounds } = useAgents();
  return useMemo(() => planFollowUps(txns, expenses, { settings, paused, nudges, enabled: enabled.receipts, bounds }), [txns, expenses, settings, paused, nudges, enabled.receipts, bounds]);
}

export function useFollowUpFor(id: string | null | undefined): FollowUp | undefined {
  const all = useFollowUps();
  return id ? all.find((f) => f.subject.id === id) : undefined;
}
