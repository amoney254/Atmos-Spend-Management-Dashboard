import { vi } from "vitest";

// Shared next/navigation mock: tests set `navState.pathname` / `navState.search`
// before rendering. Query-string writes (history.replaceState) update
// navState.search and re-render, as Next.js does in the browser.
export const navState = { pathname: "/card/transactions", search: "" };

export const routerMock = { push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn(), forward: vi.fn() };

const listeners = new Set<() => void>();
const nativeReplace = window.history.replaceState.bind(window.history);
window.history.replaceState = (data: unknown, unused: string, url?: string | URL | null) => {
  nativeReplace(data, unused, url);
  navState.search = window.location.search.replace(/^\?/, "");
  listeners.forEach((l) => l());
};

function syncLocation() {
  // Keep window.location in step with what the test set, so writes start from it.
  if (window.location.search.replace(/^\?/, "") !== navState.search || window.location.pathname !== navState.pathname) nativeReplace(null, "", `${navState.pathname}${navState.search ? `?${navState.search}` : ""}`);
  return navState.search;
}

vi.mock("next/navigation", async () => {
  const React = await import("react");
  return {
    usePathname: () => navState.pathname,
    useSearchParams: () => {
      const search = React.useSyncExternalStore(
        (l) => {
          listeners.add(l);
          return () => listeners.delete(l);
        },
        syncLocation,
        () => navState.search
      );
      return React.useMemo(() => new URLSearchParams(search), [search]);
    },
    useRouter: () => routerMock,
    useParams: () => ({}),
    redirect: vi.fn(),
    notFound: vi.fn(),
  };
});
