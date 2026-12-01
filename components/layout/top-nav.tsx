"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { useNavBadges } from "@/lib/data/nav-badges";
import { useScopedHref } from "@/lib/stores/scope-store";
import { HotelifyWordmark } from "./hotelify-wordmark";
import { TopBar } from "./topbar";
import { HOME_HREF, NAV_SECTIONS, matchNav, sectionNeedsAction, type NavSection } from "./nav-config";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30";

/** Top bar inside the app window: wordmark and sections on the left, search, account and notifications on the right. */
export function TopNav({ onOpenPalette, mobileNavOpen, onToggleMobileNav }: { onOpenPalette: () => void; mobileNavOpen: boolean; onToggleMobileNav: () => void }) {
  return (
    <header className="app-topbar">
      <div className="flex h-[var(--topbar-h)] items-center gap-8 px-4 sm:px-6 lg:px-8">
        <Link href={HOME_HREF} className={cn("shrink-0 rounded-md transition-opacity hover:opacity-80", FOCUS)} aria-label="Hotelify home">
          <HotelifyWordmark />
        </Link>
        <PillNav className="hidden lg:flex" />
        <div className="ml-auto flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={onToggleMobileNav}
            aria-label={mobileNavOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileNavOpen}
            aria-controls="section-sheet"
            className={cn("press flex h-8 items-center gap-2 rounded-[var(--radius-control)] px-2.5 text-[0.8125rem] font-medium text-text-primary hover:bg-surface-2 lg:hidden", FOCUS)}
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

/**
 * Level 1: the sections as plain text links. The current section is ink and
 * medium weight with an underline; the rest are grey.
 */
export function PillNav({ className }: { className?: string }) {
  const pathname = usePathname();
  const { sectionId } = matchNav(pathname);
  return (
    <nav aria-label="Sections" className={cn("min-w-0", className)}>
      <ul className="flex items-center gap-0.5">
        {NAV_SECTIONS.map((s) => (
          <SectionLink key={s.id} section={s} active={s.id === sectionId} />
        ))}
      </ul>
    </nav>
  );
}

function SectionLink({ section, active }: { section: NavSection; active: boolean }) {
  const href = useScopedHref(section.href);
  const badges = useNavBadges();
  const needs = sectionNeedsAction(section, badges);
  return (
    <li className="relative">
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex h-8 items-center gap-1.5 whitespace-nowrap border-b-2 rounded-t-[var(--radius-control)] px-2.5 text-[0.8125rem] transition-colors duration-[140ms]",
          FOCUS,
          active ? "border-text-primary font-medium text-text-primary" : "border-transparent text-text-secondary hover:bg-surface-2 hover:text-text-primary"
        )}
      >
        {section.label}
        {needs > 0 && <span className="text-[0.75rem] tabular-nums text-text-secondary" aria-label={`${needs} need action`}>{needs}</span>}
      </Link>
    </li>
  );
}
