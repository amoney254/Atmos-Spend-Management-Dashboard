"use client";

import { PayButton } from "@/components/primitives/pay-button";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Checkbox } from "@/components/primitives/checkbox";
import { Radio } from "@/components/primitives/radio";
import { DatePicker } from "@/components/primitives/date-picker";
import { Modal } from "@/components/primitives/modal";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { cn } from "@/lib/utils";
import { formatDate, formatDateLong, money } from "@/lib/format";
import { SEED_NOW } from "@/lib/seed/now";
import { actionTimestamp } from "@/lib/seed/clock";
import { earliestPayDate } from "@/lib/logic/business-days";
import { sum } from "@/lib/data/bills";
import { useRepayments } from "@/lib/stores/derived";
import { recordManualPayment, useVirtualAccounts } from "@/lib/stores/payments-store";
import { SPLIT_OPERATING, accountLabel } from "@/lib/data/banking";
import { toast } from "@/lib/stores/toast-store";

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="flex gap-4 border-t border-border py-5 first:border-t-0 first:pt-0">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[max(11px,0.75rem)] font-medium tabular-nums">{n}</span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] mb-3 text-text-primary">{title}</h2>
        {children}
      </div>
    </section>
  );
}

export function MakePaymentView() {
  const params = useSearchParams();
  const repayments = useRepayments();
  const accounts = useVirtualAccounts();
  const preLoan = params.get("flexpay");
  const cardLines = repayments.filter((r) => r.kind === "card");
  const card = cardLines.length ? { amount: sum(cardLines.map((r) => r.amount)), dueDate: cardLines[0].dueDate } : undefined;
  const flex = repayments.filter((r) => r.kind === "flexpay");
  const [kind, setKind] = useState<"card" | "flexpay">(preLoan ? "flexpay" : card ? "card" : "flexpay");
  const [loans, setLoans] = useState<Set<string>>(new Set(preLoan ? [preLoan] : []));
  const [date, setDate] = useState(earliestPayDate(SEED_NOW));
  const [confirming, setConfirming] = useState(false);
  const selectedFlex = flex.filter((r) => r.loanId && loans.has(r.loanId));
  const amount = kind === "card" ? card?.amount ?? 0 : sum(selectedFlex.map((r) => r.amount));
  const valid = amount > 0;
  // Card payments come from each property's Operating account; FlexPay from the account routing chose for each bill.
  const fromIds = kind === "card" ? [SPLIT_OPERATING] : [...new Set(selectedFlex.map((r) => r.accountId))];
  const fromText = fromIds.length === 0 ? "—" : fromIds.length === 1 ? accountLabel(fromIds[0], accounts) : `${fromIds.length} virtual accounts`;

  function submit() {
    if (kind === "card") recordManualPayment({ kind, loanIds: [], amount, date, accountId: SPLIT_OPERATING, createdAt: actionTimestamp() });
    else
      for (const id of fromIds) {
        const rows = selectedFlex.filter((r) => r.accountId === id);
        recordManualPayment({ kind, loanIds: rows.map((r) => r.loanId!), amount: sum(rows.map((r) => r.amount)), date, accountId: id, createdAt: actionTimestamp() });
      }
    toast(`Payment of ${money(amount)} scheduled for ${formatDate(date)} from ${fromText}.`);
    setConfirming(false);
    setLoans(new Set());
  }

  return (
    <PageBody>
      <PageHeader title="Make a Payment" subtitle="Pay your card balance or FlexPay repayments ahead of schedule." />
      <Card className="max-w-[47.5rem] p-6">
        <Step n={1} title="What to pay">
          <div className="flex flex-col gap-3">
            <Radio name="pay-kind" value="card" checked={kind === "card"} onChange={() => setKind("card")} disabled={!card} label={<span>Card statement balance in full {card && <span className="tabular-nums text-text-secondary">· {money(card.amount)} · due {formatDate(card.dueDate)}</span>}</span>} />
            <Radio name="pay-kind" value="flexpay" checked={kind === "flexpay"} onChange={() => setKind("flexpay")} disabled={flex.length === 0} label="FlexPay repayments" />
            {kind === "flexpay" && (
              <ul className="ml-6 flex flex-col gap-2 rounded-lg bg-surface-2 p-3">
                {flex.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                    <Checkbox
                      label={`${r.reference} · ${r.sublabel}`}
                      checked={!!r.loanId && loans.has(r.loanId)}
                      onChange={(on) =>
                        setLoans((s) => {
                          const n = new Set(s);
                          if (on) n.add(r.loanId!);
                          else n.delete(r.loanId!);
                          return n;
                        })
                      }
                    />
                    <span className={cn("text-[max(11px,0.75rem)] tabular-nums", r.status === "overdue" ? "text-negative" : "text-text-secondary")}>
                      {money(r.amount)} · {r.status === "overdue" ? "overdue since" : "due"} {formatDate(r.dueDate)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Step>
        <Step n={2} title="From account">
          <p className="text-[0.8125rem] text-text-primary">{kind === "card" ? "Each property's share from its Operating virtual account" : fromText}</p>
          {kind === "flexpay" && fromIds.length > 1 && (
            <ul className="mt-1 flex flex-col gap-0.5 text-[max(11px,0.75rem)] text-text-secondary">
              {fromIds.map((id) => (
                <li key={id}>{accountLabel(id, accounts)}</li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-[max(11px,0.75rem)] text-text-tertiary">Set by routing rules</p>
        </Step>
        <Step n={3} title="Date">
          <div className="max-w-[16.25rem]">
            <DatePicker label="Payment date" value={date} onChange={setDate} businessDaysOnly min={earliestPayDate(SEED_NOW)} />
          </div>
          <p className="mt-2 text-[max(11px,0.75rem)] text-text-tertiary">Payments initiated after 3:00 PM ET go out the next business day.</p>
        </Step>
        <Step n={4} title="Review">
          <dl className="flex flex-col gap-1.5 rounded-lg bg-surface-2 p-4 text-[0.8125rem]">
            <div className="flex justify-between gap-4">
              <dt className="text-text-secondary">Paying</dt>
              <dd className="text-right text-text-primary">{kind === "card" ? "Card statement balance" : `${selectedFlex.length} FlexPay ${selectedFlex.length === 1 ? "repayment" : "repayments"}`}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-text-secondary">From</dt>
              <dd className="text-right text-text-primary">{fromText}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-text-secondary">On</dt>
              <dd className="text-right tabular-nums text-text-primary">{formatDateLong(date)}</dd>
            </div>
            <div className="mt-1 flex justify-between gap-4 border-t border-border pt-2">
              <dt className="font-medium text-text-primary">Total</dt>
              <dd className="font-medium tabular-nums text-text-primary">{money(amount)}</dd>
            </div>
          </dl>
          <div className="mt-4 flex justify-end">
            <Button variant="primary" disabled={!valid} onClick={() => setConfirming(true)}>
              Review and pay
            </Button>
          </div>
        </Step>
      </Card>
      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Confirm payment"
        footer={
          <>
            <Button onClick={() => setConfirming(false)}>Cancel</Button>
            <PayButton onClick={submit} data-autofocus>
              Pay {money(amount)}
            </PayButton>
          </>
        }
      >
        {money(amount)} leaves {kind === "card" ? "each property's Operating virtual account" : fromText} on {formatDateLong(date)} by ACH to ΛTMOS.
      </Modal>
    </PageBody>
  );
}
