"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { BOTTOM_NAV, NAV_SECTIONS, matchNav, type NavItem, type NavSection } from "./nav-config";
import { openSection, toggleSection, useOpenSections } from "@/lib/stores/sidebar-store";
import { useNavBadges } from "@/lib/data/nav-badges";
import { useScopedHref } from "@/lib/stores/scope-store";

const ROW_FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30";

function ActiveBar() {
  return <span className="absolute -left-3 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-text-primary" />;
}

function Badge({ count, tone }: { count: number; tone: "alert" | "count" }) {
  if (count <= 0) return null;
  if (tone === "alert")
    return (
      <span className="flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-negative px-1 text-[10px] font-medium tabular-nums text-white" aria-label={`${count} need action`}>
        {count}
      </span>
    );
  return <span className="text-[11px] tabular-nums text-text-tertiary">{count}</span>;
}

function SubLink({ item, active, onNavigate }: { item: NavItem; active: boolean; onNavigate?: () => void }) {
  const badges = useNavBadges();
  const href = useScopedHref(item.href);
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex items-center gap-2 rounded-lg pl-[30px] pr-2.5 text-[13px] transition-colors",
        ROW_FOCUS,
        active ? "text-text-primary" : "text-text-secondary hover:text-text-primary"
      )}
      style={{ height: 32 }}
    >
      {active && <ActiveBar />}
      <span className="flex-1 truncate">{item.label}</span>
      {item.badge && <Badge count={badges[item.badge.key]} tone={item.badge.tone} />}
    </Link>
  );
}

function SectionRow({
  section,
  expanded,
  active,
  activeHref,
  onNavigate,
}: {
  section: NavSection;
  expanded: boolean;
  active: boolean;
  activeHref: string | null;
  onNavigate?: () => void;
}) {
  const Icon = section.icon;
  const href = useScopedHref(section.href);
  const listId = `nav-${section.id}`;
  return (
    <li>
      <div className="relative flex items-center rounded-lg" style={{ height: 36 }}>
        {active && !section.items.some((i) => i.href === activeHref) && <ActiveBar />}
        <Link
          href={href}
          onClick={() => {
            openSection(section.id);
            onNavigate?.();
          }}
          className={cn(
            "flex h-full flex-1 items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors",
            ROW_FOCUS,
            active ? "text-text-primary" : "text-text-secondary hover:text-text-primary"
          )}
        >
          <Icon size={12} strokeWidth={2} className={active ? "text-text-primary" : "text-text-tertiary"} />
          <span className="flex-1">{section.label}</span>
        </Link>
        <button
          type="button"
          onClick={() => !active && toggleSection(section.id)}
          aria-expanded={expanded}
          aria-controls={listId}
          aria-label={`${expanded ? "Collapse" : "Expand"} ${section.label}`}
          className={cn("mr-1 flex h-7 w-7 items-center justify-center rounded-md text-text-tertiary hover:bg-surface-2 hover:text-text-primary", ROW_FOCUS)}
        >
          <ChevronRight size={12} strokeWidth={2} className={cn("transition-transform", expanded && "rotate-90")} />
        </button>
      </div>
      {expanded && (
        <ul id={listId} className="mb-1 flex flex-col gap-0.5">
          {section.items.map((item) => (
            <li key={item.href}>
              <SubLink item={item} active={activeHref === item.href} onNavigate={onNavigate} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function BottomLink({ label, href, icon: Icon, active, onNavigate }: (typeof BOTTOM_NAV)[number] & { active: boolean; onNavigate?: () => void }) {
  const scoped = useScopedHref(href);
  return (
    <Link
      href={scoped}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn("relative flex items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors", ROW_FOCUS, active ? "text-text-primary" : "text-text-secondary hover:text-text-primary")}
      style={{ height: 36 }}
    >
      {active && <ActiveBar />}
      <Icon size={12} strokeWidth={2} className={active ? "text-text-primary" : "text-text-tertiary"} />
      <span className="flex-1">{label}</span>
    </Link>
  );
}

export function Sidebar({ mobileOpen, onClose }: { mobileOpen: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const { sectionId, href: activeHref } = matchNav(pathname);
  const openIds = useOpenSections();

  return (
    <>
      <div
        className={cn("fixed inset-0 top-16 z-30 bg-black/30 transition-opacity lg:hidden", mobileOpen ? "opacity-100" : "pointer-events-none opacity-0")}
        onClick={onClose}
        aria-hidden
      />
      <aside
        id="app-sidebar"
        aria-label="Main navigation"
        className={cn(
          "fixed left-0 top-16 z-30 flex h-[calc(100%-4rem)] w-[260px] flex-col border-r border-border bg-surface-1 transition-transform duration-200 lg:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <nav className="flex-1 overflow-y-auto px-3 pb-4 pt-4" aria-label="Sections">
          <ul className="flex flex-col gap-0.5">
            {NAV_SECTIONS.map((section) => {
              const active = section.id === sectionId;
              return (
                <SectionRow
                  key={section.id}
                  section={section}
                  active={active}
                  expanded={active || openIds.includes(section.id)}
                  activeHref={activeHref}
                  onNavigate={onClose}
                />
              );
            })}
          </ul>
        </nav>

        <div className="shrink-0 border-t border-border px-3 py-3">
          <ul className="flex flex-col gap-0.5">
            {BOTTOM_NAV.map((item) => (
              <li key={item.href}>
                <BottomLink {...item} active={activeHref === item.href} onNavigate={onClose} />
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </>
  );
}
