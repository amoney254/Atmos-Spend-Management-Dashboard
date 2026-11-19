"use client";

import { createContext, useContext, useState } from "react";

// Cards on a page enter one after another (40ms apart, the first 8; the rest
// arrive together). Each card takes the next index once, at mount, in render
// order, which is the same on the server and the client.
type Counter = { next: () => number };
const CardIndexContext = createContext<Counter | null>(null);

function makeCounter(): Counter {
  let n = 0;
  return { next: () => n++ };
}

export const MAX_STAGGERED_CARDS = 8;

export function CardIndexProvider({ children }: { children: React.ReactNode }) {
  const [counter] = useState<Counter>(makeCounter);
  return <CardIndexContext.Provider value={counter}>{children}</CardIndexContext.Provider>;
}

/** This card's place in the entrance stagger, capped at 8. */
export function useCardIndex(): number {
  const counter = useContext(CardIndexContext);
  const [index] = useState(() => (counter ? Math.min(counter.next(), MAX_STAGGERED_CARDS) : 0));
  return index;
}
