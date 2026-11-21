"use client";

import Link from "next/link";
import { Building2 } from "lucide-react";
import { EmptyState } from "@/components/primitives/empty-state";
import { Pill } from "@/components/primitives/pill";
import { UsageBar } from "@/components/primitives/usage-bar";
import { Card } from "@/components/primitives/card";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { PageTabs } from "@/components/shared/page-tabs";
import { DateRangePill } from "@/components/shared/date-range-pill";
import { BillsForApprovalView } from "@/components/billpay/bills-for-approval-view";
import { TransactionsView } from "@/components/card/transactions-view";
import { ExpensesView } from "@/components/expenses/expenses-view";
import { FlexPayView } from "@/components/credit/flexpay-view";
import { useQueryParams, useQueryState } from "@/hooks/use-query-state";
import { formatCurrency, formatNumber } from "@/lib/format";
import { DATE_RANGE_KEYS, dateRangeFor, type DateRangeKey } from "@/lib/date-range";
import { TODAY } from "@/lib/seed/now";
import { propertyByCode } from "@/lib/data/properties";
import { hasFlaggedBill, needsAttention } from "@/lib/data/property-spend";
import { useFlexPaySummary } from "@/lib/stores/derived";
import { useAttentionInputs } from "./use-property-data";
import { PropertyOverview } from "./property-overview";
import { PropertyCash } from "./property-cash";
import type { Property } from "@/lib/types";

export const PROPERTY_TABS = ["overview", "bills", "card", "expenses", "cash", "flexpay"] as const;
type Tab = (typeof PROPERTY_TABS)[number];
const TAB_LABEL: Record<Tab, string> = { overview: "Overview", bills: "Invoices", card: "Card", expenses: "Expenses", cash: "Cash", flexpay: "FlexPay" };

export function PropertyDetailView({ code }: { code: string }) {
  const p = propertyByCode(code);
  if (!p)
    return (
      <PageBody>
        <PageHeader title="Property not found" back={{ href: "/properties", label: "Properties" }} />
        <EmptyState
          icon={Building2}
          title="Property not found"
          description={`No property has the code ${code}.`}
          action={
            <Link href="/properties" className="text-[0.8125rem] underline underline-offset-2">
              Back to Properties
            </Link>
          }
        />
      </PageBody>
    );
  return <PropertyDetail p={p} />;
}

function PropertyDetail({ p }: { p: Property }) {
  const inputs = useAttentionInputs();
  const items = needsAttention(p.code, inputs);
  const { set } = useQueryParams();
  const [tab] = useQueryState<Tab>("tab", "overview", PROPERTY_TABS);
  const [rangeKey, setRange] = useQueryState<DateRangeKey>("range", "mtd", DATE_RANGE_KEYS);
  const range = dateRangeFor(rangeKey, TODAY);
  return (
    <PageBody>
      <PageHeader
        back={{ href: "/properties", label: "Properties" }}
        title={p.name}
        status={items.length ? <Pill tone={hasFlaggedBill(items) ? "negative" : "warning"}>{items.length} open</Pill> : <Pill tone="positive">All clear</Pill>}
        subtitle={`${p.code} · ${p.brand} · ${p.city}, ${p.state} · ${formatNumber(p.rooms)} rooms`}
        right={<DateRangePill value={rangeKey} onChange={setRange} />}
      />
      <PageTabs
        ariaLabel="Property"
        tabs={PROPERTY_TABS.map((t) => ({ id: t, label: TAB_LABEL[t] }))}
        active={tab}
        onChange={(t) => set({ tab: t === "overview" ? null : t, view: null, page: null, sort: null, dir: null, txn: null })}
      />
      {tab === "overview" && <PropertyOverview p={p} range={range} isMtd={rangeKey === "mtd"} items={items} />}
      {tab === "bills" && <BillsForApprovalView lockedPropertyCode={p.code} />}
      {tab === "card" && <TransactionsView lockedPropertyCode={p.code} />}
      {tab === "expenses" && <ExpensesView lockedPropertyCode={p.code} />}
      {tab === "cash" && <PropertyCash p={p} />}
      {tab === "flexpay" && <PropertyFlexPay p={p} />}
    </PageBody>
  );
}

function PropertyFlexPay({ p }: { p: Property }) {
  const { byProperty } = useFlexPaySummary();
  const f = byProperty[p.code];
  return (
    <div className="flex flex-col gap-6">
      <Card className="p-5">
        <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">FlexPay sub-limit</h2>
        <p className="mt-1 text-[max(11px,0.75rem)] text-text-tertiary">Open FlexPay balance at {p.name} against its {p.brand} sub-limit.</p>
        <div className="mt-4 max-w-xl">
          <UsageBar used={f.used} limit={f.limit} showLabel ariaLabel={`${p.name} FlexPay sub-limit`} />
        </div>
        <dl className="mt-3 flex gap-8 text-[0.8125rem]">
          <div>
            <dt className="text-[max(11px,0.75rem)] text-text-tertiary">Used</dt>
            <dd className="tabular-nums text-text-primary">{formatCurrency(f.used, { cents: true })}</dd>
          </div>
          <div>
            <dt className="text-[max(11px,0.75rem)] text-text-tertiary">Available</dt>
            <dd className="tabular-nums text-text-primary">{formatCurrency(f.available, { cents: true })}</dd>
          </div>
        </dl>
      </Card>
      <FlexPayView lockedPropertyCode={p.code} />
    </div>
  );
}
