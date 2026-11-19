"use client";

import { useEffect, useState } from "react";

const SKIP = process.env.NODE_ENV === "test";

/** Shows loading skeletons for a moment on first mount, the way a real fetch would. */
export function useSimulatedLoading(ms = 300): boolean {
  const [loading, setLoading] = useState(!SKIP);
  useEffect(() => {
    if (!loading) return;
    const t = setTimeout(() => setLoading(false), ms);
    return () => clearTimeout(t);
  }, [loading, ms]);
  return loading;
}
