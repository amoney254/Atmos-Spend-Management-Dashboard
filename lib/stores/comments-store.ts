"use client";

// Comments on invoices and card transactions, with @mentions. Kept in this
// browser (localStorage) so a thread survives a reload in the demo. A thread is
// keyed by what it's about: "bill:B-1002" or "txn:T-5004".

import { useSyncExternalStore } from "react";

export type Comment = { id: string; author: string; text: string; at: string; mentions: string[] };
type Threads = Record<string, Comment[]>;

const KEY = "atmos.comments.v1";

// A couple of example threads so the feature isn't empty on first look.
const EXAMPLES: Threads = {
  "bill:B-1002": [
    { id: "c-ex-1", author: "u-priya", text: "@Amanda Yeung this looks like the same linen delivery as last week's invoice. Holding it until Coastal confirms.", at: "2026-10-17T08:20:00-04:00", mentions: ["u-amanda"] },
    { id: "c-ex-2", author: "u-theo", text: "Checked with housekeeping: only one delivery arrived on the 9th.", at: "2026-10-17T10:05:00-04:00", mentions: [] },
  ],
  "bill:B-1004": [{ id: "c-ex-3", author: "u-dana", text: "This is the elevator modernization we budgeted in Q3. Work starts Nov 2.", at: "2026-10-18T09:40:00-04:00", mentions: [] }],
};

const EMPTY: Threads = {};
let state: Threads | null = null;
const listeners = new Set<() => void>();

function load(): Threads {
  if (state) return state;
  try {
    const saved = localStorage.getItem(KEY);
    state = saved ? { ...EXAMPLES, ...(JSON.parse(saved) as Threads) } : { ...EXAMPLES };
  } catch {
    state = { ...EXAMPLES };
  }
  return state;
}

function save(next: Threads) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable: the thread lasts until reload.
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

const NONE: Comment[] = [];

export function useComments(threadKey: string): Comment[] {
  return useSyncExternalStore(subscribe, () => load()[threadKey] ?? NONE, () => EMPTY[threadKey] ?? NONE);
}

/** Every thread, for counts. */
export function useAllComments(): Threads {
  return useSyncExternalStore(subscribe, load, () => EMPTY);
}

let counter = 0;
export function addComment(threadKey: string, c: Omit<Comment, "id">) {
  counter += 1;
  const all = load();
  save({ ...all, [threadKey]: [...(all[threadKey] ?? []), { ...c, id: `c-${Date.now()}-${counter}` }] });
}

export function deleteComment(threadKey: string, id: string) {
  const all = load();
  save({ ...all, [threadKey]: (all[threadKey] ?? []).filter((c) => c.id !== id) });
}
