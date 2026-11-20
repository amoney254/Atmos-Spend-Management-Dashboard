"use client";

import { useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { useNavBadges } from "@/lib/data/nav-badges";
import { useScopedHref } from "@/lib/stores/scope-store";
import { useSlidingIndicator } from "@/hooks/use-sliding-indicator";
import { HotelifyWordmark } from "./hotelify-wordmark";
import { TopBar } from "./topbar";
import { HOME_HREF, NAV_SECTIONS, matchNav, sectionNeedsAction, type NavSection } from "./nav-config";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30";

/** Top bar inside the app window: wordmark, pill nav, search, team and notifications. */
export function TopNav({ onOpenPalette, mobileNavOpen, onToggleMobileNav }: { onOpenPalette: () => void; mobileNavOpen: boolean; onToggleMobileNav: () => void }) {
  return (
    <header className="app-topbar">
      <div className="flex h-[var(--topbar-h)] items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex min-w-0 shrink-0 items-center gap-3 lg:flex-1 lg:basis-0">
          <Link href={HOME_HREF} className={cn("shrink-0 rounded-md transition-opacity hover:opacity-80", FOCUS)} aria-label="Hotelify home">
            <HotelifyWordmark />
          </Link>
        </div>
        <PillNav className="hidden lg:flex" />
        <div className="flex flex-1 basis-0 items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onToggleMobileNav}
            aria-label={mobileNavOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileNavOpen}
            aria-controls="section-sheet"
            className={cn("press flex h-9 items-center gap-2 rounded-full bg-surface-1 px-3.5 text-[0.8125rem] font-medium text-text-primary shadow-[0_0_0_1px_var(--color-border)] lg:hidden", FOCUS)}
          >
            <Menu size="0.875rem" />
            Menu
          </button>
          <TopBar onOpenPalette={onOpenPalette} />
        </div>
      </div>
    </header>
  );
}

/** Level 1: the pill nav. Icon + label at ≥1360px, label only from 1024px. */
export function PillNav({ className }: { className?: string }) {
  const pathname = usePathname();
  const { sectionId } = matchNav(pathname);
  const ref = useRef<HTMLUListElement>(null);
  const { rect, animate } = useSlidingIndicator(ref, sectionId);

  return (
    <nav aria-label="Sections" className={cn("shrink-0", className)}>
      <ul ref={ref} className="info-surface relative flex items-center gap-0.5 rounded-full bg-surface-1 p-1 shadow-[0_0_0_1px_var(--color-border)]">
        {rect && (
          <li
            aria-hidden
            className={cn("pointer-events-none absolute bottom-1 left-0 top-1 rounded-full bg-text-primary", animate && "slide-indicator")}
            style={{ width: rect.width, transform: `translateX(${rect.x}px)` }}
          />
        )}
        {NAV_SECTIONS.map((s) => (
          <PillItem key={s.id} section={s} active={s.id === sectionId} indicatorReady={!!rect} />
        ))}
      </ul>
    </nav>
  );
}

function PillItem({ section, active, indicatorReady }: { section: NavSection; active: boolean; indicatorReady: boolean }) {
  const href = useScopedHref(section.href);
  const badges = useNavBadges();
  const needs = sectionNeedsAction(section, badges);
  const Icon = section.icon;
  return (
    <li className="relative" data-indicator-key={section.id}>
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[0.8125rem] font-medium transition-colors duration-[140ms]",
          FOCUS,
          active ? "text-white" : "text-text-secondary hover:bg-bg hover:text-text-primary",
          active && !indicatorReady && "bg-text-primary"
        )}
      >
        <Icon size="0.875rem" strokeWidth={1.75} className="hidden shrink-0 min-[85rem]:block" aria-hidden />
        {section.label}
        {needs > 0 && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent" aria-label={`${needs} need action`} />}
      </Link>
    </li>
  );
}
