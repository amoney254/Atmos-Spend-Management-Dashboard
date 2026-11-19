"use client";

import { useCallback } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Query-string-backed state for tabs, filters, sort and page, so any view
 * can be shared and survives reload. Writes with history.replaceState,
 * which Next.js syncs into useSearchParams without a server round-trip.
 */
export function useQueryParams() {
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const get = useCallback((key: string): string | null => searchParams.get(key), [searchParams]);

  const set = useCallback(
    (updates: Record<string, string | number | null | undefined>) => {
      const params = new URLSearchParams(window.location.search);
      for (const [k, v] of Object.entries(updates)) {
        if (v === null || v === undefined || v === "") params.delete(k);
        else params.set(k, String(v));
      }
      const qs = params.toString();
      window.history.replaceState(null, "", `${pathname}${qs ? `?${qs}` : ""}`);
    },
    [pathname]
  );

  return { get, set, searchParams };
}

/** One string param with a default. Setting the default removes it from the URL. */
export function useQueryState<T extends string>(key: string, fallback: T, allowed?: readonly T[]): [T, (v: T) => void] {
  const { get, set } = useQueryParams();
  const raw = get(key);
  const value = (raw !== null && (!allowed || (allowed as readonly string[]).includes(raw)) ? raw : fallback) as T;
  const setValue = useCallback((v: T) => set({ [key]: v === fallback ? null : v }), [set, key, fallback]);
  return [value, setValue];
}
