"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { createStore } from "./create-store";

// Global property scope. The store is the source of truth; the URL
// (?property=CODE) mirrors it so a view can be shared, and it is read once
// on first load so a shared link opens in the right scope.
const scopeStore = createStore<string | null>(null);

export const usePropertyScopeValue = scopeStore.useStore;

export function setPropertyScope(code: string | null) {
  scopeStore.setState(code);
}

export function getPropertyScope() {
  return scopeStore.getState();
}

/** Appends ?property= to an internal href when a scope is active. */
export function withScope(href: string, scope: string | null): string {
  if (!scope) return href;
  const [path, query = ""] = href.split("?");
  const params = new URLSearchParams(query);
  params.set("property", scope);
  return `${path}?${params.toString()}`;
}

export function useScopedHref(href: string): string {
  return withScope(href, usePropertyScopeValue());
}

/** Keeps ?property in the URL in step with the store. Mount inside a Suspense boundary. */
export function ScopeUrlSync({ validCodes }: { validCodes: string[] }) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const scope = usePropertyScopeValue();
  const initialized = useRef(false);

  useEffect(() => {
    const param = searchParams.get("property");
    if (!initialized.current) {
      initialized.current = true;
      if (param && validCodes.includes(param) && param !== scope) {
        setPropertyScope(param);
        return;
      }
    }
    if ((param ?? null) === scope) return;
    const params = new URLSearchParams(searchParams.toString());
    if (scope) params.set("property", scope);
    else params.delete("property");
    const qs = params.toString();
    window.history.replaceState(null, "", `${pathname}${qs ? `?${qs}` : ""}`);
  }, [searchParams, pathname, scope, validCodes]);

  return null;
}
