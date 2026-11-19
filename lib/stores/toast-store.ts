"use client";

import { createStore } from "./create-store";
import type { ToastItem } from "@/components/shared/toast-stack";

const store = createStore<ToastItem[]>([]);
let counter = 0;

const TOAST_MS = 4200;

/** Shows a toast for every completed action ("Bill approved. Pays Oct 26 by ACH."). */
export function toast(text: string) {
  counter += 1;
  const id = `toast-${counter}`;
  store.setState((prev) => [...prev, { id, text }]);
  setTimeout(() => store.setState((prev) => prev.filter((t) => t.id !== id)), TOAST_MS);
}

export const useToasts = store.useStore;
