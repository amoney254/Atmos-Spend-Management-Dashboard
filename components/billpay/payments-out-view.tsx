"use client";

import { UsageBar } from "@/components/primitives/usage-bar";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { Send } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { DataTable, type Column } from "@/components/primitives/table";
import { Pill, StatusDot, type PillTone } from "@/components/primitives/pill";
import { EmptyState } from "@/components/primitives/empty-state";
import { SkeletonTiles } from "@/components/primitives/skeleton";
import { TrendSparkline } from "@/components/primitives/trend-sparkline";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { PageTabs } from "@/components/shared/page-tabs";
import { StatRow, StatTile } from "@/components/shared/stat-tile";
import { PropertyScopePill, usePropertyScope } from "@/components/shared/property-scope-pill";
import { ChartLegend, ChartTooltipBox } from "@/components/charts/chart-bits";
import { useChartColors } from "@/components/charts/use-chart-colors";
import { useQueryState } from "@/hooks/use-query-state";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDate, formatMultiple, money } from "@/lib/format";
import { FLEXPAY_LIMIT } from "@/lib/config/credit";
import { COVERAGE_THRESHOLD, weeklyCashOut } from "@/lib/data/cash";
import { LEDGER_STATUS_LABEL, RETURN_CODES } from "@/lib/data/ledger";
import { METHOD_LABEL, billInScope, sum } from "@/lib/data/bills";
import { PROPERTIES } from "@/lib/data/properties";
import { useBills } from "@/lib/stores/billpay-store";
import { useCardBalance, useFlexPaySummary, useLedger, useScheduledFlows } from "@/lib/stores/derived";
import { addDays } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { useVirtualAccounts } from "@/lib/stores/payments-store";
import { accountLabel } from "@/lib/data/banking";
import { virtualAccountId } from "@/lib/logic/routing";
import type { Bill, LedgerEntry, LedgerStatus } from "@/lib/types";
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
  const colors = useChartColors();
  const bills = useBills();
  const ledger = useLedger();
  const card = useCardBalance();
  const accounts = useVirtualAccounts();
  const flows = useScheduledFlows();
  const { loans, available } = useFlexPaySummary();
  const { scope } = usePropertyScope();
  const [tab, setTab] = useQueryState<LedgerStatus>("tab", "scheduled", TABS);
  const [retry, setRetry] = useState<Bill | null>(null);

  const billById = useMemo(() => new Map(bills.map((b) => [b.id, b])), [bills]);
  const weeks = useMemo(() => weeklyCashOut(bills, loans, { amount: card.balance, dueDate: card.dueDate, shareByProperty: card.shareByProperty }, scope, 6), [bills, loans, card, scope]);
  const four = weeks.slice(0, 4);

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

  const chartData = weeks.map((w) => ({ ...w, label: formatDate(w.weekStart), coverageLabel: formatMultiple(w.coverage) }));
  const summary = `Weekly cash out vs revenue on the books for the 6 weeks from ${formatDate(weeks[0].weekStart)}. ` + weeks.map((w) => `Week of ${formatDate(w.weekStart)}: cash out ${formatCurrency(w.cashOut)}, revenue ${formatCurrency(w.revenueOnBooks)}, coverage ${formatMultiple(w.coverage)}`).join("; ");

  const columns: Column<LedgerEntry>[] = [
    { key: "date", header: "Pays on", render: (e) => <span className="whitespace-nowrap">{formatDate(e.date)}</span>, sortValue: (e) => e.date },
    {
      key: "vendor",
      header: "Vendor",
      render: (e) => (
        <span className="block min-w-[170px]">
          <span className="block text-text-primary">{e.type === "flexpay-repayment" ? `Atmos · repays ${e.reference.split(" · ")[1]}` : e.counterparty}</span>
          <span className="block text-[12px] text-text-tertiary">{e.billId}</span>
        </span>
      ),
      sortValue: (e) => e.counterparty,
    },
    { key: "property", header: "Property", render: (e) => <span className="block min-w-[120px] text-[13px]">{e.propertyLabel.replace("Hotelify ", "")}</span> },
    { key: "from", header: "From", render: (e) => <span className="whitespace-nowrap text-[13px]">{accountLabel(e.accountId, accounts, true)}</span> },
    { key: "method", header: "Method", render: (e) => <span className="whitespace-nowrap">{e.type === "flexpay-repayment" ? "FlexPay repayment" : e.method ? METHOD_LABEL[e.method] : "ACH"}</span> },
    { key: "amount", header: "Amount", align: "right", render: (e) => money(e.amount), sortValue: (e) => e.amount },
    { key: "fee", header: "FlexPay fee", align: "right", render: (e) => (e.fee ? money(e.fee) : "—") },
    { key: "arrives", header: "Vendor receives", render: (e) => (e.vendorArrivalDate ? formatDate(e.vendorArrivalDate) : "—") },
    {
      key: "status",
      header: "Status",
      render: (e) => (
        <span className="block min-w-[120px]">
          <LedgerStatusPill status={e.status} />
          {e.returnCode && (
            <span className="mt-0.5 block text-[12px] text-negative">
              {e.returnCode} · {RETURN_CODES[e.returnCode]}
            </span>
          )}
        </span>
      ),
    },
    { key: "trace", header: "Trace number", render: (e) => <span className="tabular-nums text-[12px] text-text-secondary">{e.traceNumber ?? "—"}</span> },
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
          <Link onClick={(ev) => ev.stopPropagation()} href={`/payments/new?flexpay=${e.loanId}`} className="whitespace-nowrap text-[12px] text-text-primary underline underline-offset-2">
            Retry payment
          </Link>
        ) : null,
    },
  ];

  // Cash out by the account that pays it: bills, FlexPay repayments and card autopay over the next 4 weeks.
  const end4 = addDays(TODAY, 27);
  const outFrom = (ids: string[]) => sum(flows.filter((f) => ids.includes(f.virtualAccountId) && f.direction === "out" && f.kind !== "transfer" && f.kind !== "payroll-run" && f.date >= TODAY && f.date <= end4).map((f) => f.amount));
  const byProperty = PROPERTIES.filter((p) => !scope || p.code === scope).map((p) => {
    const balance = (purpose: "operating" | "payroll" | "reserve") => accounts.find((a) => a.id === virtualAccountId(purpose, p.code))?.balance ?? 0;
    const opOut = outFrom([virtualAccountId("operating", p.code)]);
    const out = opOut + outFrom([virtualAccountId("reserve", p.code)]);
    const rev = sum(p.revenueOnBooksByWeek.slice(0, 4));
    return { p, operating: balance("operating"), payroll: balance("payroll"), reserve: balance("reserve"), out, rev, coverage: opOut > 0 ? rev / opOut : Infinity };
  });
  const inScope = accounts.filter((a) => !scope || a.propertyCode === scope);
  const cashBy = (purpose: "operating" | "payroll" | "reserve") => sum(inScope.filter((a) => a.purpose === purpose).map((a) => a.balance));

  const cashOut4 = sum(four.map((w) => w.cashOut));

  return (
    <PageBody>
      <PageHeader title="Payments Out" subtitle="What leaves your accounts, set against revenue on the books in the PMS." right={<PropertyScopePill />} />
      {loading ? (
        <SkeletonTiles />
      ) : (
        <StatRow>
          <StatTile label="Cash on hand" value={formatCurrency(sum(inScope.map((a) => a.balance)), { compact: true })} caption={`Operating ${formatCurrency(cashBy("operating"), { compact: true })} · Payroll ${formatCurrency(cashBy("payroll"), { compact: true })} · Reserve ${formatCurrency(cashBy("reserve"), { compact: true })}`} />
          <StatTile label="Cash out next 4 weeks" value={formatCurrency(cashOut4, { compact: true })} caption={`ACH ${formatCurrency(sum(four.map((w) => w.ach)), { compact: true })} · FlexPay ${formatCurrency(sum(four.map((w) => w.flexpayRepayments)), { compact: true })} · card ${formatCurrency(sum(four.map((w) => w.cardStatement)), { compact: true })}`} />
          <StatTile label="Revenue on the books next 4 weeks" value={formatCurrency(sum(four.map((w) => w.revenueOnBooks)), { compact: true })} caption="Rooms, groups and F&B from the PMS" />
          <StatTile label="FlexPay available" value={formatCurrency(available, { compact: true })} caption={`of ${formatCurrency(FLEXPAY_LIMIT)}`}>
            <UsageBar used={FLEXPAY_LIMIT - available} limit={FLEXPAY_LIMIT} size="sm" ariaLabel="FlexPay outstanding against the FlexPay limit" />
          </StatTile>
        </StatRow>
      )}

      <Card className="p-5">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-text-primary">Weekly cash out vs revenue on the books</h2>
        <div className="mt-3">
          <ChartLegend
            items={[
              { label: "Revenue on the books", color: colors.borderStrong },
              { label: "ACH bill payments", color: colors.primary },
              { label: "FlexPay repayments", color: colors.comparison },
              { label: "Card statement", color: colors.catOrange },
            ]}
          />
        </div>
        <div className="mt-4 h-[300px]" role="img" aria-label={summary}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 24, right: 8, left: 0, bottom: 0 }} barGap={4}>
              <CartesianGrid vertical={false} stroke={colors.gridline} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: colors.axisText, fontSize: 11 }} tickFormatter={(v) => `Wk of ${v}`} />
              <YAxis tickLine={false} axisLine={false} width={56} tick={{ fill: colors.axisText, fontSize: 11 }} tickFormatter={(v) => formatCurrency(v, { compact: true })} />
              <RTooltip
                cursor={{ fill: colors.surface2 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const w = payload[0].payload as (typeof chartData)[number];
                  return (
                    <ChartTooltipBox
                      title={`Week of ${formatDate(w.weekStart)} – ${formatDate(w.weekEnd)}`}
                      rows={[
                        { label: "Revenue on the books", value: formatCurrency(w.revenueOnBooks), color: colors.borderStrong },
                        { label: "ACH bill payments", value: formatCurrency(w.ach), color: colors.primary },
                        { label: "FlexPay repayments", value: formatCurrency(w.flexpayRepayments), color: colors.comparison },
                        { label: "Card statement", value: formatCurrency(w.cardStatement), color: colors.catOrange },
                        { label: "Cash out", value: formatCurrency(w.cashOut), strong: true },
                        { label: "Coverage", value: formatMultiple(w.coverage), strong: true },
                      ]}
                    />
                  );
                }}
              />
              <Bar dataKey="revenueOnBooks" fill={colors.borderStrong} radius={[3, 3, 0, 0]} maxBarSize={36}>
                <LabelList
                  dataKey="coverageLabel"
                  position="top"
                  content={(props) => {
                    const { x, y, width, index } = props as { x: number; y: number; width: number; index: number };
                    const w = chartData[index];
                    const low = w.coverage < COVERAGE_THRESHOLD;
                    return (
                      <text x={x + width / 2} y={y - 8} textAnchor="middle" fontSize={11} fontWeight={500} fill={low ? colors.negative : colors.textSecondary}>
                        {w.coverageLabel}
                      </text>
                    );
                  }}
                />
              </Bar>
              <Bar dataKey="ach" stackId="out" fill={colors.primary} maxBarSize={36} />
              <Bar dataKey="flexpayRepayments" stackId="out" fill={colors.comparison} maxBarSize={36} />
              <Bar dataKey="cardStatement" stackId="out" fill={colors.catOrange} radius={[3, 3, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-3 text-[12px] text-text-tertiary">Coverage is revenue on the books divided by cash out for the same week. FlexPay bills count when you repay them, not when the vendor is paid.</p>
      </Card>

      <PageTabs tabs={TABS.map((t) => ({ id: t, label: LEDGER_STATUS_LABEL[t], count: counts[t], countTone: t === "failed" ? "negative" : "neutral" }))} active={tab} onChange={setTab} />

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

      <Card className="p-0">
        <SectionHeader title="By property, next 4 weeks" description="Virtual account balances from the bank feed, cash out by the account that pays it, revenue on the books from the PMS. Coverage uses Operating cash out." />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-[12px] font-normal text-text-tertiary">
                <th scope="col" className="px-4 py-2.5 font-medium">Property</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Operating</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Payroll</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Reserve</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Cash out next 4 weeks</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Revenue on the books</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Coverage</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Revenue, 13 weeks</th>
              </tr>
            </thead>
            <tbody>
              {byProperty.map((r) => (
                <tr key={r.p.code} className="border-b border-border" style={{ height: 44 }}>
                  <td className="px-4 text-text-primary">{r.p.name}</td>
                  <td className="px-4 text-right tabular-nums">{money(r.operating)}</td>
                  <td className="px-4 text-right tabular-nums">{money(r.payroll)}</td>
                  <td className="px-4 text-right tabular-nums">{money(r.reserve)}</td>
                  <td className="px-4 text-right tabular-nums">{money(r.out)}</td>
                  <td className="px-4 text-right tabular-nums">{money(r.rev)}</td>
                  <td className={cn("px-4 text-right tabular-nums", r.coverage < COVERAGE_THRESHOLD ? "text-accent-ink" : "text-text-primary")}>{formatMultiple(r.coverage)}</td>
                  <td className="px-4">
                    <TrendSparkline data={r.p.revenueOnBooksByWeek} label={r.p.name} valueFormatter={(v) => formatCurrency(v, { compact: true })} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {retry && <RetryModal bill={retry} open onClose={() => setRetry(null)} />}
    </PageBody>
  );
}
