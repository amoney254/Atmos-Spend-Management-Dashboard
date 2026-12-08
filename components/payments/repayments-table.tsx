"use client";

import { useRouter } from "next/navigation";
import { DataTable, type Column } from "@/components/primitives/table";
import { Pill } from "@/components/primitives/pill";
import { cn } from "@/lib/utils";
import { formatDateLong, money } from "@/lib/format";
import type { Repayment } from "@/lib/data/repayments";
import { useVirtualAccounts } from "@/lib/stores/payments-store";
import { accountLabel } from "@/lib/data/banking";

export function RepaymentsTable({ rows, loading, ariaLabel = "Repayments" }: { rows: Repayment[]; loading?: boolean; ariaLabel?: string }) {
  const router = useRouter();
  const accounts = useVirtualAccounts();
  const columns: Column<Repayment>[] = [
    { key: "type", header: "Type", render: (r) => <span className="whitespace-nowrap">{r.kind === "card" ? "Card statement share" : "FlexPay repayment"}</span>, sortValue: (r) => r.kind },
    {
      key: "ref",
      header: "Reference",
      render: (r) => (
        <span className="block min-w-[12.5rem]">
          <span className="block text-text-primary">{r.reference}</span>
          <span className="block text-[max(11px,0.75rem)] text-text-tertiary">{r.sublabel}</span>
        </span>
      ),
    },
    { key: "due", header: "Due", render: (r) => <span className={cn("whitespace-nowrap", r.status === "overdue" && "text-negative")}>{formatDateLong(r.dueDate)}</span>, sortValue: (r) => r.dueDate },
    { key: "amount", header: "Amount", align: "right", render: (r) => money(r.amount), sortValue: (r) => r.amount },
    { key: "fee", header: "Fee included", align: "right", render: (r) => (r.fee ? money(r.fee) : "—") },
    { key: "from", header: "From account", render: (r) => <span className="whitespace-nowrap">{accountLabel(r.accountId, accounts, true)}</span> },
    { key: "autopay", header: "Autopay", render: (r) => (r.autopay ? "On" : "Off") },
    { key: "status", header: "Status", render: (r) => <Pill tone={r.status === "overdue" ? "negative" : "neutral"}>{r.status === "overdue" ? "Overdue" : "Scheduled"}</Pill> },
  ];
  return (
    <DataTable
      ariaLabel={ariaLabel}
      columns={columns}
      data={rows}
      rowKey={(r) => r.id}
      loading={loading}
      rowClassName={(r) => (r.status === "overdue" ? "bg-negative/5" : undefined)}
      onRowClick={(r) => router.push(r.kind === "card" ? "/card/statements" : `/credit/flexpay/${r.loanId}`)}
      emptyMessage="Nothing due."
    />
  );
}
