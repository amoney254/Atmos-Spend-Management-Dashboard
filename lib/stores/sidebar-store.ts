"use client";

import { useSyncExternalStore } from "react";

// Which sidebar sections the user has toggled open, remembered in
// localStorage. Every read and write is wrapped: storage can be blocked.
const KEY = "atmos-payments-open-sections";
const listeners = new Set<() => void>();
let cache: string[] | null = null;
const EMPTY: string[] = [];

function load(): string[] {
  if (cache) return cache;
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cache = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    cache = [];
  }
  return cache;
}

function save(next: string[]) {
  cache = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable — the open set just won't survive reload.
  }
  listeners.forEach((l) => l());
}

export function toggleSection(id: string) {
  const current = load();
  save(current.includes(id) ? current.filter((x) => x !== id) : [...current, id]);
}

export function openSection(id: string) {
  const current = load();
  if (!current.includes(id)) save([...current, id]);
}

export function useOpenSections(): string[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    load,
    () => EMPTY
  );
}
