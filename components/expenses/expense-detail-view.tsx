"use client";

import { LAUNCH_FEATURES } from "@/lib/launch-scope";

import { AgentTimeline } from "@/components/agents/agent-timeline";
import { useFollowUps } from "@/lib/stores/agents-store";

import { FileText, Receipt, UploadCloud } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { KpiNumber } from "@/components/primitives/kpi-number";
import { EmptyState } from "@/components/primitives/empty-state";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { formatDateLong, money } from "@/lib/format";
import { propertyName } from "@/lib/data/properties";
import { useExpenses } from "@/lib/stores/expenses-store";
import { attachReceiptFile, decideExpense } from "@/lib/stores/expense-actions";
import { toast } from "@/lib/stores/toast-store";
import { reimbursementLabel } from "./expense-bits";
import { PolicyPill, PolicySection } from "@/components/policy/policy-ui";
import { recheck, useCurrentPolicy, useExpensePolicyResults } from "@/lib/stores/policy-store";
import { expenseItem } from "@/lib/policy/context";

export function ExpenseDetailView({ expenseId }: { expenseId: string }) {
  const expenses = useExpenses();
  const results = useExpensePolicyResults();
  const { doc, clauses } = useCurrentPolicy("expense");
  const e = expenses.find((x) => x.id === expenseId);
  const followUps = useFollowUps();
  const followUp = e && e.receipt === "missing" ? followUps.find((f) => f.subject.id === e.id || f.subject.id === e.cardTransactionId) : undefined;
  if (!e)
    return (
      <PageBody>
        <PageHeader title="Expense not found" back={{ href: "/expenses", label: "All Expenses" }} />
        <EmptyState icon={Receipt} title="This expense doesn't exist." />
      </PageBody>
    );
  const result = results.get(e.id);
  const rows: [string, React.ReactNode][] = [
    ["Employee", e.employeeName],
    ["Merchant", e.merchant],
    ["Date", formatDateLong(e.date)],
    ["Category", e.category],
    ["Property", propertyName(e.propertyCode)],
    ["Source", e.source === "card" ? <Link key="t" href={`/card/transactions?txn=${e.cardTransactionId}&range=90d`} className="underline underline-offset-2">Card transaction {e.cardTransactionId}</Link> : "Out of pocket"],
    ["Report", e.reportId],
    ["Memo", e.memo || "—"],
    ["Reimbursement", e.reimbursement ? `${reimbursementLabel(e)}${e.reimbursement.date ? ` · ${formatDateLong(e.reimbursement.date)}` : ""}` : "—"],
  ];
  return (
    <PageBody>
      <PageHeader back={{ href: "/expenses", label: "All Expenses" }} title={e.merchant} status={result ? <PolicyPill status={result.status} /> : undefined} subtitle={`${e.employeeName} · ${e.category} · ${formatDateLong(e.date)}`} right={<KpiNumber exact>{money(e.amount)}</KpiNumber>} />
      <div className="flex flex-wrap items-start gap-6">
        <Card className="min-w-0 flex-1 basis-[20rem] p-5">
          <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] mb-4">Receipt</h2>
          {e.receipt === "attached" ? (
            <div className="flex aspect-[3/4] max-h-[26.25rem] flex-col items-center justify-center gap-2 rounded-lg border border-border bg-surface-sunken">
              <FileText size="1.25rem" className="text-text-tertiary" />
              <p className="text-[max(11px,0.75rem)] text-text-secondary">{e.merchant.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-{e.date}.jpg</p>
            </div>
          ) : (
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed border-border-strong px-4 py-12 text-center text-[0.8125rem] text-text-secondary hover:border-text-tertiary">
              <UploadCloud size="1.25rem" className="text-text-tertiary" />
              No receipt yet · choose a file
              <input type="file" className="sr-only" accept="image/*,.pdf" onChange={(ev) => { attachReceiptFile(e.id, ev.target.files?.[0]); recheck(e.id, "expense"); toast("Receipt attached."); }} />
            </label>
          )}
          {LAUNCH_FEATURES.agents && followUp && (
            <section aria-label="ΛTMOS receipt follow-up" className="mt-5">
              <p className="mb-2 text-[max(11px,0.75rem)] text-text-secondary">Requesting the receipt</p>
              <AgentTimeline followUp={followUp} />
            </section>
          )}
        </Card>
        <Card className="min-w-0 flex-1 basis-[22.5rem] p-5">
          <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] mb-4">Details</h2>
          <dl className="flex flex-col gap-2 text-[0.8125rem]">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-text-secondary">{k}</dt>
                <dd className="text-right text-text-primary">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-5">
            <PolicySection item={expenseItem(e)} result={result} doc={doc} clauses={clauses} />
          </div>
          <div className="mt-5 flex items-center justify-end gap-2 border-t border-border pt-4">
            {e.approvalStatus === "submitted" ? (
              <>
                <Button onClick={() => { decideExpense(e.id, "rejected"); toast("Expense rejected."); }}>Reject</Button>
                <Button variant="primary" onClick={() => { decideExpense(e.id, "approved"); toast(e.source === "out-of-pocket" ? "Expense approved. Reimbursed in the next Friday batch." : "Expense approved."); }}>Approve</Button>
              </>
            ) : (
              <p className="text-[max(11px,0.75rem)] text-text-secondary">{e.approvalStatus === "approved" ? "Approved" : "Rejected"}</p>
            )}
          </div>
        </Card>
      </div>
    </PageBody>
  );
}
