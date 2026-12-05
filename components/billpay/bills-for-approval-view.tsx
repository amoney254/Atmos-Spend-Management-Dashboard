"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Plus, SearchX, Upload } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Input, Select } from "@/components/primitives/input";
import { FilterChip } from "@/components/primitives/filter-chip";
import { DataTable, type SortState } from "@/components/primitives/table";
import { DeltaLine, deltaToneForSign } from "@/components/primitives/delta";
import { Tooltip } from "@/components/primitives/tooltip";
import { EmptyState } from "@/components/primitives/empty-state";
import { SkeletonTiles } from "@/components/primitives/skeleton";
import { PageHeader, SectionHeader } from "@/components/shared/page-header";
import { PageTabs } from "@/components/shared/page-tabs";
import { CardTitle } from "@/components/primitives/card";
import { DotGrid, Legend } from "@/components/charts/grammar";
import { urgencyColor, type Urgency } from "@/lib/chart-colors";
import { niceDotUnit } from "@/lib/data/overview";
import { StatRow, StatTile } from "@/components/shared/stat-tile";
import { DateRangePill } from "@/components/shared/date-range-pill";
import { PropertyScopePill, usePropertyScope } from "@/components/shared/property-scope-pill";
import { ScopedNote, ViewBody } from "@/components/shared/embedded";
import { useQueryParams } from "@/hooks/use-query-state";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { formatCurrency, formatSignedPercent, money, plural } from "@/lib/format";
import { addDays, diffDays } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { dateRangeFor, isDateRangeKey, type DateRangeKey } from "@/lib/date-range";
import { DEPARTMENTS, DEPARTMENT_LABEL } from "@/lib/config/usali";
import { actorName } from "@/lib/data/users";
import { useCurrentUser } from "@/components/data/viewer-context";
import { PROPERTIES, propertyName } from "@/lib/data/properties";
import { METHOD_LABEL, UNPAID_STATUSES, billAmountInScope, billInScope, billPropertyCodes, costPerOccupiedRoomForRange, dueBucket, sum, vendorOf, type DueBucket } from "@/lib/data/bills";
import { cannotApproveReason, canApprove, currentApproverId } from "@/lib/logic/approvals";
import { createBlankDraft, useBills, useVendors } from "@/lib/stores/billpay-store";
import { useSage } from "@/lib/stores/sage-store";
import { validateBillForPosting } from "@/lib/logic/accounting-validation";
import { withScope } from "@/lib/stores/scope-store";
import type { Bill, PaymentMethod, PropertyCode } from "@/lib/types";
import { VendorCell, billColumns } from "./bill-columns";
import { BillSummaryLine } from "./bill-summary";
import { ApproveModal, ChangeMethodModal, SendBackModal } from "./bill-modals";
import { UploadBillModal } from "./upload-bill-modal";

type TabId = "mine" | "open" | "missing" | "flagged" | "scheduled" | "sent-back";
const TABS: TabId[] = ["mine", "open", "missing", "flagged", "scheduled", "sent-back"];
const TAB_LABEL: Record<TabId, string> = { mine: "Needs your approval", open: "All open", missing: "Missing items", flagged: "Flagged", scheduled: "Scheduled", "sent-back": "Sent back" };
const EMPTY: Record<TabId, string> = {
  mine: "Nothing needs your approval.",
  open: "No open invoices.",
  missing: "No invoices are missing items.",
  flagged: "No flagged invoices.",
  scheduled: "No scheduled payments.",
  "sent-back": "No invoices are sent back.",
};
const DUE_LABEL: Record<DueBucket, string> = { overdue: "Overdue", next7: "Next 7 days", next30: "Next 30 days", later: "Later" };
const OPEN_FOR_TABS = ["needs-approval", "scheduled", "processing", "sent-back", "failed"];

function inTab(b: Bill, tab: TabId, userId: string): boolean {
  switch (tab) {
    case "mine":
      return currentApproverId(b) === userId;
    case "open":
      return OPEN_FOR_TABS.includes(b.status);
    case "missing":
      return OPEN_FOR_TABS.includes(b.status) && b.missingItems.length > 0;
    case "flagged":
      return OPEN_FOR_TABS.includes(b.status) && b.flags.length > 0;
    case "scheduled":
      return b.status === "scheduled";
    case "sent-back":
      return b.status === "sent-back";
  }
}

/** Aging buckets by days until due (negative = past due), colored on the urgency scale. */
const AGING_BUCKETS: { key: string; label: string; urgency: Urgency; test: (d: number) => boolean }[] = [
  { key: "31plus", label: "31+ days past due", urgency: "longOverdue", test: (d) => d < -30 },
  { key: "1to30", label: "1–30 days past due", urgency: "overdue", test: (d) => d < 0 && d >= -30 },
  { key: "week", label: "Due this week", urgency: "dueThisWeek", test: (d) => d >= 0 && d <= 7 },
  { key: "month", label: "Due in 8–30 days", urgency: "notDue", test: (d) => d > 7 && d <= 30 },
  { key: "later", label: "Due later", urgency: "notDue", test: (d) => d > 30 },
];

const RANGE_SHORT: Record<DateRangeKey, string> = { mtd: "MTD", "last-month": "last month", "90d": "last 90 days", qtd: "QTD", ytd: "YTD" };

export function BillsForApprovalView({ lockedPropertyCode }: { lockedPropertyCode?: PropertyCode } = {}) {
  const me = useCurrentUser();
  const router = useRouter();
  const loading = useSimulatedLoading();
  const bills = useBills();
  const vendors = useVendors();
  const sage = useSage();
  const { scope: urlScope, setScope } = usePropertyScope();
  const locked = !!lockedPropertyCode;
  const scope = lockedPropertyCode ?? urlScope;
  const { get, set } = useQueryParams();
  // Inside the property page, "tab" belongs to the page; this view's tabs use "view".
  const tabKey = locked ? "view" : "tab";

  const tab = (TABS as string[]).includes(get(tabKey) ?? "") ? (get(tabKey) as TabId) : locked ? "open" : "mine";
  const q = get("q") ?? "";
  const dept = get("dept") ?? "";
  const method = get("method") ?? "";
  const due = get("due") ?? "";
  const rangeKey: DateRangeKey = isDateRangeKey(get("range")) ? (get("range") as DateRangeKey) : "mtd";
  const sort: SortState = { key: get("sort") ?? "due", dir: get("dir") === "desc" ? "desc" : "asc" };
  const page = Number(get("page") ?? "1") || 1;

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState<null | "approve" | "send-back" | "method" | "upload">(null);

  const scoped = useMemo(() => bills.filter((b) => billInScope(b, scope)), [bills, scope]);

  // KPIs for the current property scope.
  const kpis = useMemo(() => {
    const unpaid = scoped.filter((b) => UNPAID_STATUSES.includes(b.status));
    const due7 = unpaid.filter((b) => b.dueDate >= TODAY && b.dueDate <= addDays(TODAY, 7));
    const mine = scoped.filter((b) => currentApproverId(b) === me.id);
    const oldest = mine.reduce((m, b) => Math.max(m, diffDays(b.receivedAt.slice(0, 10), TODAY)), 0);
    const range = dateRangeFor(rangeKey, TODAY);
    const cpor = costPerOccupiedRoomForRange(bills, scope, range.start, range.end);
    // Month to date counts every FlexPay bill paying in October, including later this month.
    const flexInMonth = scoped.filter(
      (b) => b.payment.flexpay && b.status !== "void" && b.status !== "draft" && (rangeKey === "mtd" ? b.payment.payDate.startsWith(TODAY.slice(0, 7)) : b.payment.payDate >= range.start && b.payment.payDate <= range.end)
    );
    return {
      due7Total: sum(due7.map((b) => billAmountInScope(b, scope))),
      due7Count: due7.length,
      due7Props: new Set(due7.flatMap((b) => billPropertyCodes(b))).size,
      mineTotal: sum(mine.map((b) => billAmountInScope(b, scope))),
      mineCount: mine.length,
      oldest,
      cpor,
      flexFees: sum(flexInMonth.map((b) => b.payment.flexpay!.fee)),
      flexCount: flexInMonth.length,
    };
  }, [scoped, bills, scope, rangeKey, me.id]);

  // Aging: unpaid bills in scope by how close or far past due they are, one dot for a round amount.
  const aging = useMemo(() => {
    const unpaid = scoped.filter((b) => UNPAID_STATUSES.includes(b.status));
    const buckets = AGING_BUCKETS.map((g) => {
      const list = unpaid.filter((b) => g.test(diffDays(TODAY, b.dueDate)));
      return { ...g, count: list.length, total: sum(list.map((b) => billAmountInScope(b, scope))) };
    });
    const total = sum(buckets.map((b) => b.total));
    const unit = niceDotUnit(total, 90);
    return { buckets, total, unit, count: unpaid.length };
  }, [scoped, scope]);

  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t, scoped.filter((b) => inTab(b, t, me.id)).length])) as Record<TabId, number>, [scoped, me.id]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return scoped.filter((b) => {
      if (!inTab(b, tab, me.id)) return false;
      if (dept && b.department !== dept) return false;
      if (method && b.payment.method !== method) return false;
      if (due && dueBucket(b.dueDate) !== due) return false;
      if (needle) {
        const v = vendorOf(b, vendors)?.name.toLowerCase() ?? "";
        const amount = b.total.toFixed(2);
        const hay = `${v} ${b.invoiceNumber.toLowerCase()} ${(b.poNumber ?? "").toLowerCase()} ${amount} ${money(b.total)}`;
        if (!hay.includes(needle.replace(/[$,]/g, "")) && !hay.includes(needle)) return false;
      }
      return true;
    });
  }, [scoped, tab, dept, method, due, q, vendors, me.id]);

  const columns = useMemo(
    () =>
      billColumns(vendors)
        .filter((c) => !locked || c.key !== "property")
        .map((c) =>
          c.key === "vendor"
            ? {
                ...c,
                render: (b: Bill) => (
                  <span className="block">
                    <VendorCell vendor={vendorOf(b, vendors)} sub={b.invoiceNumber} />
                    {b.status === "needs-approval" && <BillSummaryLine bill={b} bills={bills} vendorName={vendorOf(b, vendors)?.name ?? "this vendor"} />}
                  </span>
                ),
              }
            : c
        ),
    [vendors, locked, bills]
  );

  const selectedBills = filtered.filter((b) => selected.has(b.id));
  const blocked = selectedBills.map((b) => ({ b, reason: cannotApproveReason(me, b, (id) => actorName(id)) })).filter((x) => x.reason);
  const postingBlocked = selectedBills.map((b) => ({ b, problems: validateBillForPosting(b, sage) })).filter((x) => x.problems.length > 0);
  const customInvalid = selectedBills.filter((b) => b.allocation?.rule === "custom" && Math.round(b.allocation.splits.reduce((s, x) => s + x.percent * 100, 0)) !== 10_000);

  const activeFilters: { key: string; label: string; clear: () => void }[] = [];
  if (scope && !locked) activeFilters.push({ key: "property", label: `Property: ${propertyName(scope)}`, clear: () => setScope(null) });
  if (dept) activeFilters.push({ key: "dept", label: `Department: ${DEPARTMENT_LABEL[dept as keyof typeof DEPARTMENT_LABEL]}`, clear: () => set({ dept: null, page: null }) });
  if (method) activeFilters.push({ key: "method", label: `Pay with: ${METHOD_LABEL[method as PaymentMethod]}`, clear: () => set({ method: null, page: null }) });
  if (due) activeFilters.push({ key: "due", label: `Due: ${DUE_LABEL[due as DueBucket]}`, clear: () => set({ due: null, page: null }) });
  if (q) activeFilters.push({ key: "q", label: `Search: ${q}`, clear: () => set({ q: null, page: null }) });

  function clearAll() {
    if (!locked) setScope(null);
    set({ dept: null, method: null, due: null, q: null, page: null });
  }

  const cporDelta = kpis.cpor.budget > 0 ? ((kpis.cpor.value - kpis.cpor.budget) / kpis.cpor.budget) * 100 : 0;
  const filtersActive = activeFilters.length > 0;

  return (
    <ViewBody embedded={locked}>
      {!locked && (
      <PageHeader
        title="Invoices for Approval"
        subtitle="Every invoice coded, matched and checked against Sage Intacct before it is approved."
        right={
          <>
            <PropertyScopePill />
            <DateRangePill value={rangeKey} onChange={(v) => set({ range: v === "mtd" ? null : v })} />
            <Button size="sm" onClick={() => setModal("upload")}>
          <Upload size="0.875rem" />
          Upload invoice
        </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                const d = createBlankDraft();
                router.push(`/billpay/bills/${d.id}`);
              }}
            >
              <Plus size="0.875rem" />
              New invoice
            </Button>
          </>
        }
      />
      )}

      {locked ? null : loading ? (
        <SkeletonTiles />
      ) : (
        <StatRow>
          <StatTile label="Due next 7 days" value={formatCurrency(kpis.due7Total, { compact: true })} caption={`${plural(kpis.due7Count, "invoice")} · ${plural(kpis.due7Props, "property", "properties")}`} definition="Unpaid invoices due Oct 19–26." />
          <StatTile label="Awaiting your approval" value={formatCurrency(kpis.mineTotal, { compact: true })} caption={`${plural(kpis.mineCount, "invoice")} · oldest ${plural(kpis.oldest, "day")}`} />
          <StatTile
            label={`Cost per occupied room, ${kpis.cpor.start === "2026-09-01" && kpis.cpor.end === "2026-09-30" ? "Sep" : RANGE_SHORT[rangeKey]}`}
            value={formatCurrency(kpis.cpor.value, { cents: true })}
            caption="From Sage Intacct"
            definition="Non-capex invoice totals divided by occupied room nights from Sage Intacct statistical accounts, for the closed months in the period. Occupancy exists only for closed months, so month to date uses September."
            delta={
              <DeltaLine value={cporDelta} tone={deltaToneForSign(cporDelta, true)} title="Lower than budget is better">
                {formatSignedPercent(cporDelta)} vs budget {formatCurrency(kpis.cpor.budget, { cents: true })}
              </DeltaLine>
            }
          />
          <StatTile label={`FlexPay fees, ${RANGE_SHORT[rangeKey]}`} value={formatCurrency(kpis.flexFees, { cents: true })} caption={`${plural(kpis.flexCount, "invoice")} on FlexPay`} definition="Fees on FlexPay invoices with a pay date in the period." />
        </StatRow>
      )}

      <PageTabs
        tabs={TABS.map((t) => ({ id: t, label: TAB_LABEL[t], count: counts[t] }))}
        active={tab}
        onChange={(t) => {
          setSelected(new Set());
          set({ [tabKey]: t === (locked ? "open" : "mine") ? null : t, page: null });
        }}
      />

      <div className="flex flex-wrap items-center gap-3">
        <Input aria-label="Search invoices" placeholder="Search vendor, invoice, PO or amount" className="w-64" value={q} onChange={(e) => set({ q: e.target.value, page: null })} />
        {!locked && (
          <Select aria-label="Property" value={scope ?? ""} onChange={(e) => setScope(e.target.value || null)}>
            <option value="">All properties</option>
            {PROPERTIES.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </Select>
        )}
        <Select aria-label="Department" value={dept} onChange={(e) => set({ dept: e.target.value, page: null })}>
          <option value="">All departments</option>
          {DEPARTMENTS.map((d) => (
            <option key={d} value={d}>
              {DEPARTMENT_LABEL[d]}
            </option>
          ))}
        </Select>
        <Select aria-label="Pay with" value={method} onChange={(e) => set({ method: e.target.value, page: null })}>
          <option value="">Any pay method</option>
          {(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => (
            <option key={m} value={m}>
              {METHOD_LABEL[m]}
            </option>
          ))}
        </Select>
        <Select aria-label="Due" value={due} onChange={(e) => set({ due: e.target.value, page: null })}>
          <option value="">Any due date</option>
          {(Object.keys(DUE_LABEL) as DueBucket[]).map((d) => (
            <option key={d} value={d}>
              {DUE_LABEL[d]}
            </option>
          ))}
        </Select>
        {activeFilters.map((f) => (
          <FilterChip key={f.key} label={f.label} onRemove={f.clear} />
        ))}
        {filtersActive && (
          <button type="button" onClick={clearAll} className="text-[max(11px,0.75rem)] text-text-secondary hover:text-text-primary">
            Clear all
          </button>
        )}
      </div>

      {selectedBills.length > 0 && (
        <div className="sticky top-20 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-elevated px-4 py-3 shadow-card" role="region" aria-label="Bulk actions">
          <span className="text-[0.8125rem] text-text-primary">
            {selectedBills.length} selected · <span className="tabular-nums">{money(sum(selectedBills.map((b) => b.total)))}</span>
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {blocked.length > 0 || customInvalid.length > 0 || postingBlocked.length > 0 ? (
              <Tooltip
                title="Can't approve"
                label={[...blocked.map((x) => `${vendorOf(x.b, vendors)?.name} ${x.b.invoiceNumber}: ${x.reason}`), ...customInvalid.map((b) => `${vendorOf(b, vendors)?.name} ${b.invoiceNumber}: custom split does not total 100%`), ...postingBlocked.flatMap((x) => x.problems.map((p) => `${vendorOf(x.b, vendors)?.name} ${x.b.invoiceNumber}: ${p.message}`))].join("\n")}
              >
                <Button variant="primary" size="sm" disabled aria-disabled="true">
                  Approve
                </Button>
              </Tooltip>
            ) : (
              <Button variant="primary" size="sm" onClick={() => setModal("approve")}>
                Approve
              </Button>
            )}
            <Button size="sm" onClick={() => setModal("send-back")}>
              Send back
            </Button>
            <Button size="sm" onClick={() => setModal("method")}>
              Change pay method
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
          </div>
        </div>
      )}

      {!loading && counts[tab] === 0 && !filtersActive ? (
        <EmptyState icon={CheckCircle2} title={EMPTY[tab]} description={tab === "mine" ? "Invoices waiting on you will appear here." : "Invoices will appear here when they match this view."} />
      ) : (
        <>
        {locked && <ScopedNote code={lockedPropertyCode!} />}
        <Card className="p-0">
          <SectionHeader title={TAB_LABEL[tab]} description={`${plural(filtered.length, "invoice")} · ${money(sum(filtered.map((b) => billAmountInScope(b, scope))))}`} />
          <div className="mt-4">
            <DataTable
              ariaLabel={TAB_LABEL[tab]}
              columns={columns}
              data={filtered}
              rowKey={(b) => b.id}
              loading={loading}
              pageSize={25}
              sort={sort}
              onSortChange={(s) => set({ sort: s.key === "due" ? null : s.key, dir: s.dir === "asc" ? null : s.dir, page: null })}
              page={page}
              onPageChange={(p) => set({ page: p === 1 ? null : p })}
              selectable
              selectedKeys={selected}
              onSelectionChange={setSelected}
              onRowClick={(b) => router.push(withScope(`/billpay/bills/${b.id}`, scope))}
              rowClassName={(b) => (b.status === "failed" ? "bg-negative/5" : undefined)}
              emptyContent={
                <EmptyState
                  bare
                  icon={SearchX}
                  title="No invoices match these filters"
                  action={
                    <Button size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  }
                />
              }
            />
          </div>
        </Card>
        </>
      )}

      {!locked && !loading && (
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Aging</CardTitle>
              <p className="mt-1 text-[0.8125rem] text-text-tertiary">
                {plural(aging.count, "unpaid invoice")} · {formatCurrency(aging.total, { compact: true }).replace(/K$/, "k")} by due date
              </p>
            </div>
            <Legend items={[{ label: "Not due", color: urgencyColor("notDue") }, { label: "Due this week", color: urgencyColor("dueThisWeek") }, { label: "1–30 days past", color: urgencyColor("overdue") }, { label: "31+ days past", color: urgencyColor("longOverdue") }]} />
          </div>
          <DotGrid
            className="mt-6"
            rows={5}
            ariaLabel={`Unpaid invoices by due date: ${aging.buckets.map((b) => `${b.label} ${money(b.total)}`).join(", ")}`}
            unitNote={`Each dot is about ${formatCurrency(aging.unit, { compact: true }).replace(/K$/, "k")}`}
            groups={aging.buckets.map((b) => ({
              key: b.key,
              label: `${b.label} · ${plural(b.count, "invoice")}`,
              amount: money(b.total),
              dots: Math.round(b.total / aging.unit),
              color: urgencyColor(b.urgency),
            }))}
          />
        </Card>
      )}
      <ApproveModal open={modal === "approve"} onClose={() => setModal(null)} bills={selectedBills.filter((b) => canApprove(me, b))} onDone={() => setSelected(new Set())} />
      <SendBackModal open={modal === "send-back"} onClose={() => setModal(null)} bills={selectedBills} onDone={() => setSelected(new Set())} />
      <ChangeMethodModal open={modal === "method"} onClose={() => setModal(null)} bills={selectedBills} onDone={() => setSelected(new Set())} />
      <UploadBillModal open={modal === "upload"} onClose={() => setModal(null)} />
    </ViewBody>
  );
}
