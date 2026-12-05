"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { buildSearchIndex, type SearchResult } from "@/lib/data/search-index";
import { useVirtualAccounts } from "@/lib/stores/payments-store";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { useBills, useVendors } from "@/lib/stores/billpay-store";
import { useCards } from "@/lib/stores/card-store";
import { useLoans } from "@/lib/stores/derived";

const MAX_RESULTS = 12;

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);
  useFocusTrap(panelRef, open, onClose);

  const bills = useBills();
  const vendors = useVendors();
  const cards = useCards();
  const loans = useLoans();
  const accounts = useVirtualAccounts();
  const index = useMemo(() => buildSearchIndex({ bills, vendors, cards, loans, accounts }), [bills, vendors, cards, loans, accounts]);

  const results = useMemo<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return index.filter((r) => r.group === "Pages").slice(0, 8);
    const terms = q.split(/\s+/);
    return index.filter((r) => terms.every((t) => r.keywords.toLowerCase().includes(t) || r.label.toLowerCase().includes(t))).slice(0, MAX_RESULTS);
  }, [query, index]);

  function select(result: SearchResult) {
    router.push(result.href);
    onClose();
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[14vh]">
      <div className="absolute inset-0 animate-[fade-only_200ms_var(--ease-out)] bg-black/20" onClick={onClose} />
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label="Search" className="relative w-full max-w-[40rem] animate-pop-in overflow-hidden rounded-[1.25rem] bg-surface-elevated shadow-pop">
        <div className="flex items-center gap-3 border-b border-border px-5 py-4">
          <Search size="1.0625rem" className="text-text-tertiary" />
          <input
            data-autofocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setCursor((c) => Math.min(c + 1, results.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setCursor((c) => Math.max(c - 1, 0));
              } else if (e.key === "Enter" && results[cursor]) {
                e.preventDefault();
                select(results[cursor]);
              }
            }}
            aria-label="Search pages, invoices, vendors, properties, cards, accounts and FlexPay"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-results"
            aria-activedescendant={results[cursor] ? `palette-${results[cursor].id}` : undefined}
            placeholder="Search pages, invoices, vendors, properties…"
            className="flex-1 bg-transparent text-[1.0625rem] text-text-primary placeholder:text-text-tertiary focus:outline-none font-semibold"
          />
          <kbd className="rounded-full bg-surface-2 px-2 py-0.5 font-sans text-[max(11px,0.75rem)] text-text-tertiary">Esc</kbd>
        </div>
        <div id="palette-results" role="listbox" className="max-h-[26.25rem] overflow-y-auto p-2">
          {results.length === 0 && <p className="px-4 py-6 text-center text-[0.8125rem] text-text-tertiary">No results found.</p>}
          {results.map((r, i) => (
            <button
              key={r.id}
              id={`palette-${r.id}`}
              type="button"
              role="option"
              aria-selected={i === cursor}
              onMouseEnter={() => setCursor(i)}
              onClick={() => select(r)}
              className={cn("flex w-full items-center justify-between gap-4 rounded-[0.75rem] px-3 py-2.5 text-left transition-colors duration-[120ms]", i === cursor && "bg-surface-2")}
            >
              <span className="min-w-0 truncate text-[0.8125rem] text-text-primary">{r.label}</span>
              <span className="shrink-0 text-[max(11px,0.75rem)] text-text-tertiary">
                {r.group} · {r.sublabel}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
