import type { PropertyCode, PropertyOwner } from "@/lib/types";

// Each hotel's bounds for the receipt agent (Update 5 §3). Autonomous mode
// decides inside them; the fixed schedule ignores leniency.
//
// Leniency:
//  - Relaxed: waits past the person's usual reply window; at most 2 messages
//    a week; escalates only in the last 2 days before statement close.
//  - Balanced (default): the person's next reply window; the weekly limit from
//    the guardrails; escalates in the last 2.5 days.
//  - Strict: asks the same day (any time outside quiet hours); daily
//    reminders; escalates in the last 5 days.
// Urgency:
//  - Speed up N days before statement close (default 5): shorter waits and
//    daily reminders from then on.
//  - Chase sooner above $X (default $1,000).

export type Leniency = "relaxed" | "balanced" | "strict";
export const LENIENCY_LABEL: Record<Leniency, string> = { relaxed: "Relaxed", balanced: "Balanced", strict: "Strict" };

export type HotelBounds = {
  leniency: Leniency;
  /** Speed up this many days before statement close. */
  speedUpDays: number;
  /** Chase sooner above this amount. */
  chaseAbove: number;
  /** Who hears about it when a receipt stays open near close: the hotel's GM, or Finance. */
  escalateTo: "gm" | "finance";
};

export const DEFAULT_BOUNDS: HotelBounds = { leniency: "balanced", speedUpDays: 5, chaseAbove: 1_000, escalateTo: "gm" };

export type BoundsState = { group: HotelBounds; byProperty: Partial<Record<PropertyOwner, Partial<HotelBounds>>> };

/** Demo variety: Midtown is Strict, King Street Relaxed, the rest Balanced. */
export const DEMO_BOUNDS: BoundsState = { group: DEFAULT_BOUNDS, byProperty: { "NYC-MID": { leniency: "strict" }, "CHS-KNG": { leniency: "relaxed" } } };

/** A property's bounds: its own settings over the group default. */
export function boundsFor(state: BoundsState, code: PropertyOwner | PropertyCode | null | undefined): HotelBounds {
  return { ...state.group, ...(code ? state.byProperty[code] : undefined) };
}

/** True when a property has any setting of its own. */
export function hasOwnBounds(state: BoundsState, code: PropertyOwner): boolean {
  return Object.keys(state.byProperty[code] ?? {}).length > 0;
}

/** How leniency shapes the plan. */
export function leniencyRules(l: Leniency): { maxPerWeek: number | null; escalateWithinDays: number; minUnanswered: number; reminderGapDays: number | null; sameDay: boolean; delayHours: number } {
  if (l === "relaxed") return { maxPerWeek: 2, escalateWithinDays: 2, minUnanswered: 3, reminderGapDays: null, sameDay: false, delayHours: 20 };
  if (l === "strict") return { maxPerWeek: 7, escalateWithinDays: 5, minUnanswered: 2, reminderGapDays: 1, sameDay: true, delayHours: 0 };
  return { maxPerWeek: null, escalateWithinDays: 2.5, minUnanswered: 3, reminderGapDays: null, sameDay: false, delayHours: 0 };
}
