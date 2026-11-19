"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Sidebar } from "./sidebar";
import { TopNav } from "./top-nav";
import { CommandPalette } from "./command-palette";
import { ToastStack } from "@/components/shared/toast-stack";
import { useToasts } from "@/lib/stores/toast-store";
import { ScopeUrlSync } from "@/lib/stores/scope-store";
import { PROPERTY_CODES } from "@/lib/data/properties";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const toasts = useToasts();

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

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-lg focus:bg-surface-elevated focus:px-3 focus:py-2 focus:text-[13px]">
        Skip to content
      </a>
      <TopNav onOpenPalette={() => setPaletteOpen(true)} mobileNavOpen={mobileNavOpen} onToggleMobileNav={() => setMobileNavOpen((o) => !o)} />
      <Sidebar mobileOpen={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />
      <div className="pt-16 lg:pl-[260px]">
        <main id="main" className="mx-auto max-w-[1440px] px-4 sm:px-8">
          <div className="pb-24 pt-6">
            <div key={pathname} className="min-w-0 animate-fade-in">
              <Suspense fallback={null}>
                <ScopeUrlSync validCodes={PROPERTY_CODES} />
                {children}
              </Suspense>
            </div>
          </div>
        </main>
      </div>
      {paletteOpen && <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />}
      <ToastStack toasts={toasts} />
    </>
  );
}
