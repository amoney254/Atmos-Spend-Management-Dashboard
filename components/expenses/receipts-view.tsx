"use client";

import { useState } from "react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { DataTable, type Column } from "@/components/primitives/table";
import { Drawer } from "@/components/primitives/drawer";
import { Pill } from "@/components/primitives/pill";
import { Radio } from "@/components/primitives/radio";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { PageTabs } from "@/components/shared/page-tabs";
import { useQueryState } from "@/hooks/use-query-state";
import { formatDate, formatTimestamp, money } from "@/lib/format";
import { diffDays } from "@/lib/dates";
import { useReceipts } from "@/lib/stores/expenses-store";
import { matchInboxReceipt } from "@/lib/stores/expense-actions";
import { useCardTxns } from "@/lib/stores/card-store";
import { toast } from "@/lib/stores/toast-store";
import type { ReceiptInboxItem } from "@/lib/types";

export function ReceiptsView() {
  const receipts = useReceipts();
  const txns = useCardTxns();
  const [tab, setTab] = useQueryState<"all" | "unmatched" | "matched">("tab", "all", ["all", "unmatched", "matched"]);
  const [matching, setMatching] = useState<ReceiptInboxItem | null>(null);
  const [pick, setPick] = useState<string>("");
  const rows = receipts.filter((r) => (tab === "all" ? true : tab === "matched" ? !!r.matchedTransactionId : !r.matchedTransactionId));
  const label = (r: ReceiptInboxItem) => {
    const t = txns.find((x) => x.id === r.matchedTransactionId);
    return t ? `Matched to transaction •••• ${t.cardLast4} on ${formatDate(t.date)}` : "Unmatched";
  };
  const columns: Column<ReceiptInboxItem>[] = [
    { key: "file", header: "Receipt", render: (r) => <span className="block min-w-[12.5rem]"><span className="block text-text-primary">{r.fileName}</span><span className="block text-[max(11px,0.75rem)] text-text-tertiary">{r.uploadedBy} · {formatTimestamp(r.uploadedAt)}</span></span> },
    { key: "merchant", header: "Merchant", render: (r) => r.merchant },
    { key: "amount", header: "Amount", align: "right", render: (r) => money(r.amount) },
    { key: "date", header: "Date", render: (r) => formatDate(r.date), sortValue: (r) => r.date },
    { key: "match", header: "Match", render: (r) => <Pill tone={r.matchedTransactionId ? "positive" : "warning"}>{label(r)}</Pill> },
    { key: "action", header: "", render: (r) => <Button size="sm" onClick={(e) => { e.stopPropagation(); setMatching(r); setPick(r.matchedTransactionId ?? ""); }}>{r.matchedTransactionId ? "Change" : "Match"}</Button> },
  ];
  const candidates = matching ? txns.filter((t) => t.status !== "declined" && Math.abs(diffDays(t.date, matching.date)) <= 5 && (t.merchant === matching.merchant || Math.abs(t.amount - matching.amount) / matching.amount < 0.1)).slice(0, 12) : [];
  return (
    <PageBody>
      <PageHeader title="Receipts" subtitle="Uploaded receipts and the card transactions they belong to." />
      <PageTabs tabs={[{ id: "all", label: "All", count: receipts.length }, { id: "unmatched", label: "Unmatched", count: receipts.filter((r) => !r.matchedTransactionId).length }, { id: "matched", label: "Matched", count: receipts.filter((r) => r.matchedTransactionId).length }]} active={tab} onChange={setTab} />
      <Card className="p-0">
        <SectionHeader title="Receipt inbox" />
        <div className="mt-4">
          <DataTable ariaLabel="Receipts" columns={columns} data={rows} rowKey={(r) => r.id} initialSortKey="date" emptyMessage="No receipts here." />
        </div>
      </Card>
      <Drawer
        open={!!matching}
        onClose={() => setMatching(null)}
        title="Match receipt"
        subtitle={matching ? `${matching.merchant} · ${money(matching.amount)} · ${formatDate(matching.date)}` : undefined}
        footer={
          <>
            <Button onClick={() => setMatching(null)}>Cancel</Button>
            <Button variant="primary" disabled={!pick} onClick={() => { if (matching) matchInboxReceipt(matching.id, pick); toast("Receipt matched."); setMatching(null); }}>
              Match
            </Button>
          </>
        }
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-[max(11px,0.75rem)] text-text-secondary">Card transactions within 5 days</legend>
          {candidates.length === 0 && <p className="text-[0.8125rem] text-text-secondary">No transactions within 5 days of this receipt.</p>}
          {candidates.map((t) => (
            <Radio key={t.id} name="match" value={t.id} checked={pick === t.id} onChange={setPick} className="rounded-lg border border-border p-3" label={<span className="tabular-nums">{t.merchant} · {money(t.amount)} · {formatDate(t.date)} · •••• {t.cardLast4} · {t.cardholderName}</span>} />
          ))}
        </fieldset>
      </Drawer>
    </PageBody>
  );
}
