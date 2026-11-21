"use client";

import { Accordion } from "@/components/primitives/accordion";

import { Download } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { DataTable, type Column } from "@/components/primitives/table";
import { Pill } from "@/components/primitives/pill";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { formatDateLong, formatMonth, money } from "@/lib/format";
import { CASH_BACK_ARCHIVE_2026, OPEN_STATEMENT_ID, departmentSpend } from "@/lib/data/card";
import { CardFace, CardSpendLegend } from "./card-face";
import { StatRow, StatTile } from "@/components/shared/stat-tile";
import { SkeletonTiles } from "@/components/primitives/skeleton";
import { TODAY } from "@/lib/seed/now";
import { diffDays } from "@/lib/dates";
import { useAutopay } from "@/lib/stores/payments-store";
import { useStatements } from "@/lib/stores/card-store";
import { useCardBalance } from "@/lib/stores/derived";
import { toast } from "@/lib/stores/toast-store";
import type { CardStatement } from "@/lib/types";

export function StatementsView() {
  const loading = useSimulatedLoading();
  const statements = useStatements();
  const balance = useCardBalance();
  const rows = statements.map((s) => (s.id === OPEN_STATEMENT_ID ? { ...s, balance: balance.balance, cashBack: balance.openTxns.reduce((a, t) => a + t.cashBack, 0) } : s));
  const autopay = useAutopay();
  const open = rows.find((s) => s.id === OPEN_STATEMENT_ID)!;
  // The open statement and the two before it; older periods fold away.
  const byNewest = [...rows].sort((a, b) => b.periodStart.localeCompare(a.periodStart));
  const recent = byNewest.slice(0, 3);
  const earlier = byNewest.slice(3);
  const cashBackYtd = CASH_BACK_ARCHIVE_2026 + rows.filter((s) => s.periodStart.startsWith(TODAY.slice(0, 4))).reduce((a, s) => a + s.cashBack, 0);
  const shownCashBack = rows.reduce((a, s) => a + s.cashBack, 0);
  const daysToDue = diffDays(TODAY, open.dueDate);
  const columns: Column<CardStatement>[] = [
    { key: "period", header: "Period", render: (s) => <span className="block">{formatMonth(s.periodStart)}{s.id === OPEN_STATEMENT_ID && <span className="block text-[max(11px,0.75rem)] text-text-tertiary">Open · closes {formatDateLong(s.periodEnd)}</span>}</span>, sortValue: (s) => s.periodStart },
    { key: "balance", header: "Statement balance", align: "right", render: (s) => money(s.balance), sortValue: (s) => s.balance },
    { key: "cb", header: "Cash back earned", align: "right", render: (s) => money(s.cashBack) },
    { key: "due", header: "Due date", render: (s) => formatDateLong(s.dueDate), sortValue: (s) => s.dueDate },
    { key: "status", header: "Status", render: (s) => <Pill tone={s.status === "paid" ? "positive" : s.status === "due" ? "warning" : "negative"}>{s.status === "paid" ? "Paid" : s.status === "due" ? "Due" : "Overdue"}</Pill> },
    { key: "paid", header: "Paid", render: (s) => (s.paidDate ? formatDateLong(s.paidDate) : "—") },
    {
      key: "pdf",
      header: "",
      render: () => (
        <Button size="sm" variant="ghost" onClick={() => toast("Statement downloaded")}>
          <Download size="0.8125rem" />
          Download PDF
        </Button>
      ),
    },
  ];
  return (
    <PageBody>
      <PageHeader title="Statements" subtitle="Each statement covers a calendar month and closes on its last day. Payment is due 21 days later; autopay pays 3 days before." />
      {loading ? (
        <SkeletonTiles count={3} />
      ) : (
        <StatRow>
          <StatTile label={`Open statement, ${formatMonth(open.periodStart)}`} value={money(open.balance)} caption={`Closes ${formatDateLong(open.periodEnd)}`} />
          <StatTile label="Cash back earned, year to date" value={money(cashBackYtd)} caption={`${money(shownCashBack)} across the 6 statements below`} />
          <StatTile label="Next payment due" value={`${daysToDue} days`} caption={`${formatDateLong(open.dueDate)} · autopay ${autopay.cardStatements ? "on" : "off"}`} />
        </StatRow>
      )}
      {!loading && (
        <Card className="flex flex-wrap items-center gap-6">
          <CardFace cardId="atmos-company-card" spend={departmentSpend(balance.openTxns)} name="Hotelify Group" last4="0001" className="w-[17.5rem] max-w-full sm:w-[21.25rem]" />
          <div className="min-w-[13.75rem] flex-1">
            <p className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">Open statement by department</p>
            <p className="mt-1 text-[0.8125rem] text-text-tertiary">
              {formatMonth(open.periodStart)} · {money(open.balance)}
            </p>
            <CardSpendLegend spend={departmentSpend(balance.openTxns)} className="mt-3" />
          </div>
        </Card>
      )}
      <Card className="p-0">
        <SectionHeader title="Statements" description={`${formatMonth(recent.at(-1)!.periodStart)} – ${formatMonth(recent[0].periodStart)}`} />
        <div className="mt-4">
          <DataTable ariaLabel="Card statements" columns={columns} data={recent} rowKey={(s) => s.id} loading={loading} initialSortKey="period" />
        </div>
      </Card>
      {earlier.length > 0 && (
        <Accordion id="earlier-statements" title="Earlier statements" summary={`${earlier.length} statements · ${formatMonth(earlier.at(-1)!.periodStart)} – ${formatMonth(earlier[0].periodStart)} · all paid`}>
          <DataTable ariaLabel="Earlier card statements" columns={columns} data={earlier} rowKey={(s) => s.id} initialSortKey="period" />
        </Accordion>
      )}
    </PageBody>
  );
}
