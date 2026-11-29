"use client";

import { useCurrentUser } from "@/components/data/viewer-context";
import { useMemo, useState } from "react";
import { Paperclip } from "lucide-react";
import { Card, CardTitle } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { DataTable, type Column } from "@/components/primitives/table";
import { Drawer } from "@/components/primitives/drawer";
import { Field, Select, Textarea } from "@/components/primitives/input";
import { Pill } from "@/components/primitives/pill";
import { FilterChip } from "@/components/primitives/filter-chip";
import { SegmentedControl } from "@/components/primitives/segmented";
import { NumberTile } from "@/components/primitives/number-tile";
import { SegmentBar } from "@/components/charts/grammar";
import { BarRowList } from "@/components/bar-row-list";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { StatTile } from "@/components/shared/stat-tile";
import { PropertyScopePill, usePropertyScope } from "@/components/shared/property-scope-pill";
import { CardSpendSelects, NoMatchingSpend, UsaliChips, useCardSpendFilters } from "./spend-filters";
import { useQueryParams, useQueryState } from "@/hooks/use-query-state";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { CARD_CATEGORIES, CASH_BACK_ARCHIVE_2026, OPEN_STATEMENT_ID } from "@/lib/data/card";
import { TIER_LABEL, byDept, byTier, canRequestTier, cashBackBy, cashBackOf, requestFor, requestStatusText, tierOf, totalCashBack, type Tier } from "@/lib/data/rewards";
import { CASH_BACK_2024, CASH_BACK_2025, type TierRequest } from "@/lib/seed/tier-requests";
import { USALI_CHIP_LABEL } from "@/lib/data/card-filters";
import { DEPT_COLOR } from "@/lib/card-art";
import { DEPARTMENT_LABEL } from "@/lib/config/usali";
import { propertyName } from "@/lib/data/properties";
import { formatDate, money } from "@/lib/format";
import { TODAY } from "@/lib/seed/now";
import { updateTxn, useCardTxns, useStatements } from "@/lib/stores/card-store";
import { requestHotelOpsTier, useTierRequests } from "@/lib/stores/rewards-store";
import { toast } from "@/lib/stores/toast-store";
import type { CardTransaction } from "@/lib/types";

const TIER_COLOR: Record<Tier, string> = { "hotel-ops": "#1D1D1F", "everything-else": "#B9B5AE" };
const TIER_VIEWS = ["all", "hotel-ops", "everything-else", "requests"] as const;
type TierView = (typeof TIER_VIEWS)[number];
const TIER_VIEW_LABEL: Record<TierView, string> = { all: "All", "hotel-ops": "Hotel operations", "everything-else": "Everything else", requests: "Tier requests" };

function RequestStatus({ r }: { r: TierRequest }) {
  const tone = r.status === "approved" ? "positive" : r.status === "review" ? "scheduled" : "neutral";
  return (
    <span className="flex flex-col items-start gap-0.5">
      <Pill tone={tone}>{requestStatusText(r)}</Pill>
      {r.reason && <span className="text-[max(11px,0.75rem)] text-text-tertiary">{r.reason}</span>}
    </span>
  );
}

/** The request form. Without a receipt the button stays disabled until one is attached. */
function TierRequestDrawer({ txn, requests, onClose }: { txn: CardTransaction | null; requests: TierRequest[]; onClose: () => void }) {
  const me = useCurrentUser();
  const [category, setCategory] = useState("");
  const [note, setNote] = useState("");
  if (!txn) return null;
  const gate = canRequestTier(txn, requests);
  const needsReceipt = !gate.ok && gate.reason === "needs-receipt";
  return (
    <Drawer open onClose={onClose} title="Request hotel operations tier" subtitle={`${txn.merchant} · ${money(txn.amount)} · ${formatDate(txn.date)}`} width={480}>
      <div className="flex flex-col gap-4">
        <p className="text-[0.8125rem] text-text-secondary">ΛTMOS reviews the receipt. If the purchase is hotel operations supplies, the charge moves to Hotel operations and the difference is added to this cycle&apos;s cash back.</p>
        <Field label="What was it?" htmlFor="tier-cat">
          <Select id="tier-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Choose a category</option>
            {CARD_CATEGORIES.filter((c) => !["Software", "Advertising", "Gift cards", "Ground transportation"].includes(c)).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Note for ΛTMOS" htmlFor="tier-note">
          <Textarea id="tier-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Bath towels for the fourth-floor refresh." />
        </Field>
        <div className="flex items-center justify-between gap-3 rounded-[0.875rem] bg-surface-2 px-4 py-3 text-[0.8125rem]">
          <span className="text-text-secondary">{txn.receipt ? "Receipt attached" : "No receipt yet"}</span>
          {!txn.receipt && (
            <Button
              size="sm"
              onClick={() => {
                updateTxn(txn.id, { receipt: true });
                toast(`Receipt attached to ${txn.merchant}.`);
              }}
            >
              <Paperclip size="0.8125rem" />
              Attach receipt
            </Button>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!gate.ok || !category}
            onClick={() => {
              const r = requestHotelOpsTier(txn, category, note, me.name);
              if (!r.ok) return toast(r.message);
              toast(`${txn.merchant} is with ΛTMOS for review.`);
              setCategory("");
              setNote("");
              onClose();
            }}
          >
            {needsReceipt ? "Attach the receipt first" : "Send for review"}
          </Button>
        </div>
      </div>
    </Drawer>
  );
}

/**
 * Card › Rewards: cash back by charge, with totals for this cycle, the year
 * and all time, and breakdowns by tier, department, property and cardholder.
 * Totals only, never a rate.
 */
export function RewardsView() {
  const loading = useSimulatedLoading();
  const txns = useCardTxns();
  const statements = useStatements();
  const requests = useTierRequests();
  const { scope } = usePropertyScope();
  const { get, set } = useQueryParams();
  const spendFilters = useCardSpendFilters();
  const { apply: applySpend } = spendFilters;
  const [view] = useQueryState<TierView>("tier", "all", TIER_VIEWS);
  const openId = get("request");
  const cycleStart = statements.find((s) => s.id === OPEN_STATEMENT_ID)!.periodStart;

  const earned = useMemo(() => applySpend(txns.filter((t) => t.status !== "declined" && (!scope || t.propertyCode === scope))), [txns, scope, applySpend]);
  const cycle = earned.filter((t) => t.date >= cycleStart && t.date <= TODAY);
  const thisCycle = totalCashBack(cycle, requests);
  const closed2026 = statements.filter((s) => s.periodStart.startsWith(TODAY.slice(0, 4)) && s.id !== OPEN_STATEMENT_ID);
  // Year to date: archived months, closed 2026 statements, then this cycle. Filters and scope apply to this cycle only.
  const filtered = spendFilters.active || !!scope;
  const ytd = filtered ? totalCashBack(earned.filter((t) => t.date.startsWith(TODAY.slice(0, 4))), requests) : CASH_BACK_ARCHIVE_2026 + closed2026.reduce((s, st) => s + st.cashBack, 0) + thisCycle;
  const lifetime = filtered ? null : ytd + CASH_BACK_2025 + CASH_BACK_2024;
  const inReview = requests.filter((r) => r.status === "review");

  const tiers = byTier(cycle, requests);
  const depts = byDept(cycle, requests);
  const properties = cashBackBy(cycle, requests, (t) => t.propertyCode).slice(0, 5);
  const holders = cashBackBy(cycle, requests, (t) => t.cardholderName).slice(0, 5);

  const rows = useMemo(() => {
    if (view === "requests") return earned.filter((t) => requestFor(t, requests)).concat(txns.filter((t) => t.status === "declined" && requestFor(t, requests)));
    return earned.filter((t) => view === "all" || tierOf(t, requests) === view);
  }, [earned, txns, requests, view]);

  const columns: Column<CardTransaction>[] = [
    { key: "date", header: "Date", render: (t) => <span className="whitespace-nowrap tabular-nums">{formatDate(t.date)}</span>, sortValue: (t) => t.date + t.time },
    { key: "merchant", header: "Merchant", render: (t) => <span className="block min-w-[9.375rem] text-text-primary">{t.merchant}</span>, sortValue: (t) => t.merchant },
    { key: "holder", header: "Cardholder", render: (t) => <span className="whitespace-nowrap">{t.cardholderName}</span>, sortValue: (t) => t.cardholderName },
    { key: "property", header: "Property", render: (t) => <span className="whitespace-nowrap">{t.propertyCode === "GROUP" ? "Group" : propertyName(t.propertyCode).replace("Hotelify ", "")}</span> },
    {
      key: "dept",
      header: "USALI",
      render: (t) => (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap" title={DEPARTMENT_LABEL[t.department]}>
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: DEPT_COLOR[t.department] }} aria-hidden />
          {USALI_CHIP_LABEL[t.department]}
        </span>
      ),
      sortValue: (t) => t.department,
    },
    {
      key: "tier",
      header: "Tier",
      render: (t) => {
        const r = requestFor(t, requests);
        const gate = canRequestTier(t, requests);
        return (
          <span className="flex min-w-[11.875rem] flex-col items-start gap-1">
            <span className="whitespace-nowrap">{TIER_LABEL[tierOf(t, requests)]}</span>
            {r ? (
              <RequestStatus r={r} />
            ) : gate.ok || gate.reason === "needs-receipt" ? (
              <button type="button" onClick={(e) => (e.stopPropagation(), set({ request: t.id }))} className="text-[max(11px,0.75rem)] font-medium text-text-primary underline decoration-border-strong underline-offset-2 hover:decoration-text-primary">
                Request hotel operations tier
              </button>
            ) : null}
          </span>
        );
      },
      sortValue: (t) => tierOf(t, requests),
    },
    { key: "cb", header: "Cash back", align: "right", render: (t) => <span className="tabular-nums">{t.status === "declined" ? "—" : money(cashBackOf(t, requests))}</span>, sortValue: (t) => cashBackOf(t, requests) },
  ];

  return (
    <PageBody>
      <PageHeader title="Rewards" subtitle="Cash back earned on the ΛTMOS Corporate Card." right={<PropertyScopePill />} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <NumberTile photo="meadow" className="lg:col-span-6" label="Cash back earned this year" value={money(ytd)} caption={`Through ${formatDate(TODAY)}`} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-6">
          <StatTile label="This cycle" value={money(thisCycle)} caption={`Since ${formatDate(cycleStart)}`} />
          <StatTile label="Lifetime" value={lifetime === null ? "—" : money(lifetime)} caption={lifetime === null ? "Shown without filters" : "Since the card program started in 2024"} />
          <StatTile label="With ΛTMOS for review" value={String(inReview.length)} caption={inReview.length ? `${money(inReview.reduce((s, r) => s + (txns.find((t) => t.id === r.txnId)?.amount ?? 0), 0))} in charges` : "Nothing waiting"} />
          <Card>
            <CardTitle>By tier</CardTitle>
            <p className="mt-1 text-[0.8125rem] text-text-tertiary">This cycle</p>
            <SegmentBar className="mt-4" compact ariaLabel="Cash back this cycle by tier" segments={tiers.map((x) => ({ key: x.key, label: TIER_LABEL[x.key], value: x.amount, amount: money(x.amount), color: TIER_COLOR[x.key] }))} />
          </Card>
        </div>
      </div>

      <UsaliChips filters={spendFilters.filters} onChange={(dept) => spendFilters.update({ dept })} />
      <div className="flex flex-wrap items-center gap-3">
        <CardSpendSelects f={spendFilters} />
        {spendFilters.chips.map((c) => (
          <FilterChip key={c.k} label={c.label} onRemove={c.clear} />
        ))}
      </div>

      {spendFilters.active && earned.length === 0 ? (
        <NoMatchingSpend onClear={spendFilters.clear} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card>
              <CardTitle>By department</CardTitle>
              <p className="mt-1 text-[0.8125rem] text-text-tertiary">This cycle</p>
              <SegmentBar className="mt-4" compact ariaLabel="Cash back this cycle by department" segments={depts.map((d) => ({ key: d.key, label: USALI_CHIP_LABEL[d.key], value: d.amount, amount: money(d.amount), color: DEPT_COLOR[d.key] }))} />
            </Card>
            <Card>
              <CardTitle className="mb-4">By property</CardTitle>
              <BarRowList items={properties.map((p) => ({ id: p.key, label: p.key === "GROUP" ? "Group" : propertyName(p.key), value: p.amount, rightText: money(p.amount) }))} />
            </Card>
            <Card>
              <CardTitle className="mb-4">By cardholder</CardTitle>
              <BarRowList items={holders.map((h) => ({ id: h.key, label: h.key, value: h.amount, rightText: money(h.amount) }))} />
            </Card>
          </div>

          <Card className="p-0">
            <SectionHeader title="Cash back by charge" description={`${rows.length} charges · ${money(totalCashBack(rows, requests))}`} />
            <div className="mt-3 px-5">
              <SegmentedControl size="sm" role="tablist" ariaLabel="Tier" active={view} onChange={(k) => set({ tier: k === "all" ? null : k, page: null })} segments={TIER_VIEWS.map((v) => ({ key: v, label: TIER_VIEW_LABEL[v], count: v === "requests" ? requests.length : undefined }))} />
            </div>
            <div className="mt-4">
              <DataTable
                ariaLabel="Cash back by charge"
                columns={columns}
                data={rows}
                rowKey={(t) => t.id}
                loading={loading}
                pageSize={25}
                initialSortKey="date"
                page={Number(get("page") ?? "1") || 1}
                onPageChange={(p) => set({ page: p === 1 ? null : p })}
                emptyMessage="No charges in this view."
              />
            </div>
          </Card>
        </>
      )}
      <TierRequestDrawer key={openId ?? "none"} txn={txns.find((t) => t.id === openId) ?? null} requests={requests} onClose={() => set({ request: null })} />
    </PageBody>
  );
}
