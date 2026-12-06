"use client";

import { DATA_SOURCE } from "@/lib/env";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { TopNav } from "./top-nav";
import { SubNav } from "./sub-nav";
import { MenuSheet } from "./menu-sheet";
import { CommandPalette } from "./command-palette";
import { RouteMotion } from "./route-motion";
import { ToastStack } from "@/components/shared/toast-stack";
import { LiveAlerts } from "@/components/shared/live-alerts";
import { AssistantPanel } from "@/components/assistant/assistant-panel";
import { useToasts } from "@/lib/stores/toast-store";
import { ScopeUrlSync } from "@/lib/stores/scope-store";
import { useVisibleProperties } from "@/components/data/viewer-context";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const toasts = useToasts();
  const visibleProperties = useVisibleProperties();
  const validCodes = useMemo(() => visibleProperties.map((p) => p.code as string), [visibleProperties]);
  const windowRef = useRef<HTMLDivElement>(null);

  // The window scrolls, not the page: start each route at the top.
  useEffect(() => {
    windowRef.current?.scrollTo?.({ top: 0 });
  }, [pathname]);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  // Sign-in screens sit on the wallpaper without the app window and nav.
  if (pathname === "/login" || pathname?.startsWith("/login/")) {
    return (
      <>
        {children}
        <ToastStack toasts={toasts} />
      </>
    );
  }

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-full focus:bg-surface-elevated focus:px-4 focus:py-2 focus:text-[0.8125rem] focus:shadow-pop">
        Skip to content
      </a>
      <div ref={windowRef} className="app-window" data-app-window="">
        <TopNav onOpenPalette={() => setPaletteOpen(true)} mobileNavOpen={sheetOpen} onToggleMobileNav={() => setSheetOpen((o) => !o)} />
        <SubNav />
        <main id="main" className="px-4 pb-24 pt-[var(--main-pt)] sm:px-6 lg:px-8">
          <p role="note" className="my-4 rounded-xl bg-surface-2 px-4 py-3 text-[0.8125rem] text-text-secondary">
            {DATA_SOURCE === "seed" ? "Demo workspace · sample data. " : "Launch preview · some features still use demo data. "}
            Payments, bank connections and autopay are simulations; no money moves. Chat uses local rules, not an AI service.
            Coding, draft submission, policy edits and most settings save locally only.
          </p>
          <RouteMotion key={pathname} className="route-enter min-w-0">
            <Suspense fallback={null}>
              <ScopeUrlSync validCodes={validCodes} />
              {children}
            </Suspense>
          </RouteMotion>
        </main>
      </div>
      <MenuSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />
      {paletteOpen && <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />}
      <AssistantPanel />
      <LiveAlerts />
      <ToastStack toasts={toasts} />
    </>
  );
}
