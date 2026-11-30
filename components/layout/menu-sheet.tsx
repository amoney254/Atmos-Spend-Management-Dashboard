"use client";

import { useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { useNavBadges } from "@/lib/data/nav-badges";
import { usePropertyScopeValue, withScope } from "@/lib/stores/scope-store";
import { SegmentCount } from "@/components/primitives/segmented";
import { ACCOUNT_NAV, NAV_SECTIONS, matchNav } from "./nav-config";

/** Below 1024px the pill nav collapses into one "Menu" capsule that opens this sheet of sections and their sub-pages. */
export function MenuSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const { sectionId, href: activeHref } = matchNav(pathname);
  const badges = useNavBadges();
  const scope = usePropertyScopeValue();
  const panelRef = useRef<HTMLDivElement>(null);
  useFocusTrap(panelRef, open, onClose);

  return (
    <div className={cn("fixed inset-0 z-50 transition-opacity duration-[220ms] lg:hidden", open ? "opacity-100" : "pointer-events-none opacity-0")} aria-hidden={!open} inert={!open}>
      <div className="absolute inset-0 bg-black/20" onClick={onClose} />
      <div
        ref={panelRef}
        id="section-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Sections"
        className={cn(
          "absolute inset-x-2 top-2 max-h-[calc(100vh-1rem)] overflow-y-auto rounded-[1.5rem] bg-surface-elevated p-2 shadow-pop transition-transform duration-[260ms] ease-[var(--ease-out)]",
          open ? "translate-y-0" : "-translate-y-4"
        )}
      >
        <div className="flex items-center justify-between px-3 pb-1 pt-2">
          <p className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">Sections</p>
          <button type="button" onClick={onClose} aria-label="Close menu" className="press flex h-8 w-8 items-center justify-center rounded-full bg-surface-2 text-text-secondary hover:text-text-primary">
            <X size="0.9375rem" />
          </button>
        </div>
        <ul className="grid gap-1 sm:grid-cols-2">
          {NAV_SECTIONS.map((s) => {
            const Icon = s.icon;
            const active = s.id === sectionId;
            return (
              <li key={s.id} className={cn("rounded-[var(--radius-tile)] p-1.5", active && "bg-surface-2")}>
                <Link href={withScope(s.href, scope)} onClick={onClose} aria-current={active && s.items.length < 2 ? "page" : undefined} className="flex items-center gap-2.5 rounded-[0.625rem] px-2.5 py-2 text-[0.875rem] font-medium text-text-primary">
                  <Icon size="0.9375rem" strokeWidth={1.75} className="text-text-secondary" />
                  {s.label}
                </Link>
                {s.items.length > 1 && (
                  <ul className="flex flex-col pb-1 pl-[2.125rem]">
                    {s.items.map((i) => (
                      <li key={i.href}>
                        <Link
                          href={withScope(i.href, scope)}
                          onClick={onClose}
                          aria-current={i.href === activeHref ? "page" : undefined}
                          className={cn("flex items-center justify-between gap-2 rounded-[0.625rem] px-2.5 py-1.5 text-[0.8125rem]", i.href === activeHref ? "font-medium text-text-primary" : "text-text-secondary hover:text-text-primary")}
                        >
                          {i.label}
                          {i.badge && <SegmentCount count={badges[i.badge.key]} tone={i.badge.tone === "alert" ? "alert" : "neutral"} />}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mx-3 my-2 h-px bg-border" />
        <ul className="flex gap-1 px-1.5 pb-1.5">
          {ACCOUNT_NAV.map(({ label, href, icon: Icon }) => (
            <li key={href}>
              <Link href={href} onClick={onClose} className="flex items-center gap-2 rounded-full px-3 py-2 text-[0.8125rem] text-text-secondary hover:bg-surface-2 hover:text-text-primary">
                <Icon size="0.875rem" />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
