"use client";

import Link from "next/link";
import { Menu, X } from "lucide-react";
import { HotelifyWordmark } from "./hotelify-wordmark";
import { TopBar } from "./topbar";

/** Full-width app bar: wordmark on the left, search, notifications and avatar on the right. No navigation lives here. */
export function TopNav({ onOpenPalette, mobileNavOpen, onToggleMobileNav }: { onOpenPalette: () => void; mobileNavOpen: boolean; onToggleMobileNav: () => void }) {
  return (
    <header className="fixed inset-x-0 top-0 z-40 flex h-16 items-center justify-between gap-3 border-b border-border bg-bg px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggleMobileNav}
          aria-label={mobileNavOpen ? "Close menu" : "Open menu"}
          aria-expanded={mobileNavOpen}
          aria-controls="app-sidebar"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-border-strong bg-surface-1 text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30 lg:hidden"
        >
          {mobileNavOpen ? <X size={15} /> : <Menu size={15} />}
        </button>
        <Link href="/card/transactions" className="shrink-0 rounded-md transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30" aria-label="Hotelify home">
          <HotelifyWordmark />
        </Link>
      </div>
      <TopBar onOpenPalette={onOpenPalette} />
    </header>
  );
}
