"use client";

import { useCurrentUser } from "@/components/data/viewer-context";
import { paymentLabel } from "@/lib/logic/rails";
import { useState } from "react";
import { Modal } from "@/components/primitives/modal";
import { Button } from "@/components/primitives/button";
import { Field, Textarea } from "@/components/primitives/input";
import { RadioCard } from "@/components/primitives/radio";
import { formatDate, formatDateLong, money } from "@/lib/format";
import { METHOD_LABEL, vendorOf } from "@/lib/data/bills";
import { cashOutByDate, totalFlexPayFees } from "@/lib/data/payment-summary";
import { actorName } from "@/lib/data/users";
import { setBillPayment, useVendors, type ApproveOutcome } from "@/lib/stores/billpay-store";
import { approveInvoice, sendBackInvoice } from "@/lib/stores/invoice-decisions";
import { flexPayRoomsForBill } from "@/lib/data/flexpay";
import { sentByText } from "@/lib/notifications-store";
import { useFlexPaySummary } from "@/lib/stores/derived";
import { computeFlexPay, flexPayAvailability, termOf } from "@/lib/logic/flexpay";
import { toast } from "@/lib/stores/toast-store";
import type { Bill, PaymentMethod } from "@/lib/types";

const METHODS: PaymentMethod[] = ["ach", "flexpay30", "flexpay60"];

/** Toast copy for a completed approval. */
export function approvalToast(outcome: ApproveOutcome | null, vendorName: string): string {
  if (!outcome) return "Nothing to approve.";
  if (outcome.kind === "next") return `Approved. Sent to ${actorName(outcome.nextApproverId)} for approval.`;
  const p = outcome.bill.payment;
  if (p.flexpay) return `Approved. ΛTMOS pays ${vendorName} ${formatDate(p.payDate)} · you repay ${formatDate(p.flexpay.repayDate)}.`;
  return `Approved. Pays ${formatDate(p.payDate)} by ACH.`;
}

export function PaymentLines({ bills }: { bills: Bill[] }) {
  const vendors = useVendors();
  const lines = cashOutByDate(bills);
  const fees = totalFlexPayFees(bills);
  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-hidden rounded-lg border border-border">
        <table className="w-full text-[max(11px,0.75rem)]">
          <thead className="bg-surface-1">
            <tr className="text-left text-[max(11px,0.75rem)] font-normal text-text-tertiary">
              <th scope="col" className="px-3 py-2 font-normal">Invoice</th>
              <th scope="col" className="px-3 py-2 font-normal">Pay with</th>
              <th scope="col" className="px-3 py-2 font-normal">Pays on</th>
              <th scope="col" className="px-3 py-2 text-right font-normal">Fee</th>
              <th scope="col" className="px-3 py-2 text-right font-normal">Amount</th>
            </tr>
          </thead>
          <tbody>
            {bills.map((b) => (
              <tr key={b.id} className="border-t border-border">
                <td className="px-3 py-2">
                  <span className="block text-text-primary">{vendorOf(b, vendors)?.name ?? "Unknown vendor"}</span>
                  <span className="text-text-tertiary">{b.invoiceNumber}</span>
                </td>
                <td className="px-3 py-2 text-text-secondary">{paymentLabel(b.payment)}</td>
                <td className="px-3 py-2 tabular-nums text-text-secondary">{formatDate(b.payment.payDate)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-text-secondary">{money(b.payment.flexpay?.fee ?? 0)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-text-primary">{money(b.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="flex flex-col gap-1.5 rounded-lg bg-surface-2 p-4 text-[0.8125rem]">
        <p className="mb-1 text-[max(11px,0.75rem)] text-text-tertiary">Cash out from your accounts</p>
        {lines.map((l) => (
          <div key={`${l.date}-${l.kind}`} className="flex justify-between gap-4">
            <dt className="text-text-secondary">
              {formatDateLong(l.date)} · {l.kind === "ach" ? "ACH" : "FlexPay repayment"}
            </dt>
            <dd className="tabular-nums text-text-primary">{money(l.amount)}</dd>
          </div>
        ))}
        <div className="mt-1 flex justify-between gap-4 border-t border-border pt-2">
          <dt className="text-text-secondary">Total FlexPay fees</dt>
          <dd className="tabular-nums text-text-primary">{money(fees)}</dd>
        </div>
      </dl>
    </div>
  );
}

export function ApproveModal({ open, onClose, bills, onDone }: { open: boolean; onClose: () => void; bills: Bill[]; onDone?: () => void }) {
  const me = useCurrentUser();
  const vendors = useVendors();
  function confirm() {
    const outcomes = bills.map((b) => ({ b, o: approveInvoice(b.id, me.id) }));
    if (outcomes.length === 1) {
      const { b, o } = outcomes[0];
      toast(approvalToast(o, vendorOf(b, vendors)?.name ?? "the vendor"));
    } else {
      const scheduled = outcomes.filter((x) => x.o?.kind === "scheduled").length;
      const next = outcomes.length - scheduled;
      toast(`${outcomes.length} invoices approved. ${scheduled} scheduled${next ? `, ${next} sent to the next approver` : ""}.`);
    }
    onDone?.();
    onClose();
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={bills.length === 1 ? "Approve this invoice" : `Approve ${bills.length} bills`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={confirm} data-autofocus>
            Approve
          </Button>
        </>
      }
    >
      <PaymentLines bills={bills} />
    </Modal>
  );
}

export function SendBackModal({ open, onClose, bills, onDone }: { open: boolean; onClose: () => void; bills: Bill[]; onDone?: () => void }) {
  const me = useCurrentUser();
  const [note, setNote] = useState("");
  const creators = [...new Set(bills.map((b) => actorName(b.createdBy)))];
  function confirm() {
    for (const b of bills) sendBackInvoice(b.id, me.id, note.trim());
    const sentBy = bills.length === 1 ? sentByText(bills[0].createdBy, "bill-sent-back") : "";
    toast(bills.length === 1 ? `Sent back to ${creators[0]}.${sentBy ? ` ${sentBy}` : ""}` : `${bills.length} invoices sent back.`);
    setNote("");
    onDone?.();
    onClose();
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={bills.length === 1 ? "Send back this invoice" : `Send back ${bills.length} bills`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={confirm} disabled={!note.trim()}>
            Send back
          </Button>
        </>
      }
    >
      <p className="mb-3">Notifies {creators.join(", ")}.</p>
      <Field label="Note (required)" htmlFor="send-back-note">
        <Textarea id="send-back-note" data-autofocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="What needs to change" />
      </Field>
    </Modal>
  );
}

export function ChangeMethodModal({ open, onClose, bills, onDone }: { open: boolean; onClose: () => void; bills: Bill[]; onDone?: () => void }) {
  const [method, setMethod] = useState<PaymentMethod>("ach");
  const vendors = useVendors();
  const { available, byProperty } = useFlexPaySummary();

  const results = bills.map((b) => {
    const term = termOf(method);
    if (!term) return { b, ok: true as const, fee: 0 };
    const a = flexPayAvailability(b, vendorOf(b, vendors) ?? null, available, 0, flexPayRoomsForBill(b, byProperty));
    return a.available ? { b, ok: true as const, fee: computeFlexPay(b.total, term, b.payment.payDate).fee } : { b, ok: false as const, reason: a.reason };
  });
  const applicable = results.filter((r) => r.ok);

  function confirm() {
    for (const r of applicable) setBillPayment(r.b.id, method, r.b.payment.payDate);
    toast(`${applicable.length} ${applicable.length === 1 ? "invoice" : "invoices"} set to ${METHOD_LABEL[method]}.`);
    onDone?.();
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Change pay method"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={confirm} disabled={applicable.length === 0}>
            Apply to {applicable.length} {applicable.length === 1 ? "invoice" : "invoices"}
          </Button>
        </>
      }
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Pay with</legend>
        {METHODS.map((m) => (
          <RadioCard key={m} name="bulk-method" value={m} checked={method === m} onChange={(v) => setMethod(v as PaymentMethod)} title={METHOD_LABEL[m]} description={m === "ach" ? "No fee" : m === "flexpay30" ? "1.57% fee · repay in 30 days" : "3.15% fee · repay in 60 days"} />
        ))}
      </fieldset>
      <ul className="mt-4 flex flex-col gap-1.5 text-[max(11px,0.75rem)]">
        {results.map((r) => (
          <li key={r.b.id} className="flex justify-between gap-3">
            <span className="text-text-secondary">
              {vendorOf(r.b, vendors)?.name} · {r.b.invoiceNumber}
            </span>
            {r.ok ? <span className="tabular-nums text-text-primary">Fee {money(r.fee)}</span> : <span className="text-right text-negative">{r.reason}</span>}
          </li>
        ))}
      </ul>
    </Modal>
  );
}
