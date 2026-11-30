"use client";

import { UsageBar } from "@/components/primitives/usage-bar";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { Button } from "@/components/primitives/button";
import { DataTable, type Column } from "@/components/primitives/table";
import { Pill, StatusDot, type PillTone } from "@/components/primitives/pill";
import { EmptyState } from "@/components/primitives/empty-state";
import { SkeletonTiles } from "@/components/primitives/skeleton";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { PageTabs } from "@/components/shared/page-tabs";
import { StatRow, StatTile } from "@/components/shared/stat-tile";
import { PropertyScopePill, usePropertyScope } from "@/components/shared/property-scope-pill";
import { useQueryState } from "@/hooks/use-query-state";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { formatCurrency, formatDate, money } from "@/lib/format";
import { FLEXPAY_LIMIT } from "@/lib/config/credit";
import { cashOutByOwner, cashOutFlows, type CashWeek, type Owner } from "@/lib/data/cash";
import { ByPropertyCash, type PropertyCashRow } from "./by-property-cash";
import { CapsuleColumns, LAVENDER, Legend, ORANGE } from "@/components/charts/grammar";
import { Card, CardTitle } from "@/components/primitives/card";
import { LEDGER_STATUS_LABEL, RETURN_CODES } from "@/lib/data/ledger";
import { METHOD_LABEL, billInScope, sum } from "@/lib/data/bills";
import { PROPERTIES } from "@/lib/data/properties";
import { useBills, useVendors } from "@/lib/stores/billpay-store";
import { useCardBalance, useFlexPaySummary, useLedger } from "@/lib/stores/derived";
import { useVirtualAccounts } from "@/lib/stores/payments-store";
import { accountLabel } from "@/lib/data/banking";
import { virtualAccountId } from "@/lib/logic/routing";
import type { Bill, LedgerEntry, LedgerStatus, PropertyCode } from "@/lib/types";
import { RetryModal } from "./detail/bill-detail-view";

const TABS: LedgerStatus[] = ["scheduled", "processing", "sent", "settled", "failed", "returned"];
const STATUS_TONE: Record<LedgerStatus, PillTone> = { scheduled: "neutral", processing: "warning", sent: "neutral", settled: "positive", failed: "negative", returned: "negative" };

export function LedgerStatusPill({ status }: { status: LedgerStatus }) {
  return (
    <Pill tone={STATUS_TONE[status]}>
      {(status === "processing" || status === "scheduled") && <StatusDot tone={status === "processing" ? "warning" : "neutral"} />}
      {LEDGER_STATUS_LABEL[status]}
    </Pill>
  );
}

export function PaymentsOutView() {
  const router = useRouter();
  const loading = useSimulatedLoading();
  const bills = useBills();
  const ledger = useLedger();
  const card = useCardBalance();
  const accounts = useVirtualAccounts();
  const { loans, available } = useFlexPaySummary();
  const { scope, setScope } = usePropertyScope();
  const [tab, setTab] = useQueryState<LedgerStatus>("tab", "scheduled", TABS);
  const [retry, setRetry] = useState<Bill | null>(null);

  const billById = useMemo(() => new Map(bills.map((b) => [b.id, b])), [bills]);
  // Everything on this page is by the Operating account that pays it (lib/data/cash.ts).
  const vendors = useVendors();
  const flows = useMemo(() => cashOutFlows(bills, loans, { amount: card.balance, dueDate: card.paysOn, shareByProperty: card.shareByProperty }, vendors), [bills, loans, card, vendors]);
  const owners = useMemo<Owner[]>(() => (scope ? [scope as PropertyCode] : [...PROPERTIES.map((p) => p.code), "GROUP"]), [scope]);
  const six = useMemo(() => cashOutByOwner(flows, owners, 6), [flows, owners]);
  const weeks: CashWeek[] = six[0].weeks.map((w, i) => {
    const part = (k: "ach" | "flexpayRepayments" | "cardStatement") => Math.round(six.reduce((s, o) => s + o.weeks[i][k] * 100, 0)) / 100;
    const ach = part("ach");
    const flexpayRepayments = part("flexpayRepayments");
    const cardStatement = part("cardStatement");
    return { weekStart: w.weekStart, weekEnd: w.weekEnd, ach, flexpayRepayments, cardStatement, cashOut: Math.round((ach + flexpayRepayments + cardStatement) * 100) / 100 };
  });
  const four = weeks.slice(0, 4);
  const byOwner = useMemo(() => cashOutByOwner(flows, owners, 4), [flows, owners]);

  const rows = useMemo(
    () =>
      ledger.filter((e) => {
        if (!["ach-bill-payment", "flexpay-disbursement", "flexpay-repayment"].includes(e.type)) return false;
        if (!scope) return true;
        const b = e.billId ? billById.get(e.billId) : undefined;
        return b ? billInScope(b, scope) : false;
      }),
    [ledger, scope, billById]
  );
  const counts = Object.fromEntries(TABS.map((t) => [t, rows.filter((r) => r.status === t).length])) as Record<LedgerStatus, number>;
  const tabRows = rows.filter((r) => r.status === tab).sort((a, b) => (tab === "scheduled" ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)));

  const summary = `Weekly cash out for the 6 weeks from ${formatDate(weeks[0].weekStart)}: ` + weeks.map((w) => `${formatDate(w.weekStart)} ${formatCurrency(w.cashOut)}`).join(", ");

  const columns: Column<LedgerEntry>[] = [
    { key: "date", header: "Pays on", render: (e) => <span className="whitespace-nowrap">{formatDate(e.date)}</span>, sortValue: (e) => e.date },
    {
      key: "vendor",
      header: "Vendor",
      render: (e) => (
        <span className="block min-w-[10.625rem]">
          <span className="block text-text-primary">{e.type === "flexpay-repayment" ? `ΛTMOS · repays ${e.reference.split(" · ")[1]}` : e.counterparty}</span>
          <span className="block text-[max(11px,0.75rem)] text-text-tertiary">{e.billId}</span>
        </span>
      ),
      sortValue: (e) => e.counterparty,
    },
    { key: "property", header: "Property", render: (e) => <span className="block min-w-[7.5rem] text-[0.8125rem]">{e.propertyLabel.replace("Hotelify ", "")}</span> },
    { key: "from", header: "From", render: (e) => <span className="whitespace-nowrap text-[0.8125rem]">{accountLabel(e.accountId, accounts, true)}</span> },
    { key: "method", header: "Method", render: (e) => <span className="whitespace-nowrap">{e.type === "flexpay-repayment" ? "FlexPay repayment" : e.method ? METHOD_LABEL[e.method] : "ACH"}</span> },
    { key: "amount", header: "Amount", align: "right", render: (e) => money(e.amount), sortValue: (e) => e.amount },
    { key: "fee", header: "FlexPay fee", align: "right", render: (e) => (e.fee ? money(e.fee) : "—") },
    { key: "arrives", header: "Vendor receives", render: (e) => (e.vendorArrivalDate ? formatDate(e.vendorArrivalDate) : "—") },
    {
      key: "status",
      header: "Status",
      render: (e) => (
        <span className="block min-w-[7.5rem]">
          <LedgerStatusPill status={e.status} />
          {e.returnCode && (
            <span className="mt-0.5 block text-[max(11px,0.75rem)] text-negative">
              {e.returnCode} · {RETURN_CODES[e.returnCode]}
            </span>
          )}
        </span>
      ),
    },
    { key: "trace", header: "Trace number", render: (e) => <span className="tabular-nums text-[max(11px,0.75rem)] text-text-secondary">{e.traceNumber ?? "—"}</span> },
    {
      key: "action",
      header: "",
      render: (e) =>
        e.status === "failed" && e.billId ? (
          <Button
            size="sm"
            onClick={(ev) => {
              ev.stopPropagation();
              setRetry(billById.get(e.billId!) ?? null);
            }}
          >
            Retry payment
          </Button>
        ) : e.status === "returned" && e.loanId ? (
          <Link onClick={(ev) => ev.stopPropagation()} href={`/payments/new?flexpay=${e.loanId}`} className="whitespace-nowrap text-[max(11px,0.75rem)] text-text-primary underline underline-offset-2">
            Retry payment
          </Link>
        ) : null,
    },
  ];

  const inScope = accounts.filter((a) => !scope || a.propertyCode === scope);
  const cashBy = (purpose: "operating" | "payroll" | "reserve") => sum(inScope.filter((a) => a.purpose === purpose).map((a) => a.balance));
  const byPropertyRows: PropertyCashRow[] = byOwner.map((o) => {
    const balance = (purpose: "operating" | "payroll" | "reserve") => accounts.find((a) => a.id === virtualAccountId(purpose, o.owner))?.balance ?? 0;
    return { ...o, operating: balance("operating"), payroll: balance("payroll"), reserve: balance("reserve") };
  });

  const cashOut4 = sum(four.map((w) => w.cashOut));

  return (
    <PageBody>
      <PageHeader title="Payments Out" subtitle="What leaves your accounts, and when." right={<PropertyScopePill />} />
      {loading ? (
        <SkeletonTiles />
      ) : (
        <StatRow>
          <StatTile label="Cash on hand" value={formatCurrency(cashBy("operating"), { compact: true })} caption={`Operating accounts · Payroll ${formatCurrency(cashBy("payroll"), { compact: true })} · Reserve ${formatCurrency(cashBy("reserve"), { compact: true })} held apart`} />
          <StatTile primary label="Cash out next 4 weeks" value={formatCurrency(cashOut4, { compact: true })} caption={`ACH ${formatCurrency(sum(four.map((w) => w.ach)), { compact: true })} · FlexPay ${formatCurrency(sum(four.map((w) => w.flexpayRepayments)), { compact: true })} · card ${formatCurrency(sum(four.map((w) => w.cardStatement)), { compact: true })}`} />
          <StatTile label="FlexPay available" value={formatCurrency(available, { compact: true })} caption={`of ${formatCurrency(FLEXPAY_LIMIT)}`}>
            <UsageBar used={FLEXPAY_LIMIT - available} limit={FLEXPAY_LIMIT} size="sm" ariaLabel="FlexPay outstanding against the FlexPay limit" />
          </StatTile>
        </StatRow>
      )}

      <div id="payments-ledger" className="scroll-mt-24" />
      <PageTabs tabs={TABS.filter((t) => (t !== "failed" && t !== "returned") || counts[t] > 0 || tab === t).map((t) => ({ id: t, label: LEDGER_STATUS_LABEL[t], count: counts[t], countTone: t === "failed" ? "negative" : "neutral" }))} active={tab} onChange={setTab} />

      {counts[tab] === 0 && !loading ? (
        <EmptyState icon={Send} title={`No ${LEDGER_STATUS_LABEL[tab].toLowerCase()} payments.`} description="Payments appear here as they move through ACH." />
      ) : (
        <Card className="p-0">
          <SectionHeader title={`${LEDGER_STATUS_LABEL[tab]} payments`} description={`${tabRows.length} payments · ${money(sum(tabRows.map((r) => r.amount)))}`} />
          <div className="mt-4">
            <DataTable
              ariaLabel={`${LEDGER_STATUS_LABEL[tab]} payments`}
              columns={columns}
              data={tabRows}
              rowKey={(e) => e.id}
              pageSize={25}
              loading={loading}
              onRowClick={(e) => e.billId && router.push(e.type === "flexpay-repayment" && e.loanId ? `/credit/flexpay/${e.loanId}` : `/billpay/bills/${e.billId}`)}
              rowClassName={(e) => (e.status === "failed" || e.status === "returned" ? "bg-negative/5" : undefined)}
            />
          </div>
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Weekly cash out</CardTitle>
            <p className="mt-1 text-[0.8125rem] text-text-tertiary">ACH invoices, FlexPay repayments and the card statement, by the week they leave your accounts</p>
          </div>
          <Legend items={[{ label: "This week", color: ORANGE }, { label: "Scheduled", color: LAVENDER }]} />
        </div>
        <CapsuleColumns
          className="mt-6"
          height={170}
          ariaLabel={summary}
          data={weeks.map((w, i) => ({
            key: w.weekStart,
            label: formatDate(w.weekStart),
            value: w.cashOut,
            state: i === 0 ? ("current" as const) : ("future" as const),
            valueLabel: formatCurrency(w.cashOut, { compact: true }).replace(/K$/, "k"),
            tooltip: { title: `${formatDate(w.weekStart)} – ${formatDate(w.weekEnd)}`, tag: i === 0 ? "This week" : "Scheduled", amount: money(w.cashOut), fact: `ACH ${formatCurrency(w.ach, { compact: true })} · FlexPay ${formatCurrency(w.flexpayRepayments, { compact: true })} · Card ${formatCurrency(w.cardStatement, { compact: true })}` },
          }))}
        />
        <p className="mt-4 text-[max(11px,0.75rem)] text-text-tertiary">FlexPay invoices count when you repay them, not when the vendor is paid.</p>
      </Card>

      <ByPropertyCash rows={byPropertyRows} onOpen={(code: PropertyCode) => {
        setScope(code);
        const el = document.getElementById("payments-ledger");
        if (el && typeof el.scrollIntoView === "function") el.scrollIntoView({ behavior: "smooth", block: "start" });
      }} />

      {retry && <RetryModal bill={retry} open onClose={() => setRetry(null)} />}
    </PageBody>
  );
}
