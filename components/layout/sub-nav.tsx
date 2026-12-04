"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useNavBadges } from "@/lib/data/nav-badges";
import { useScopedHref, usePropertyScopeValue, withScope } from "@/lib/stores/scope-store";
import { SegmentCount } from "@/components/primitives/segmented";
import { NAV_SECTIONS, matchNav, splitSegments, type NavItem, type NavSection } from "./nav-config";

/** Level 2: the active section's sub-pages as underlined text tabs on a hairline. */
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

  return (
    <nav aria-label={`${section.label} pages`} className="relative border-b border-border px-4 sm:px-6 lg:px-8">
      <ul className="-mb-px flex items-center gap-5 overflow-x-auto [scrollbar-width:none]">
        {visible.map((i) => (
          <li key={i.href}>
            <UnderlineTab href={withScope(i.href, scope)} active={i.href === activeHref} count={i.badge ? badges[i.badge.key] : undefined} tone={i.badge?.tone === "alert" ? "alert" : "neutral"}>
              {i.label}
            </UnderlineTab>
          </li>
        ))}
        {more.length > 0 && (
          <li>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={open}
              aria-current={activeInMore ? "page" : undefined}
              onClick={(e) => {
                const nav = e.currentTarget.closest("nav");
                setMenuLeft(e.currentTarget.getBoundingClientRect().left - (nav?.getBoundingClientRect().left ?? 0));
                setOpen((o) => !o);
              }}
              className={cn(TAB, activeInMore ? ACTIVE : INACTIVE)}
            >
              {activeInMore ? activeInMore.label : "More"}
              {moreCount > 0 && <SegmentCount count={moreCount} tone="alert" />}
              <ChevronDown size="0.8125rem" className={cn("text-text-tertiary transition-transform duration-[140ms]", open && "rotate-180")} aria-hidden />
            </button>
          </li>
        )}
      </ul>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div
            role="menu"
            aria-label={`More ${section.label} pages`}
            className="absolute top-[calc(100%+0.25rem)] z-40 w-60 animate-drop-in rounded-[var(--radius-card)] bg-surface-elevated p-1 shadow-pop"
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

const TAB =
  "relative flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 text-[0.8125rem] transition-colors duration-[140ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30";
const ACTIVE = "border-text-primary font-medium text-text-primary";
const INACTIVE = "border-transparent text-text-secondary hover:border-border-strong hover:text-text-primary";

function UnderlineTab({ href, active, count, tone, children }: { href: string; active: boolean; count?: number; tone: "alert" | "neutral"; children: React.ReactNode }) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={cn(TAB, active ? ACTIVE : INACTIVE)}>
      {children}
      {count !== undefined && <SegmentCount count={count} tone={tone} active={active} />}
    </Link>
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
        "flex items-center justify-between gap-3 rounded-[0.25rem] px-3 py-2 text-[0.8125rem] transition-colors hover:bg-surface-2",
        active ? "font-medium text-text-primary" : "text-text-secondary hover:text-text-primary"
      )}
    >
      {item.label}
      {count !== undefined && <SegmentCount count={count} tone={item.badge?.tone === "alert" ? "alert" : "neutral"} />}
    </Link>
  );
}
