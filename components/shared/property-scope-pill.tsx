"use client";

import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { PROPERTIES, propertiesByRegion, propertyByCode } from "@/lib/data/properties";
import { setPropertyScope, usePropertyScopeValue } from "@/lib/stores/scope-store";

export function usePropertyScope(): { scope: string | null; setScope: (code: string | null) => void } {
  return { scope: usePropertyScopeValue(), setScope: setPropertyScope };
}

export function PropertyScopePill() {
  const { scope, setScope } = usePropertyScope();
  const [open, setOpen] = useState(false);
  const current = scope ? propertyByCode(scope) : null;
  const label = current ? current.name : `All properties (${PROPERTIES.length})`;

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
        className="flex h-8 items-center gap-2 rounded-full border border-border-strong bg-surface-1 px-3 text-[12px] text-text-secondary transition-colors hover:border-text-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
      >
        {label}
        <ChevronDown size={12} className={cn("text-text-tertiary transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div role="listbox" aria-label="Properties" className="absolute right-0 top-[calc(100%+6px)] z-40 max-h-[420px] w-72 overflow-y-auto rounded-lg border border-border-strong bg-surface-elevated py-1 shadow-xl">
            <Option label={`All properties (${PROPERTIES.length})`} selected={!scope} onClick={() => choose(null)} />
            {propertiesByRegion().map((g) => (
              <div key={g.region} className="border-t border-border pt-1">
                <p className="px-3 pb-1 pt-2 text-[10px] font-medium uppercase tracking-[0.08em] text-text-tertiary">{g.region}</p>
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
      className={cn("flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-surface-2", selected ? "text-text-primary" : "text-text-secondary hover:text-text-primary")}
    >
      <span className="flex-1">
        {label}
        {sublabel && <span className="ml-1.5 text-[12px] text-text-tertiary">{sublabel}</span>}
      </span>
      {selected && <Check size={13} className="text-text-primary" />}
    </button>
  );
}
