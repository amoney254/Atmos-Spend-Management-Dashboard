"use client";

import { useCurrentUser } from "@/components/data/viewer-context";
import { useState } from "react";
import Link from "next/link";
import { FileQuestion, Lock } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { KpiNumber } from "@/components/primitives/kpi-number";
import { Modal } from "@/components/primitives/modal";
import { Field, Input, Select } from "@/components/primitives/input";
import { DatePicker } from "@/components/primitives/date-picker";
import { EmptyState } from "@/components/primitives/empty-state";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { formatDate, formatDateLong, money } from "@/lib/format";
import { addDays } from "@/lib/dates";
import { SEED_NOW, TODAY } from "@/lib/seed/now";
import { billPropertyLabel, outletName, vendorOf } from "@/lib/data/bills";
import { RETURN_CODES } from "@/lib/data/ledger";
import { actorName } from "@/lib/data/users";
import { DRAFT_FIELD_LABEL, draftCompleteness, missingRequiredFields } from "@/lib/data/drafts";
import { canApprove, cannotApproveReason } from "@/lib/logic/approvals";
import { canCancelBefore, earliestPayDate } from "@/lib/logic/business-days";
import { customSplitsValid } from "@/lib/logic/allocation";
import { approveInvoice } from "@/lib/stores/invoice-decisions";
import { cancelBillPayment, resubmitBill, retryBillPayment, setBillPayment, submitDraft, updateDraft, useBill, useBills, useVendors } from "@/lib/stores/billpay-store";
import { useFlexPaySummary, usePayCheck } from "@/lib/stores/derived";
import { flexPayRoomsForBill } from "@/lib/data/flexpay";
import { problemsFor, usePostingProblems, useSage } from "@/lib/stores/sage-store";
import { postingPeriodFor } from "@/lib/data/accounts";
import { Tooltip } from "@/components/primitives/tooltip";
import { useVirtualAccounts } from "@/lib/stores/payments-store";
import { payingAccountFor, virtualAccountLabel, virtualAccountShortLabel } from "@/lib/data/banking";
import { toast } from "@/lib/stores/toast-store";
import { useScopedHref } from "@/lib/stores/scope-store";
import type { Bill, DraftField, PaymentMethod, PaymentRail } from "@/lib/types";
import type { ISODate } from "@/lib/dates";
import { BillIssuePills, BillStatusPill } from "../bill-pills";
import { PaymentLines, SendBackModal, approvalToast } from "../bill-modals";
import { InvoiceCard } from "./invoice-card";
import { BillMatchStrip } from "./match-strip";
import { ChecksCard } from "./checks-card";
import { ActivityCard } from "./activity-card";
import { CodingCard } from "./coding-card";
import { PayWithCard } from "./pay-with-card";
import { ApprovalsCard } from "./approvals-card";
import { BillSummaryCard } from "../bill-summary";
import { CommentsThread } from "@/components/shared/comments-thread";

const RECEIVED: Record<Bill["receivedVia"], string> = { email: "Received by email", upload: "Uploaded", recurring: "Created from a recurring invoice", "vendor-portal": "Received from the vendor portal" };
const EDITABLE = new Set(["draft", "needs-approval", "sent-back"]);

export function BillDetailView({ billId }: { billId: string }) {
  const bill = useBill(billId);
  const bills = useBills();
  const vendors = useVendors();
  const backHref = useScopedHref(bill?.status === "draft" ? "/billpay/drafts" : "/billpay/approvals");

  if (!bill) {
    return (
      <PageBody>
        <PageHeader title="Invoice not found" back={{ href: backHref, label: "Invoices for Approval" }} />
        <EmptyState icon={FileQuestion} title="This invoice doesn't exist." description={`No invoice with id ${billId}.`} action={<Link href="/billpay/approvals" className="text-[0.8125rem] underline">Back to Invoices for Approval</Link>} />
      </PageBody>
    );
  }
  return <BillDetail bill={bill} bills={bills} vendors={vendors} backHref={backHref} />;
}

function BillDetail({ bill, bills, vendors, backHref }: { bill: Bill; bills: Bill[]; vendors: ReturnType<typeof useVendors>; backHref: string }) {
  const me = useCurrentUser();
  const vendor = vendorOf(bill, vendors);
  const { available, loans, byProperty } = useFlexPaySummary();
  const pay = usePayCheck(bill);
  const ownLoan = loans.find((l) => l.billId === bill.id && (l.status === "scheduled" || l.status === "active"));
  const [modal, setModal] = useState<null | "approve" | "send-back" | "cancel" | "retry">(null);
  const editable = EDITABLE.has(bill.status);
  const isDraft = bill.status === "draft";
  const duplicate = bill.duplicateOf ? bills.find((b) => b.id === bill.duplicateOf) : undefined;
  const outlet = outletName(bill);
  const meta = [bill.invoiceNumber || "No invoice number", billPropertyLabel(bill), outlet, `${RECEIVED[bill.receivedVia]} ${formatDate(bill.receivedAt)}`].filter(Boolean).join(" · ");
  const allocationValid = bill.allocation?.rule !== "custom" || customSplitsValid(bill.allocation.splits);
  const userCanApprove = canApprove(me, bill);
  const isFinal = bill.approvals.findIndex((s) => s.userId === me.id) === bill.approvals.length - 1;
  const reason = cannotApproveReason(me, bill, (id) => actorName(id));
  const postingProblems = usePostingProblems(bill);
  const blockers = [...postingProblems.map((p) => p.message), ...(allocationValid ? [] : ["Custom splits must total 100.00%."]), ...(pay?.check.problems ?? [])];

  function changePayment(method: PaymentMethod, payDate: ISODate, rail?: PaymentRail) {
    setBillPayment(bill.id, method, payDate, me.id, rail);
  }

  function confirmApprove() {
    // Checked again on Approve: Sage may have changed since the page loaded.
    const latest = problemsFor(bill);
    if (latest.length) {
      toast(`Not approved. ${latest[0].message}`);
      setModal(null);
      return;
    }
    const outcome = approveInvoice(bill.id, me.id);
    toast(approvalToast(outcome, vendor?.name ?? "the vendor"));
    setModal(null);
  }

  return (
    <PageBody>
      <PageHeader
        back={{ href: backHref, label: isDraft ? "Invoice Drafts" : "Invoices for Approval" }}
        title={vendor?.name ?? "Unknown vendor"}
        status={
          <span className="flex flex-wrap items-center gap-1.5">
            <BillStatusPill status={bill.status} />
            <BillIssuePills flags={bill.flags} missing={bill.missingItems} />
          </span>
        }
        subtitle={meta}
        right={
          <div className="text-right">
            <KpiNumber size="tile" exact>{money(bill.total)}</KpiNumber>
            <p className="mt-1 text-[max(11px,0.75rem)] text-text-tertiary">
              {bill.netTerms} · Due {formatDate(bill.dueDate)}
            </p>
          </div>
        }
      />

      {!isDraft && <BillMatchStrip bill={bill} vendor={vendor} />}
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[2] basis-[30rem] flex-col gap-4">
          {!isDraft && <BillSummaryCard bill={bill} bills={bills} vendorName={vendor?.name ?? "this vendor"} />}
          {isDraft ? <DraftFieldsCard bill={bill} /> : <InvoiceCard bill={bill} vendor={vendor} />}
          <ChecksCard bill={bill} vendor={vendor} duplicate={duplicate} />
          <ActivityCard billId={bill.id} history={bill.history} />
          <CommentsThread threadKey={`bill:${bill.id}`} />
        </div>
        <div className="flex min-w-0 flex-1 basis-[22.5rem] flex-col gap-4">
          <CodingCard key={`${bill.id}-${bill.allocation?.rule ?? "single"}`} bill={bill} editable={editable} />
          <PayWithCard bill={bill} vendor={vendor} available={available} ownOutstanding={ownLoan?.totalRepay ?? 0} propertyRooms={flexPayRoomsForBill(bill, byProperty, ownLoan)} editable={editable} method={bill.payment.method} payDate={bill.payment.payDate} onChange={changePayment} />
          {isDraft ? (
            <SubmitDraftCard bill={bill} />
          ) : (
            <ApprovalsCard steps={bill.approvals} needsRuleChange={bill.approvalRoutingIssue === "needs_rule_change"}>
              {bill.status === "needs-approval" && (
                <>
                  <Button onClick={() => setModal("send-back")}>Send back</Button>
                  {userCanApprove ? (
                    blockers.length > 0 ? (
                      <Tooltip title="Can't approve yet" label={blockers.join("\n")}>
                        <Button variant="primary" disabled aria-disabled="true">
                          {isFinal ? "Approve and schedule" : "Approve"}
                        </Button>
                      </Tooltip>
                    ) : (
                      <Button variant="primary" onClick={() => setModal("approve")}>
                        {isFinal ? "Approve and schedule" : "Approve"}
                      </Button>
                    )
                  ) : (
                    reason && <p className="w-full text-right text-[max(11px,0.75rem)] text-text-tertiary">{reason}</p>
                  )}
                </>
              )}
              {bill.status === "sent-back" && (
                <Button
                  variant="primary"
                  onClick={() => {
                    resubmitBill(bill.id, me.id);
                    toast("Resubmitted for approval.");
                  }}
                >
                  Resubmit for approval
                </Button>
              )}
              {bill.status === "scheduled" && canCancelBefore(bill.payment.payDate, SEED_NOW) && <Button onClick={() => setModal("cancel")}>Cancel payment</Button>}
            </ApprovalsCard>
          )}
          {(bill.status === "paid" || bill.status === "processing" || bill.status === "failed") && <PaymentCard bill={bill} onRetry={() => setModal("retry")} />}
          {bill.status === "sent-back" && bill.notes[0] && (
            <Card className="p-5">
              <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">Sent back</h2>
              <p className="mt-2 text-[0.8125rem] text-text-secondary">{bill.notes[0]}</p>
            </Card>
          )}
        </div>
      </div>

      <Modal
        open={modal === "approve"}
        onClose={() => setModal(null)}
        title={isFinal ? "Approve and schedule" : "Approve this invoice"}
        footer={
          <>
            <Button onClick={() => setModal(null)}>Cancel</Button>
            <Button variant="primary" onClick={confirmApprove} data-autofocus>
              {isFinal ? "Approve and schedule" : "Approve"}
            </Button>
          </>
        }
      >
        {!isFinal && <p className="mb-3">After you approve, the invoice goes to {actorName(bill.approvals[bill.approvals.findIndex((s) => s.userId === me.id) + 1]?.userId ?? "")}.</p>}
        <PaymentLines bills={[bill]} />
      </Modal>
      <SendBackModal open={modal === "send-back"} onClose={() => setModal(null)} bills={[bill]} />
      <Modal
        open={modal === "cancel"}
        onClose={() => setModal(null)}
        title="Cancel payment"
        footer={
          <>
            <Button onClick={() => setModal(null)}>Keep payment</Button>
            <Button
              variant="primary"
              onClick={() => {
                cancelBillPayment(bill.id, me.id);
                toast("Payment cancelled. The invoice is waiting for approval again.");
                setModal(null);
              }}
            >
              Cancel payment
            </Button>
          </>
        }
      >
        The {money(bill.total)} payment scheduled for {formatDateLong(bill.payment.payDate)} will not be sent. Payments can be cancelled until 3:00 PM ET on the pay date.
      </Modal>
      <RetryModal bill={bill} open={modal === "retry"} onClose={() => setModal(null)} />
    </PageBody>
  );
}

function PaymentCard({ bill, onRetry }: { bill: Bill; onRetry: () => void }) {
  const failed = bill.status === "failed";
  return (
    <Card className="p-5">
      <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] mb-3 text-text-primary">Payment</h2>
      <dl className="flex flex-col gap-1.5 text-[0.8125rem]">
        <Row label="Sent" value={formatDateLong(bill.payment.payDate)} />
        <Row label="Trace number" value={bill.payment.traceNumber ?? "—"} />
        {bill.status === "paid" && <Row label="Settled" value={formatDateLong(bill.payment.settledDate ?? bill.payment.vendorArrivalDate)} />}
        {bill.status === "processing" && <Row label="Vendor receives" value={formatDateLong(bill.payment.vendorArrivalDate)} />}
        {failed && bill.returnCode && <Row label="Return" value={`${bill.returnCode} · ${RETURN_CODES[bill.returnCode]}`} negative />}
      </dl>
      {failed && (
        <div className="mt-4 flex justify-end">
          <Button variant="primary" onClick={onRetry}>
            Retry payment
          </Button>
        </div>
      )}
    </Card>
  );
}

function Row({ label, value, negative }: { label: string; value: string; negative?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-text-secondary">{label}</dt>
      <dd className={negative ? "text-right text-negative" : "text-right tabular-nums text-text-primary"}>{value}</dd>
    </div>
  );
}

export function RetryModal({ bill, open, onClose }: { bill: Bill; open: boolean; onClose: () => void }) {
  const me = useCurrentUser();
  const accounts = useVirtualAccounts();
  const [date, setDate] = useState(earliestPayDate(SEED_NOW));
  const paying = payingAccountFor(bill, accounts);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Retry payment"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              retryBillPayment(bill.id, me.id, date, paying ? virtualAccountShortLabel(paying) : "the routed account");
              toast(`Payment rescheduled for ${formatDate(date)}.`);
              onClose();
            }}
          >
            Schedule retry
          </Button>
        </>
      }
    >
      {bill.returnCode && (
        <p className="mb-4 text-negative">
          Returned {bill.returnCode} · {RETURN_CODES[bill.returnCode]}
        </p>
      )}
      <div className="flex flex-col gap-4">
        <div>
          <p className="mb-1.5 text-[max(11px,0.75rem)] text-text-secondary">Pay date</p>
          <DatePicker label="Retry date" value={date} onChange={setDate} businessDaysOnly min={earliestPayDate(SEED_NOW)} />
        </div>
        <div>
          <p className="mb-1.5 text-[max(11px,0.75rem)] text-text-secondary">From account</p>
          <p className="flex items-center gap-1.5 text-[0.8125rem] text-text-primary">
            <Lock size="0.75rem" className="text-text-tertiary" aria-hidden />
            {paying ? virtualAccountLabel(paying) : "—"}
          </p>
          <p className="mt-0.5 text-[max(11px,0.75rem)] text-text-tertiary">Set by routing rules</p>
        </div>
      </div>
    </Modal>
  );
}

function DraftFieldsCard({ bill }: { bill: Bill }) {
  const vendors = useVendors();
  const sage = useSage();
  const missing = new Set(bill.draftMissing ?? []);
  const val = (f: DraftField, v: string | number | undefined) => (missing.has(f) ? "" : String(v ?? ""));
  return (
    <Card className="p-5">
      <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] mb-4 text-text-primary">Invoice details</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Vendor" htmlFor="draft-vendor">
          <Select id="draft-vendor" value={bill.vendorId ?? ""} onChange={(e) => updateDraft(bill.id, { vendorId: e.target.value || null, department: vendors.find((v) => v.id === e.target.value)?.category ?? bill.department }, ["vendor"])}>
            <option value="">Unknown vendor</option>
            {vendors
              .filter((v) => v.status === "active")
              .map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Invoice number" htmlFor="draft-invoice">
          <Input id="draft-invoice" value={val("invoiceNumber", bill.invoiceNumber)} onChange={(e) => updateDraft(bill.id, { invoiceNumber: e.target.value }, ["invoiceNumber"])} />
        </Field>
        <div>
          <p className="mb-1.5 text-[max(11px,0.75rem)] text-text-secondary">Invoice date</p>
          <DatePicker label="Invoice date" value={bill.invoiceDate} max={TODAY} onChange={(d) => updateDraft(bill.id, { invoiceDate: d, period: postingPeriodFor(d, sage.periods) }, ["invoiceDate"])} />
        </div>
        <div>
          <p className="mb-1.5 text-[max(11px,0.75rem)] text-text-secondary">Due date {missing.has("dueDate") && <span className="text-warning">· not captured</span>}</p>
          <DatePicker label="Due date" value={bill.dueDate} min={addDays(bill.invoiceDate, 0)} onChange={(d) => updateDraft(bill.id, { dueDate: d }, ["dueDate"])} />
        </div>
        <Field label="Total" htmlFor="draft-total">
          <Input id="draft-total" inputMode="decimal" value={bill.total > 0 ? String(bill.total) : ""} onChange={(e) => updateDraft(bill.id, { total: Math.round((Number(e.target.value.replace(/[^\d.]/g, "")) || 0) * 100) / 100 }, ["total", "subtotal", "lineItems"])} />
        </Field>
        <Field label="PO number" htmlFor="draft-po">
          <Input id="draft-po" value={val("poNumber", bill.poNumber)} onChange={(e) => updateDraft(bill.id, { poNumber: e.target.value || undefined }, ["poNumber"])} />
        </Field>
        <Field label="Description" htmlFor="draft-description" className="sm:col-span-2">
          <Input id="draft-description" value={val("description", bill.description)} onChange={(e) => updateDraft(bill.id, { description: e.target.value }, ["description"])} />
        </Field>
      </div>
    </Card>
  );
}

function SubmitDraftCard({ bill }: { bill: Bill }) {
  const me = useCurrentUser();
  const missing = missingRequiredFields(bill);
  const { complete, total } = draftCompleteness(bill);
  return (
    <Card className="p-5">
      <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">Submit for approval</h2>
      <p className="mt-1 text-[max(11px,0.75rem)] text-text-tertiary">
        {complete} of {total} fields
      </p>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={complete} aria-label="Fields complete">
        <div className="h-full rounded-full bg-text-primary" style={{ width: `${(complete / total) * 100}%` }} />
      </div>
      {missing.length > 0 ? (
        <p className="mt-3 text-[max(11px,0.75rem)] text-warning">Required: {missing.map((f) => DRAFT_FIELD_LABEL[f].toLowerCase()).join(", ")}</p>
      ) : (
        <p className="mt-3 text-[max(11px,0.75rem)] text-text-secondary">All required fields are in.</p>
      )}
      <div className="mt-4 flex justify-end">
        <Button
          variant="primary"
          disabled={missing.length > 0}
          onClick={() => {
            submitDraft(bill.id, me.id);
            toast("Submitted for approval.");
          }}
        >
          Submit for approval
        </Button>
      </div>
    </Card>
  );
}
