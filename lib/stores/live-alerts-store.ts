"use client";

// Real-time alerts, simulated for the demo: every so often something "happens"
// (a large card charge, a new invoice to approve, a property nearing its card
// limit...). Each one goes into the bell like any other notification and pops
// up in the corner. The on/off switch is remembered in this browser.

import { useSyncExternalStore } from "react";
import { createStore } from "./create-store";
import { inboxStore } from "@/lib/notifications-store";
import type { InAppNotification } from "@/lib/seed/notifications";

export type LiveAlert = { id: string; eventId: string; title: string; fact: string; message: string; href: string; tone: "info" | "warn" };

const visible = createStore<LiveAlert[]>([]);
export const useLiveAlerts = visible.useStore;

const ENABLED_KEY = "atmos.liveAlerts";
const enabledListeners = new Set<() => void>();

function readEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setLiveAlertsEnabled(on: boolean) {
  try {
    localStorage.setItem(ENABLED_KEY, on ? "on" : "off");
  } catch {
    // Storage unavailable: the switch lasts until reload.
  }
  enabledOverride = on;
  enabledListeners.forEach((l) => l());
}

let enabledOverride: boolean | null = null;
export function liveAlertsEnabled(): boolean {
  return enabledOverride ?? readEnabled();
}

export function useLiveAlertsEnabled(): boolean {
  return useSyncExternalStore(
    (l) => {
      enabledListeners.add(l);
      return () => enabledListeners.delete(l);
    },
    liveAlertsEnabled,
    () => true
  );
}

const SHOW_MS = 9000;
let counter = 0;

/** Adds the alert to the bell and pops it up. */
export function raiseAlert(alert: Omit<LiveAlert, "id">, propertyCode: InAppNotification["propertyCode"], at: string) {
  counter += 1;
  const id = `LIVE-${counter}`;
  inboxStore.setState((ns) => [{ id, eventId: alert.eventId, at, fact: alert.fact, message: alert.message, href: alert.href, propertyCode, read: false }, ...ns]);
  visible.setState((v) => [...v.slice(-2), { ...alert, id }]);
  setTimeout(() => dismissAlert(id), SHOW_MS);
}

export function dismissAlert(id: string) {
  visible.setState((v) => v.filter((a) => a.id !== id));
}
