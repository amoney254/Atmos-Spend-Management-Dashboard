"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useNavBadges } from "@/lib/data/nav-badges";
import { useScopedHref, usePropertyScopeValue, withScope } from "@/lib/stores/scope-store";
import { SegmentCount, SegmentedControl } from "@/components/primitives/segmented";
import { NAV_SECTIONS, matchNav, splitSegments, type NavItem, type NavSection } from "./nav-config";

const MORE_KEY = "__more";

/** Level 2: the active section's sub-pages as a left-aligned segmented control. */
export function SubNav() {
  const pathname = usePathname();
  const { sectionId, href } = matchNav(pathname);
  const section = NAV_SECTIONS.find((s) => s.id === sectionId);
  if (!section || section.items.length < 2) return null;
  return <SectionSegments key={section.id} section={section} activeHref={href} />;
}

function SectionSegments({ section, activeHref }: { section: NavSection; activeHref: string | null }) {
  const badges = useNavBadges();
  const scope = usePropertyScopeValue();
  const { visible, more } = splitSegments(section);
  const activeInMore = more.find((i) => i.href === activeHref);
  const [open, setOpen] = useState(false);
  const [menuLeft, setMenuLeft] = useState(16);
  const moreCount = more.reduce((n, i) => n + (i.badge?.tone === "alert" ? badges[i.badge.key] : 0), 0);

  const segments = visible.map((i) => ({
    key: i.href,
    href: withScope(i.href, scope),
    label: i.label,
    count: i.badge ? badges[i.badge.key] : undefined,
    countTone: i.badge?.tone === "alert" ? ("alert" as const) : ("neutral" as const),
  }));

  return (
    <nav aria-label={`${section.label} pages`} className="relative px-4 pb-1 pt-1 sm:px-6">
      <SegmentedControl
        className="info-surface"
        ariaLabel={`${section.label} pages`}
        segments={segments}
        active={activeInMore ? MORE_KEY : activeHref}
        trailing={
          more.length > 0 ? (
            <button
              type="button"
              data-indicator-key={MORE_KEY}
              aria-haspopup="menu"
              aria-expanded={open}
              aria-current={activeInMore ? "page" : undefined}
              onClick={(e) => {
                setMenuLeft(e.currentTarget.offsetLeft + 16);
                setOpen((o) => !o);
              }}
              className={cn(
                "relative flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[0.8125rem] font-medium transition-colors duration-[140ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30",
                activeInMore ? "text-text-primary" : "text-text-secondary hover:text-text-primary"
              )}
            >
              {activeInMore ? activeInMore.label : "More"}
              {moreCount > 0 && <SegmentCount count={moreCount} tone="alert" />}
              <ChevronDown size="0.8125rem" className={cn("text-text-tertiary transition-transform duration-[140ms]", open && "rotate-180")} aria-hidden />
            </button>
          ) : undefined
        }
      />
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div
            role="menu"
            aria-label={`More ${section.label} pages`}
            className="absolute top-[calc(100%+0.25rem)] z-40 w-60 animate-drop-in rounded-[1.125rem] bg-surface-elevated p-1.5 shadow-pop"
            style={{ left: menuLeft }}
          >
            {more.map((i) => (
              <MoreLink key={i.href} item={i} active={i.href === activeHref} onNavigate={() => setOpen(false)} count={i.badge ? badges[i.badge.key] : undefined} />
            ))}
          </div>
        </>
      )}
    </nav>
  );
}

function MoreLink({ item, active, onNavigate, count }: { item: NavItem; active: boolean; onNavigate: () => void; count?: number }) {
  const href = useScopedHref(item.href);
  return (
    <Link
      role="menuitem"
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center justify-between gap-3 rounded-[0.625rem] px-3 py-2 text-[0.8125rem] transition-colors hover:bg-surface-2",
        active ? "font-medium text-text-primary" : "text-text-secondary hover:text-text-primary"
      )}
    >
      {item.label}
      {count !== undefined && <SegmentCount count={count} tone={item.badge?.tone === "alert" ? "alert" : "neutral"} />}
    </Link>
  );
}
