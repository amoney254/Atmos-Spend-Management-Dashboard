"use client";

import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { propertiesByRegion, propertyByCode } from "@/lib/data/properties";
import { useVisibleProperties } from "@/components/data/viewer-context";
import { setPropertyScope, usePropertyScopeValue } from "@/lib/stores/scope-store";

export function usePropertyScope(): { scope: string | null; setScope: (code: string | null) => void } {
  return { scope: usePropertyScopeValue(), setScope: setPropertyScope };
}

export function PropertyScopePill() {
  const { scope, setScope } = usePropertyScope();
  const [open, setOpen] = useState(false);
  const visible = useVisibleProperties();
  const visibleCodes = new Set(visible.map((p) => p.code));
  const current = scope ? propertyByCode(scope) : null;
  const label = current ? current.name : `All properties (${visible.length})`;

  function choose(code: string | null) {
    setScope(code);
    setOpen(false);
  }

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Property scope: ${label}`}
        onClick={() => setOpen((o) => !o)}
        className="press flex h-8 items-center gap-1.5 rounded-[var(--radius-control)] bg-surface-1 pl-3 pr-2.5 text-[0.8125rem] font-medium text-text-primary shadow-[0_0_0_1px_var(--color-border)] hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
      >
        {label}
        <ChevronDown size="0.75rem" className={cn("text-text-tertiary transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div role="listbox" aria-label="Properties" className="absolute right-0 top-[calc(100%+0.375rem)] z-40 max-h-[26.25rem] w-72 overflow-y-auto animate-drop-in rounded-[var(--radius-card)] bg-surface-elevated p-1 shadow-pop">
            <Option label={`All properties (${visible.length})`} selected={!scope} onClick={() => choose(null)} />
            {propertiesByRegion()
              .map((g) => ({ ...g, properties: g.properties.filter((p) => visibleCodes.has(p.code)) }))
              .filter((g) => g.properties.length > 0)
              .map((g) => (
              <div key={g.region} className="mt-1 border-t border-border pt-1">
                <p className="px-3 pb-1 pt-2 text-[max(11px,0.75rem)] text-text-tertiary">{g.region}</p>
                {g.properties.map((p) => (
                  <Option key={p.code} label={p.name} sublabel={`${p.city}, ${p.state}`} selected={scope === p.code} onClick={() => choose(p.code)} />
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Option({ label, sublabel, selected, onClick }: { label: string; sublabel?: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onClick}
      className={cn("flex w-full items-center gap-2 rounded-[0.25rem] px-3 py-1.5 text-left text-[0.8125rem] hover:bg-surface-2", selected ? "text-text-primary" : "text-text-secondary hover:text-text-primary")}
    >
      <span className="flex-1">
        {label}
        {sublabel && <span className="ml-1.5 text-[max(11px,0.75rem)] text-text-tertiary">{sublabel}</span>}
      </span>
      {selected && <Check size="0.8125rem" className="text-text-primary" />}
    </button>
  );
}
