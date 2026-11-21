"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Landmark } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { DataTable, type Column } from "@/components/primitives/table";
import { Pill, StatusDot, type PillTone } from "@/components/primitives/pill";
import { EmptyState } from "@/components/primitives/empty-state";
import { PageHeader, SectionHeader } from "@/components/shared/page-header";
import { ScopedNote, ViewBody } from "@/components/shared/embedded";
import { PageTabs } from "@/components/shared/page-tabs";
import { StatRow, StatTile } from "@/components/shared/stat-tile";
import { PropertyScopePill, usePropertyScope } from "@/components/shared/property-scope-pill";
import { useQueryState } from "@/hooks/use-query-state";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { formatCurrency, formatDate, formatPercent, money } from "@/lib/format";
import { FLEXPAY_LIMIT } from "@/lib/config/credit";
import { LOAN_STATUS_LABEL, flexPayLabel, isStatementLoan, statementLoanOwner } from "@/lib/data/flexpay";
import { billInScope, sum } from "@/lib/data/bills";
import { useBills, useVendors } from "@/lib/stores/billpay-store";
import { useFlexPaySummary } from "@/lib/stores/derived";
import type { FlexPayLoan, FlexPayLoanStatus, PropertyCode } from "@/lib/types";

const TABS: FlexPayLoanStatus[] = ["scheduled", "active", "repaid", "overdue"];
export const LOAN_TONE: Record<FlexPayLoanStatus, PillTone> = { scheduled: "neutral", active: "neutral", repaid: "positive", overdue: "negative" };

export function FlexPayStatusPill({ status }: { status: FlexPayLoanStatus }) {
  return (
    <Pill tone={LOAN_TONE[status]}>
      {status === "active" && <StatusDot tone="positive" />}
      {LOAN_STATUS_LABEL[status]}
    </Pill>
  );
}

export function FlexPayView({ lockedPropertyCode }: { lockedPropertyCode?: PropertyCode } = {}) {
  const router = useRouter();
  const loading = useSimulatedLoading();
  const { loans, outstanding, available } = useFlexPaySummary();
  const bills = useBills();
  const vendors = useVendors();
  const { scope: urlScope } = usePropertyScope();
  const locked = !!lockedPropertyCode;
  const scope = lockedPropertyCode ?? urlScope;
  const [tab, setTab] = useQueryState<FlexPayLoanStatus>(locked ? "view" : "tab", "active", TABS);
  const scoped = useMemo(() => loans.filter((l) => { if (isStatementLoan(l)) return !scope || statementLoanOwner(l) === scope; const b = bills.find((x) => x.id === l.billId); return !scope || (b ? billInScope(b, scope) : false); }), [loans, bills, scope]);
  const rows = scoped.filter((l) => l.status === tab);
  const vendorName = (id: string) => vendors.find((v) => v.id === id)?.name ?? "—";
  const columns: Column<FlexPayLoan>[] = [
    { key: "name", header: "FlexPay", render: (l) => <span className="block min-w-[13.75rem]">{flexPayLabel(l, vendorName(l.vendorId))}</span>, sortValue: (l) => vendorName(l.vendorId) },
    { key: "bill", header: "Invoice", render: (l) => <Link href={isStatementLoan(l) ? "/card/statements" : `/billpay/bills/${l.billId}`} onClick={(e) => e.stopPropagation()} className="whitespace-nowrap underline underline-offset-2">{isStatementLoan(l) ? "Card statement" : l.billId}</Link> },
    { key: "prop", header: "Property", render: (l) => <span className="whitespace-nowrap">{l.propertyLabel.replace("Hotelify ", "")}</span> },
    { key: "amount", header: "Amount", align: "right", render: (l) => money(l.amount), sortValue: (l) => l.amount },
    { key: "term", header: "Term", render: (l) => <span className="whitespace-nowrap">{l.term} days</span> },
    { key: "rate", header: "Rate", align: "right", render: (l) => formatPercent(l.rate * 100, 2) },
    { key: "fee", header: "Fee", align: "right", render: (l) => money(l.fee), sortValue: (l) => l.fee },
    { key: "paid", header: "Vendor paid", render: (l) => formatDate(l.vendorPaidDate), sortValue: (l) => l.vendorPaidDate },
    { key: "repay", header: "Repay date", render: (l) => <span className={l.status === "overdue" ? "text-negative" : undefined}>{formatDate(l.repayDate)}</span>, sortValue: (l) => l.repayDate },
    { key: "total", header: "Repayment", align: "right", render: (l) => money(l.totalRepay), sortValue: (l) => l.totalRepay },
    { key: "status", header: "Status", render: (l) => <FlexPayStatusPill status={l.status} /> },
  ];
  return (
    <ViewBody embedded={locked}>
      {!locked && <PageHeader title="FlexPay" subtitle="ΛTMOS pays the vendor in full by ACH. You repay the invoice plus the fee on the repayment date." right={<PropertyScopePill />} />}
      {!locked && (
      <StatRow>
        <StatTile label="FlexPay balance" value={formatCurrency(outstanding, { compact: true })} caption="Scheduled, active and overdue" />
        <StatTile label="FlexPay available" value={formatCurrency(available, { compact: true })} caption={`of ${formatCurrency(FLEXPAY_LIMIT)}`} />
        <StatTile label="Fees, open FlexPay" value={formatCurrency(sum(loans.filter((l) => l.status !== "repaid").map((l) => l.fee)), { cents: true })} />
        <StatTile label="Overdue" value={formatCurrency(sum(loans.filter((l) => l.status === "overdue").map((l) => l.totalRepay)), { cents: true })} caption={`${loans.filter((l) => l.status === "overdue").length} ${loans.filter((l) => l.status === "overdue").length === 1 ? "invoice" : "invoices"}`} />
      </StatRow>
      )}
      <PageTabs tabs={TABS.map((t) => ({ id: t, label: LOAN_STATUS_LABEL[t], count: scoped.filter((l) => l.status === t).length, countTone: t === "overdue" ? "negative" : "neutral" }))} active={tab} onChange={setTab} />
      {!loading && rows.length === 0 ? (
        <EmptyState icon={Landmark} title={`No ${LOAN_STATUS_LABEL[tab].toLowerCase()} FlexPay invoices.`} />
      ) : (
        <>
        {locked && <ScopedNote code={lockedPropertyCode!} />}
        <Card className="p-0">
          <SectionHeader title={LOAN_STATUS_LABEL[tab]} description={`${rows.length} ${rows.length === 1 ? "invoice" : "invoices"} · ${money(sum(rows.map((l) => l.totalRepay)))} to repay`} />
          <div className="mt-4">
            <DataTable ariaLabel="FlexPay" columns={columns.filter((c) => !locked || c.key !== "prop")} data={rows} rowKey={(l) => l.id} loading={loading} initialSortKey="repay" initialSortDir="asc" onRowClick={(l) => router.push(`/credit/flexpay/${l.id}`)} rowClassName={(l) => (l.status === "overdue" ? "bg-negative/5" : undefined)} />
          </div>
        </Card>
        </>
      )}
    </ViewBody>
  );
}
