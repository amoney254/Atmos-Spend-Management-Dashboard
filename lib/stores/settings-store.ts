"use client";

import type { PaymentMethod } from "@/lib/types";
import { createStore } from "./create-store";

export type BillPaySettings = {
  autoCreateDrafts: boolean;
  defaultMethodForNewVendors: PaymentMethod;
};

export const billPaySettingsStore = createStore<BillPaySettings>({
  autoCreateDrafts: true,
  defaultMethodForNewVendors: "ach",
});
export const useBillPaySettings = billPaySettingsStore.useStore;

/** Security settings. Notification preferences live in lib/notifications-store.ts. */
export type AppSettings = { twoStep: boolean; sessionTimeout: string };
export const appSettingsStore = createStore<AppSettings>({ twoStep: true, sessionTimeout: "30" });
export const useAppSettings = appSettingsStore.useStore;
