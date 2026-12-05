"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { useNavBadges } from "@/lib/data/nav-badges";
import { useScopedHref } from "@/lib/stores/scope-store";
import { useSlidingIndicator } from "@/hooks/use-sliding-indicator";
import { HoverSlider, useHoverSlider } from "@/hooks/use-hover-slider";
import { HotelifyWordmark } from "./hotelify-wordmark";
import { TopBar } from "./topbar";
import { HOME_HREF, NAV_SECTIONS, PILL_MORE_IDS, matchNav, sectionNeedsAction, type NavSection } from "./nav-config";

const PILL_MAIN = NAV_SECTIONS.filter((s) => !PILL_MORE_IDS.includes(s.id));
const PILL_MORE = NAV_SECTIONS.filter((s) => PILL_MORE_IDS.includes(s.id));
const MORE_KEY = "__more";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30";

/** Top bar inside the app window: wordmark, pill nav, search, team and notifications. */
export function TopNav({ onOpenPalette, mobileNavOpen, onToggleMobileNav }: { onOpenPalette: () => void; mobileNavOpen: boolean; onToggleMobileNav: () => void }) {
  const { hidden, scrolled } = useHideOnScroll();
  return (
    <header
      className="app-topbar"
      data-scrolled={scrolled ? "" : undefined}
      data-hidden={hidden ? "" : undefined}
      style={{ transform: hidden ? "translateY(-100%)" : "translateY(0)", transition: "transform 300ms cubic-bezier(0.2, 0.8, 0.2, 1)" }}
    >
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
            className={cn("press flex h-9 items-center gap-2 rounded-full bg-surface-1 px-3.5 text-[0.8125rem] font-normal text-text-primary shadow-[0_0_0_1px_var(--color-border)] lg:hidden", FOCUS)}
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
  const activeInMore = PILL_MORE.find((s) => s.id === sectionId);
  const ref = useRef<HTMLUListElement>(null);
  const { rect, animate } = useSlidingIndicator(ref, activeInMore ? MORE_KEY : sectionId);
  const hover = useHoverSlider(ref);
  const [open, setOpen] = useState(false);

  return (
    <nav aria-label="Sections" className={cn("relative shrink-0", className)}>
      <ul ref={ref} className="relative flex items-center gap-0.5 p-1">
        <HoverSlider {...hover} className="bottom-1 top-1" />
        {rect && (
          <li
            aria-hidden
            className={cn("pointer-events-none absolute bottom-1 left-0 top-1 rounded-full bg-text-primary", animate && "slide-indicator")}
            style={{ width: rect.width, transform: `translateX(${rect.x}px)` }}
          />
        )}
        {PILL_MAIN.map((s) => (
          <PillItem key={s.id} section={s} active={s.id === sectionId} indicatorReady={!!rect} />
        ))}
        {PILL_MORE.length > 0 && (
          <li className="relative" data-indicator-key={MORE_KEY}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={open}
              aria-current={activeInMore ? "page" : undefined}
              onClick={() => setOpen((o) => !o)}
              className={cn(
                "relative flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[0.8125rem] font-normal transition-colors duration-[140ms]",
                FOCUS,
                activeInMore ? "text-white" : "text-text-secondary hover:text-text-primary",
                activeInMore && !rect && "bg-text-primary"
              )}
            >
              {activeInMore ? activeInMore.label : "More"}
              <ChevronDown size="0.8125rem" className={cn("transition-transform duration-[140ms]", open && "rotate-180")} aria-hidden />
            </button>
          </li>
        )}
      </ul>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div role="menu" aria-label="More sections" className="absolute right-0 top-[calc(100%+0.375rem)] z-40 w-52 animate-drop-in rounded-[1.125rem] bg-surface-elevated p-1.5 shadow-pop">
            {PILL_MORE.map((s) => (
              <MoreSectionLink key={s.id} section={s} active={s.id === sectionId} onNavigate={() => setOpen(false)} />
            ))}
          </div>
        </>
      )}
    </nav>
  );
}

function MoreSectionLink({ section, active, onNavigate }: { section: NavSection; active: boolean; onNavigate: () => void }) {
  const href = useScopedHref(section.href);
  const Icon = section.icon;
  return (
    <Link
      role="menuitem"
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-2 rounded-[0.625rem] px-3 py-2 text-[0.8125rem] transition-colors hover:bg-surface-2",
        active ? "font-normal text-text-primary" : "text-text-secondary hover:text-text-primary"
      )}
    >
      <Icon size="0.875rem" strokeWidth={1.75} aria-hidden />
      {section.label}
    </Link>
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
          "relative flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[0.8125rem] font-normal transition-colors duration-[140ms]",
          FOCUS,
          active ? "text-white" : "text-text-secondary hover:text-text-primary",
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

/**
 * The top bar slides away while the page scrolls down and slides back as soon
 * as it scrolls up. The page scrolls inside the app window, not the browser.
 * `scrolled` gives the bar its background once content can pass under it.
 */
function useHideOnScroll() {
  const [hidden, setHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const el = document.querySelector<HTMLElement>("[data-app-window]");
    if (!el) return;
    let last = el.scrollTop;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const y = el.scrollTop;
        const delta = y - last;
        setScrolled(y > 4);
        if (y < 64) setHidden(false);
        else if (delta > 6) setHidden(true);
        else if (delta < -6) setHidden(false);
        if (Math.abs(delta) > 6) last = y;
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  return { hidden, scrolled };
}
