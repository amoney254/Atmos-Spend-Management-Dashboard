"use client";

import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card } from "@/components/primitives/card";
import { DataTable, EntityCell, type Column } from "@/components/primitives/table";
import { CompletionBar } from "@/components/primitives/usage-bar";
import { SectionHeader } from "@/components/shared/page-header";
import { HBar } from "@/components/charts/bars";
import { INK, LAVENDER, ORANGE } from "@/components/charts/grammar";
import { compactMoney } from "@/lib/logic/bar-geometry";
import { formatDate, money } from "@/lib/format";
import { PROPERTIES } from "@/lib/data/properties";
import type { OwnerCashOut } from "@/lib/data/cash";
import type { PropertyCode } from "@/lib/types";

export type PropertyCashRow = OwnerCashOut & { operating: number; payroll: number; reserve: number };

const KIND_LABEL = { ach: "ACH invoices", card: "Card statement", flexpay: "FlexPay repayments" } as const;

function Amount({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("tabular-nums", className)} title={money(value)}>
      {compactMoney(value)}
    </span>
  );
}

function SplitBar({ r, max, className }: { r: Pick<OwnerCashOut, "ach" | "card" | "flexpay" | "total">; max: number; className?: string }) {
  return (
    <HBar
      className={className}
      thicknessRem={0.375}
      fraction={max > 0 ? r.total / max : 0}
      ariaLabel={`${KIND_LABEL.ach} ${money(r.ach)} · ${KIND_LABEL.card} ${money(r.card)} · ${KIND_LABEL.flexpay} ${money(r.flexpay)}`}
      segments={[
        { value: r.ach, color: INK },
        { value: r.card, color: ORANGE },
        { value: r.flexpay, color: LAVENDER },
      ]}
    />
  );
}

/** Operating ÷ cash out next 4 weeks, as "2.4×". */
export function coverage(operating: number, out: number): number | null {
  return out > 0 ? operating / out : null;
}

function name(owner: PropertyCashRow["owner"]): { name: string; sub: string } {
  if (owner === "GROUP") return { name: "Group", sub: "Shared costs · allocated invoices" };
  const p = PROPERTIES.find((x) => x.code === owner)!;
  return { name: p.name, sub: `${p.city}, ${p.state}` };
}

/**
 * Payments Out › By property, next 4 weeks: each Operating account's balance
 * against what leaves it in the next 4 weeks, and whether it covers it.
 * Expanding a row shows the four weeks and the next 5 payments.
 */
export function ByPropertyCash({ rows, onOpen }: { rows: PropertyCashRow[]; onOpen: (code: PropertyCode) => void }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const max = Math.max(1, ...rows.map((r) => r.total));
  const totals = useMemo(() => {
    const c = (f: (r: PropertyCashRow) => number) => Math.round(rows.reduce((s, r) => s + Math.round(f(r) * 100), 0)) / 100;
    return { operating: c((r) => r.operating), payroll: c((r) => r.payroll), reserve: c((r) => r.reserve), ach: c((r) => r.ach), card: c((r) => r.card), flexpay: c((r) => r.flexpay), total: c((r) => r.total) };
  }, [rows]);
  const toggle = (key: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  const columns: Column<PropertyCashRow>[] = [
    {
      key: "property",
      header: "Property",
      render: (r) => {
        const n = name(r.owner);
        const isOpen = open.has(r.owner);
        return (
          <span className="flex min-w-[14rem] items-center gap-2">
            <button
              type="button"
              aria-label={`${isOpen ? "Collapse" : "Expand"} ${n.name}`}
              aria-expanded={isOpen}
              onClick={(e) => {
                e.stopPropagation();
                toggle(r.owner);
              }}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-text-secondary hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
              data-testid="expand-row"
            >
              <ChevronDown size="0.875rem" className={cn("transition-transform duration-200", isOpen && "rotate-180")} />
            </button>
            <EntityCell name={n.name} sub={n.sub} avatarName={n.name} />
          </span>
        );
      },
      sortValue: (r) => name(r.owner).name,
    },
    {
      key: "operating",
      header: "Operating",
      align: "right",
      render: (r) => (
        <span className="block whitespace-nowrap">
          <Amount value={r.operating} className="text-text-primary" />
          <span className="block text-[max(11px,0.75rem)] text-text-tertiary">{r.owner === "GROUP" ? "Group Operating" : <>Payroll <span title={money(r.payroll)}>{compactMoney(r.payroll)}</span> · Reserve <span title={money(r.reserve)}>{compactMoney(r.reserve)}</span></>}</span>
        </span>
      ),
      sortValue: (r) => r.operating,
    },
    {
      key: "out",
      header: "Cash out next 4 weeks",
      align: "right",
      render: (r) => (
        <span className="flex min-w-[10rem] flex-col gap-1.5">
          <Amount value={r.total} className="text-text-primary" />
          <SplitBar r={r} max={max} />
        </span>
      ),
      sortValue: (r) => r.total,
    },
    {
      key: "covered",
      header: "Covered",
      info: "The Operating balance ÷ cash out over the next 4 weeks. The bar fills at 1×.",
      render: (r) => {
        const c = coverage(r.operating, r.total);
        return c === null ? (
          <span className="text-[max(11px,0.75rem)] text-text-tertiary">No cash out</span>
        ) : (
          <span className="flex min-w-[7rem] flex-col gap-1" data-coverage={c.toFixed(2)}>
            <span className="flex items-baseline justify-between gap-2 text-[max(11px,0.75rem)]">
              <span className="text-text-tertiary">{c >= 1 ? "Covered" : "Short"}</span>
              <span className="text-[0.8125rem] tabular-nums text-text-primary">{c.toFixed(1)}×</span>
            </span>
            <CompletionBar done={r.operating} total={r.total} size="sm" ariaLabel="Operating balance against cash out" />
          </span>
        );
      },
      sortValue: (r) => coverage(r.operating, r.total) ?? 99,
    },
    {
      key: "next",
      header: "Next payment",
      render: (r) => {
        const n = r.next[0];
        return n ? (
          <span className="block min-w-[11rem] text-[0.8125rem]">
            <span className="block text-text-primary">
              {formatDate(n.date)} · <Amount value={n.amount} />
            </span>
            <span className="block truncate text-[max(11px,0.75rem)] text-text-tertiary">{n.payee}</span>
          </span>
        ) : (
          <span className="text-text-tertiary">—</span>
        );
      },
      sortValue: (r) => r.next[0]?.date ?? "9999",
    },
  ];

  return (
    <Card className="p-0" data-testid="by-property-cash">
      <SectionHeader
        title="By property, next 4 weeks"
        description="Each Operating virtual account's balance against what leaves it: ACH invoices, the card statement and FlexPay repayments."
      />
      <div className="flex flex-wrap items-center gap-4 px-6 pt-2 text-[max(11px,0.75rem)] text-text-secondary" aria-hidden>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: INK }} />ACH invoices</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: ORANGE }} />Card statement</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: LAVENDER }} />FlexPay repayments</span>
      </div>
      <div className="mt-2">
        <DataTable
          ariaLabel="By property, next 4 weeks"
          columns={columns}
          data={rows}
          rowKey={(r) => r.owner}
          initialSortKey="out"
          initialSortDir="desc"
          onRowClick={(r) => (r.owner === "GROUP" ? toggle(r.owner) : onOpen(r.owner))}
          expandedKeys={open}
          renderExpanded={(r) => <Expanded r={r} max={Math.max(1, ...r.weeks.map((w) => w.cashOut))} />}
          footer={{
            property: <span>Total · {rows.length} {rows.length === 1 ? "account" : "accounts"}</span>,
            operating: (
              <span className="block whitespace-nowrap" data-testid="total-operating">
                <Amount value={totals.operating} />
                <span className="block text-[max(11px,0.75rem)] font-normal text-text-tertiary">Payroll {compactMoney(totals.payroll)} · Reserve {compactMoney(totals.reserve)}</span>
              </span>
            ),
            out: (
              <span className="flex flex-col gap-1.5" data-testid="total-out">
                <Amount value={totals.total} />
              </span>
            ),
            covered: totals.total > 0 ? <span className="tabular-nums">{(totals.operating / totals.total).toFixed(1)}×</span> : null,
          }}
        />
      </div>
    </Card>
  );
}

function Expanded({ r, max }: { r: PropertyCashRow; max: number }) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[3fr_2fr]" data-testid="expanded-cash">
      <div>
        <p className="mb-2 text-[max(11px,0.75rem)] text-text-tertiary">By week</p>
        <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {r.weeks.map((w) => (
            <li key={w.weekStart} className="rounded-[0.75rem] bg-surface-1 p-3 shadow-[0_0_0_1px_var(--color-border)]">
              <span className="block text-[max(11px,0.75rem)] text-text-tertiary">Week of {formatDate(w.weekStart)}</span>
              <Amount value={w.cashOut} className="mt-0.5 block text-[1.0625rem] font-semibold text-text-primary" />
              <SplitBar className="mt-2" r={{ ach: w.ach, card: w.cardStatement, flexpay: w.flexpayRepayments, total: w.cashOut }} max={max} />
              <span className="mt-1.5 block text-[max(11px,0.75rem)] leading-snug text-text-tertiary">
                ACH {compactMoney(w.ach)} · Card {compactMoney(w.cardStatement)} · FlexPay {compactMoney(w.flexpayRepayments)}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <div>
        <p className="mb-2 text-[max(11px,0.75rem)] text-text-tertiary">Next {r.next.length} payments</p>
        <ul className="flex flex-col divide-y divide-border text-[0.8125rem]">
          {r.next.map((n, i) => (
            <li key={`${n.billId ?? n.loanId ?? n.kind}-${i}`} className="flex items-center justify-between gap-3 py-1.5">
              <span className="min-w-0">
                <span className="block truncate text-text-primary">{n.payee}</span>
                <span className="block text-[max(11px,0.75rem)] text-text-tertiary">{formatDate(n.date)} · {KIND_LABEL[n.kind]}</span>
              </span>
              <span className="shrink-0 tabular-nums text-text-primary" title={money(n.amount)}>{compactMoney(n.amount)}</span>
            </li>
          ))}
          {r.next.length === 0 && <li className="py-1.5 text-text-tertiary">Nothing scheduled.</li>}
        </ul>
      </div>
    </div>
  );
}
