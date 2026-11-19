import { SEED_NOW } from "./now";

// Actions (approve, sync now, add note) need a timestamp. They run in event
// handlers, never during render, and are stamped on the seed timeline:
// SEED_NOW plus however long this page has been open.
const LOADED_AT = typeof performance !== "undefined" ? performance.now() : 0;

export function actionNow(): Date {
  const elapsed = typeof performance !== "undefined" ? performance.now() - LOADED_AT : 0;
  return new Date(SEED_NOW.getTime() + Math.max(0, elapsed));
}

export function actionTimestamp(): string {
  return actionNow().toISOString();
}
