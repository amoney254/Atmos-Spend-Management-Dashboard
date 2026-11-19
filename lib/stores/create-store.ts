"use client";

import { useSyncExternalStore } from "react";

/**
 * Tiny in-memory external store for useSyncExternalStore — the same pattern
 * as the reference repo's ops-exceptions store, minus persistence: state
 * resets on reload by design. The server snapshot is always the initial
 * (seed) state so hydration matches.
 */
export function createStore<S>(initial: S) {
  let state = initial;
  const listeners = new Set<() => void>();

  function getState(): S {
    return state;
  }

  function setState(next: S | ((prev: S) => S)) {
    state = typeof next === "function" ? (next as (prev: S) => S)(state) : next;
    listeners.forEach((l) => l());
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function reset() {
    setState(initial);
  }

  function useStore(): S {
    return useSyncExternalStore(subscribe, getState, () => initial);
  }

  return { getState, setState, subscribe, useStore, reset };
}
