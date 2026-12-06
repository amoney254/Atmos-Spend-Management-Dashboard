"use client";

import { Card } from "@/components/primitives/card";
import { DataTable, type Column } from "@/components/primitives/table";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { LedgerStatusPill } from "@/components/billpay/payments-out-view";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { formatDateLong, money } from "@/lib/format";
import { LEDGER_TYPE_LABEL, RETURN_CODES } from "@/lib/data/ledger";
import { useLedger } from "@/lib/stores/derived";
import { useVirtualAccounts } from "@/lib/stores/payments-store";
import { accountLabel } from "@/lib/data/banking";
import type { LedgerEntry } from "@/lib/types";

export function HistoryView() {
  const loading = useSimulatedLoading();
  const ledger = useLedger();
  const accounts = useVirtualAccounts();
  const rows = ledger.filter((e) => (e.type === "flexpay-repayment" || e.type === "card-statement-payment") && e.status !== "scheduled");
  const columns: Column<LedgerEntry>[] = [
    { key: "date", header: "Date", render: (e) => <span className="whitespace-nowrap">{formatDateLong(e.date)}</span>, sortValue: (e) => e.date },
    { key: "type", header: "Type", render: (e) => LEDGER_TYPE_LABEL[e.type] },
    { key: "ref", header: "Reference", render: (e) => <span className="block min-w-[12.5rem]">{e.reference}</span> },
    { key: "from", header: "From", render: (e) => <span className="whitespace-nowrap">{accountLabel(e.accountId, accounts, true)}</span> },
    { key: "amount", header: "Amount", align: "right", render: (e) => money(e.amount), sortValue: (e) => e.amount },
    { key: "status", header: "Status", render: (e) => <span className="block"><LedgerStatusPill status={e.status} />{e.returnCode && <span className="mt-0.5 block text-[max(11px,0.75rem)] text-negative">{e.returnCode} · {RETURN_CODES[e.returnCode]}</span>}</span> },
    { key: "trace", header: "Trace number", render: (e) => <span className="text-[max(11px,0.75rem)] tabular-nums text-text-secondary">{e.traceNumber ?? "—"}</span> },
  ];
  return (
    <PageBody>
      <PageHeader title="Payment History" subtitle="Card repayments and historical financing records. Demo ledger; no live settlement." />
      <Card className="p-0">
        <SectionHeader title="Payments" description={`${rows.length} payments`} />
        <div className="mt-4">
          <DataTable ariaLabel="Payment history" columns={columns} data={rows} rowKey={(e) => e.id} loading={loading} pageSize={25} initialSortKey="date" rowClassName={(e) => (e.status === "returned" || e.status === "failed" ? "bg-negative/5" : undefined)} />
        </div>
      </Card>
    </PageBody>
  );
}
