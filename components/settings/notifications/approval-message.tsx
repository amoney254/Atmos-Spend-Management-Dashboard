"use client";

import { paymentLabel } from "@/lib/logic/rails";
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/primitives/button";
import { Modal } from "@/components/primitives/modal";
import { Select } from "@/components/primitives/input";
import { Tooltip } from "@/components/primitives/tooltip";
import { SendBackModal, approvalToast } from "@/components/billpay/bill-modals";
import { formatDate, money } from "@/lib/format";
import { billPropertyLabel, vendorOf } from "@/lib/data/bills";
import { virtualAccountShortLabel } from "@/lib/data/banking";
import { CURRENT_USER } from "@/lib/data/users";
import { canApprove, cannotApproveReason, currentApproverId } from "@/lib/logic/approvals";
import { actorName } from "@/lib/data/users";
import { useBills, useVendors } from "@/lib/stores/billpay-store";
import { approveInvoice } from "@/lib/stores/invoice-decisions";
import { problemsFor, usePostingProblems } from "@/lib/stores/sage-store";
import { usePayCheck } from "@/lib/stores/derived";
import { toast } from "@/lib/stores/toast-store";
import type { Bill } from "@/lib/types";

type Via = "teams" | "slack";
const VIA_NAME: Record<Via, string> = { teams: "Microsoft Teams", slack: "Slack" };

/** A bill approval request as it appears in Teams or Slack, with working Approve and Send back. */
export function ApprovalMessage({ bill, via }: { bill: Bill; via: Via }) {
  const vendors = useVendors();
  const vendor = vendorOf(bill, vendors);
  const pay = usePayCheck(bill);
  const posting = usePostingProblems(bill);
  const [modal, setModal] = useState<null | "approve" | "send-back">(null);
  const pending = bill.status === "needs-approval" && currentApproverId(bill) === CURRENT_USER.id;
  const blockers = [cannotApproveReason(CURRENT_USER, bill, (id) => actorName(id)), ...posting.map((p) => p.message), ...(pay?.check.problems ?? [])].filter(Boolean) as string[];
  const facts: [string, string][] = [
    ["Vendor", vendor?.name ?? "Unknown vendor"],
    ["Invoice", bill.invoiceNumber],
    ["Property", billPropertyLabel(bill)],
    ["Amount", money(bill.total)],
    ["Due", formatDate(bill.dueDate)],
    ["Pay with", paymentLabel(bill.payment)],
    ["Pays from", pay ? virtualAccountShortLabel(pay.account) : "—"],
  ];

  function confirm() {
    // Same checks as the bill page, run again on confirm.
    const latest = problemsFor(bill);
    if (latest.length || !canApprove(CURRENT_USER, bill)) {
      toast(`Not approved. ${latest[0]?.message ?? cannotApproveReason(CURRENT_USER, bill, (id) => actorName(id))}`);
      setModal(null);
      return;
    }
    const outcome = approveInvoice(bill.id, CURRENT_USER.id, VIA_NAME[via]);
    toast(approvalToast(outcome, vendor?.name ?? "the vendor"));
    setModal(null);
  }

  return (
    <div className="rounded-lg border border-border bg-surface-1 p-4 text-[0.8125rem]" data-testid={`${via}-approval-message`}>
      <p className="text-[max(11px,0.75rem)] font-normal text-text-tertiary">ΛTMOS · {VIA_NAME[via]}</p>
      <p className="mt-1 font-medium text-text-primary">
        {vendor?.name} {bill.invoiceNumber} for {money(bill.total)} at {billPropertyLabel(bill)} is waiting for your approval. Due {formatDate(bill.dueDate)}.
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-[max(11px,0.6875rem)] text-text-tertiary">{k}</dt>
            <dd className="text-text-primary">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        {pending && blockers.length === 0 ? (
          <Button size="sm" variant="primary" onClick={() => setModal("approve")}>
            Approve
          </Button>
        ) : (
          <Tooltip title="Can't approve here" label={pending ? blockers.join("\n") : "This invoice isn't waiting on you."}>
            <Button size="sm" variant="primary" disabled aria-disabled="true">
              Approve
            </Button>
          </Tooltip>
        )}
        <Button size="sm" disabled={!pending} onClick={() => setModal("send-back")}>
          Send back
        </Button>
        <Link href={`/billpay/bills/${bill.id}`} className="inline-flex h-8 items-center rounded-lg border border-border-strong px-3 text-[0.8125rem] text-text-primary hover:border-text-tertiary">
          Open in ΛTMOS
        </Link>
      </div>
      <Modal
        open={modal === "approve"}
        onClose={() => setModal(null)}
        title="Approve this invoice"
        footer={
          <>
            <Button onClick={() => setModal(null)}>Cancel</Button>
            <Button variant="primary" onClick={confirm} data-autofocus>
              Approve
            </Button>
          </>
        }
      >
        Approve {vendor?.name} {bill.invoiceNumber} for {money(bill.total)} from {VIA_NAME[via]}.
      </Modal>
      <SendBackModal open={modal === "send-back"} onClose={() => setModal(null)} bills={[bill]} />
    </div>
  );
}

/** The preview Drawer's message section: the first bill waiting on the user, as Teams or Slack shows it. */
export function ApprovalMessagePreview({ userId, teamsConnected }: { userId: string; teamsConnected: boolean }) {
  const bills = useBills();
  const [via, setVia] = useState<Via>(teamsConnected ? "teams" : "slack");
  const bill = bills.find((b) => b.id === "B-1001" && currentApproverId(b) === userId) ?? bills.find((b) => currentApproverId(b) === userId) ?? bills.find((b) => b.id === "B-1001");
  if (!bill) return null;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[0.8125rem] font-medium text-text-primary">Approval request</h3>
        <Select aria-label="Message preview channel" value={via} onChange={(e) => setVia(e.target.value as Via)}>
          {teamsConnected && <option value="teams">Microsoft Teams</option>}
          <option value="slack">Slack</option>
        </Select>
      </div>
      <ApprovalMessage bill={bill} via={via} />
    </section>
  );
}
