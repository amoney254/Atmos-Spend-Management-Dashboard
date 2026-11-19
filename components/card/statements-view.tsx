"use client";

import { Download } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { DataTable, type Column } from "@/components/primitives/table";
import { Pill } from "@/components/primitives/pill";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { formatDateLong, formatMonth, money } from "@/lib/format";
import { OPEN_STATEMENT_ID } from "@/lib/data/card";
import { useStatements } from "@/lib/stores/card-store";
import { useCardBalance } from "@/lib/stores/derived";
import { toast } from "@/lib/stores/toast-store";
import type { CardStatement } from "@/lib/types";

export function StatementsView() {
  const loading = useSimulatedLoading();
  const statements = useStatements();
  const balance = useCardBalance();
  const rows = statements.map((s) => (s.id === OPEN_STATEMENT_ID ? { ...s, balance: balance.balance, cashBack: balance.openTxns.reduce((a, t) => a + t.cashBack, 0) } : s));
  const columns: Column<CardStatement>[] = [
    { key: "period", header: "Period", render: (s) => <span className="block">{formatMonth(s.periodStart)}{s.id === OPEN_STATEMENT_ID && <span className="block text-[12px] text-text-tertiary">Open · closes {formatDateLong(s.periodEnd)}</span>}</span>, sortValue: (s) => s.periodStart },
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
          <Download size={13} />
          Download PDF
        </Button>
      ),
    },
  ];
  return (
    <PageBody>
      <PageHeader title="Statements" subtitle="Monthly statements, paid in full about 45 days after each period starts." />
      <Card className="p-0">
        <SectionHeader title="Statements" description="May – Oct 2026" />
        <div className="mt-4">
          <DataTable ariaLabel="Card statements" columns={columns} data={rows} rowKey={(s) => s.id} loading={loading} initialSortKey="period" />
        </div>
      </Card>
    </PageBody>
  );
}
