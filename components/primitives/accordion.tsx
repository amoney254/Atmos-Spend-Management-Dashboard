"use client";

import { useEffect, useId, useState } from "react";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

const KEY = "atmos.accordions";

function readOpen(page: string, id: string): boolean | null {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Record<string, boolean>>;
    return all[page]?.[id] ?? null;
  } catch {
    return null;
  }
}

function writeOpen(page: string, id: string, open: boolean) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Record<string, boolean>>;
    all[page] = { ...all[page], [id]: open };
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Storage blocked (private window, previews): the accordion still works, it just won't remember.
  }
}

/**
 * A white card that folds away secondary detail: a 56px header with the
 * title and a grey one-line summary carrying the key fact, and a chevron
 * that turns as the body opens (grid rows 0fr → 1fr over 280ms). Open state
 * is remembered per page. Never wrap something that needs action in one.
 */
export function Accordion({
  id,
  title,
  titleAddon,
  ariaLabel,
  summary,
  defaultOpen = false,
  children,
  className,
}: {
  id: string;
  title: string;
  /** A control drawn right after the title, such as a period picker. It does not toggle the accordion. */
  titleAddon?: React.ReactNode;
  /** Name for the toggle when a titleAddon changes what the title says. */
  ariaLabel?: string;
  summary?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const page = usePathname() ?? "";
  const [open, setOpen] = useState(defaultOpen);
  const uid = useId();
  const regionId = `${uid}-region`;
  const buttonId = `${uid}-button`;

  // Restore after mount so server and client render the same first frame.
  useEffect(() => {
    const saved = readOpen(page, id);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from browser storage
    if (saved !== null) setOpen(saved);
  }, [page, id]);

  const toggle = () => {
    setOpen(!open);
    writeOpen(page, id, !open);
  };

  return (
    <section data-card="" data-accordion={id} data-open={open || undefined} className={cn("info-surface rounded-[1.375rem] bg-surface-1 shadow-card", className)}>
      {titleAddon ? (
        // The toggle fills the header behind the text, so the addon can sit inside the title
        // without nesting one button inside another.
        <div className="relative flex min-h-14 items-center gap-4 px-6 py-3">
          <button
            id={buttonId}
            type="button"
            aria-expanded={open}
            aria-controls={regionId}
            aria-label={ariaLabel ?? title}
            onClick={toggle}
            className="absolute inset-0 rounded-[1.375rem] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
          />
          <span className="pointer-events-none relative min-w-0 flex-1">
            <span role="heading" aria-level={3} className="flex items-center gap-1.5 text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">
              {title}
              <span className="pointer-events-auto">{titleAddon}</span>
            </span>
            {summary && <span className="block truncate text-[0.8125rem] text-text-tertiary">{summary}</span>}
          </span>
          <ChevronDown size="1rem" className={cn("pointer-events-none relative shrink-0 text-text-tertiary transition-transform duration-[280ms] ease-[var(--ease-out)]", open && "rotate-180")} aria-hidden />
        </div>
      ) : (
      <h3 className="m-0">
        <button
          id={buttonId}
          type="button"
          aria-expanded={open}
          aria-controls={regionId}
          onClick={toggle}
          className="flex min-h-14 w-full items-center gap-4 rounded-[1.375rem] px-6 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">{title}</span>
            {summary && <span className="block truncate text-[0.8125rem] text-text-tertiary">{summary}</span>}
          </span>
          <ChevronDown size="1rem" className={cn("shrink-0 text-text-tertiary transition-transform duration-[280ms] ease-[var(--ease-out)]", open && "rotate-180")} aria-hidden />
        </button>
      </h3>
      )}
      <div id={regionId} role="region" aria-labelledby={buttonId} className={cn("grid transition-[grid-template-rows] duration-[280ms] ease-[var(--ease-out)] motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")} inert={!open}>
        <div className="min-h-0 overflow-hidden">
          <div className="px-6 pb-6">{children}</div>
        </div>
      </div>
    </section>
  );
}
