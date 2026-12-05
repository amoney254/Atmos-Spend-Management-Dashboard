"use client";

import Link from "next/link";
import { Check, Landmark } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { EmptyState } from "@/components/primitives/empty-state";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { cn } from "@/lib/utils";
import { formatDateLong, formatPercent, formatTimestamp, money } from "@/lib/format";
import { TODAY } from "@/lib/seed/now";
import { computeFlexPay } from "@/lib/logic/flexpay";
import { RETURN_CODES } from "@/lib/data/ledger";
import { useVendors } from "@/lib/stores/billpay-store";
import { useFlexPaySummary } from "@/lib/stores/derived";
import { useVirtualAccounts } from "@/lib/stores/payments-store";
import { accountLabel } from "@/lib/data/banking";
import { FlexPayStatusPill } from "./flexpay-view";
import { flexPayLabel } from "@/lib/data/flexpay";

export function FlexPayDetailView({ id }: { id: string }) {
  const { loans } = useFlexPaySummary();
  const vendors = useVendors();
  const accounts = useVirtualAccounts();
  const loan = loans.find((l) => l.id === id);
  if (!loan)
    return (
      <PageBody>
        <PageHeader title="FlexPay not found" back={{ href: "/credit/flexpay", label: "FlexPay" }} />
        <EmptyState icon={Landmark} title="No FlexPay invoice has this ID." />
      </PageBody>
    );
  const vendor = vendors.find((v) => v.id === loan.vendorId);
  const quote = computeFlexPay(loan.amount, loan.term, loan.vendorPaidDate);
  const steps = [
    { label: "Invoice approved", date: formatTimestamp(loan.approvedAt), done: true },
    { label: `ΛTMOS paid ${vendor?.name ?? "the vendor"}`, date: formatDateLong(loan.vendorPaidDate), done: loan.status !== "scheduled" },
    { label: "Repayment due", date: formatDateLong(loan.repayDate), done: loan.repayDate <= TODAY, negative: loan.status === "overdue" },
    { label: "Repaid", date: loan.repaidDate ? formatDateLong(loan.repaidDate) : "—", done: loan.status === "repaid" },
  ];
  return (
    <PageBody>
      <PageHeader back={{ href: "/credit/flexpay", label: "FlexPay" }} title={flexPayLabel(loan, vendor?.name ?? "Vendor")} status={<FlexPayStatusPill status={loan.status} />} subtitle={`${loan.id} · ${loan.propertyLabel} · FlexPay ${loan.term}`} />
      <div className="flex flex-wrap items-start gap-6">
        <Card className="min-w-0 flex-1 basis-[20rem] p-5">
          <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] mb-4">Timeline</h2>
          <ol className="flex flex-col gap-4">
            {steps.map((s, i) => (
              <li key={s.label} className="relative flex gap-3">
                {i < steps.length - 1 && <span className="absolute left-[0.6875rem] top-7 h-[calc(100%-0.75rem)] w-px bg-border" aria-hidden />}
                <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full border", s.negative ? "border-negative text-negative" : s.done ? "border-text-primary bg-text-primary text-white" : "border-border-strong bg-surface-elevated")}>{s.done && !s.negative && <Check size="0.75rem" strokeWidth={3} />}</span>
                <div>
                  <p className={cn("text-[0.8125rem]", s.negative ? "text-negative" : "text-text-primary")}>{s.label}</p>
                  <p className="text-[max(11px,0.75rem)] text-text-tertiary">{s.date}</p>
                </div>
              </li>
            ))}
          </ol>
          {loan.status === "overdue" && <p className="mt-4 text-[0.8125rem] text-negative">Repayment returned R01 · {RETURN_CODES.R01}</p>}
        </Card>
        <Card className="min-w-0 flex-1 basis-[20rem] p-5">
          <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] mb-4">Breakdown</h2>
          <dl className="flex flex-col gap-1.5 text-[0.8125rem]">
            {[
              ["Invoice amount", money(loan.amount)],
              ["Term", `${loan.term} days`],
              ["Rate", formatPercent(quote.rate * 100, 2)],
              ["Fee", money(quote.fee)],
              ["Vendor paid", formatDateLong(loan.vendorPaidDate)],
              ["Repay date", formatDateLong(quote.repayDate)],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-text-secondary">{k}</dt>
                <dd className="tabular-nums text-text-primary">{v}</dd>
              </div>
            ))}
            <div className="mt-1 flex justify-between gap-4 border-t border-border pt-2">
              <dt className="font-normal text-text-primary">Repayment</dt>
              <dd className="font-normal tabular-nums text-text-primary">{money(quote.totalRepay)}</dd>
            </div>
          </dl>
          <div className="mt-5 flex flex-col gap-1 border-t border-border pt-4 text-[0.8125rem]">
            <p className="text-[max(11px,0.75rem)] text-text-tertiary">Repayment account</p>
            <p className="text-text-primary">{accountLabel(loan.repaymentAccountId, accounts)}</p>
          </div>
          <Link href={loan.billId.startsWith("S-") ? "/card/statements" : `/billpay/bills/${loan.billId}`} className="mt-4 inline-block text-[0.8125rem] underline underline-offset-2">
            {loan.billId.startsWith("S-") ? "View card statements" : `View invoice ${loan.billId}`}
          </Link>
        </Card>
      </div>
    </PageBody>
  );
}
