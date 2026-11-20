import Link from "next/link";
import { AlertTriangle, CheckCircle2, MinusCircle, XCircle } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { cn } from "@/lib/utils";
import { formatDate, formatMonth, money } from "@/lib/format";
import { actorName } from "@/lib/data/users";
import type { Bill, Vendor } from "@/lib/types";

type Tone = "positive" | "warning" | "negative" | "neutral";

const ICON: Record<Tone, typeof CheckCircle2> = { positive: CheckCircle2, warning: AlertTriangle, negative: XCircle, neutral: MinusCircle };
const TONE_CLASS: Record<Tone, string> = { positive: "text-positive", warning: "text-warning", negative: "text-negative", neutral: "text-text-tertiary" };

function Row({ label, tone, children }: { label: string; tone: Tone; children: React.ReactNode }) {
  const Icon = ICON[tone];
  return (
    <li className="flex items-start gap-3 border-t border-border py-3 first:border-t-0 first:pt-0">
      <Icon size="0.9375rem" strokeWidth={2} className={cn("mt-0.5 shrink-0", TONE_CLASS[tone])} aria-hidden />
      <div className="min-w-0">
        <p className="text-[max(11px,0.75rem)] text-text-tertiary">{label}</p>
        <p className={cn("text-[0.8125rem]", tone === "negative" ? "text-negative" : tone === "warning" ? "text-warning" : "text-text-primary")}>{children}</p>
      </div>
    </li>
  );
}

const GOODS = new Set(["5110", "5120", "5130", "5220", "5230", "5240", "6120", "6130", "1610"]);

export function ChecksCard({ bill, vendor, duplicate }: { bill: Bill; vendor: Vendor | undefined; duplicate: Bill | undefined }) {
  const { po, receiving, invoiceTotal } = bill.threeWayMatch;
  const goods = GOODS.has(bill.glAccount);
  const bankChanged = bill.flags.includes("bank-details-changed");
  const coi = vendor?.certificateOfInsurance;

  return (
    <Card className="p-5">
      <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] mb-4 text-text-primary">Checks</h2>
      <ul>
        {po ? (
          <Row label="Purchase order" tone="positive">
            {po.number} · raised by {actorName(po.raisedBy)} {formatDate(po.raisedAt)} · {money(po.amount)}
          </Row>
        ) : bill.missingItems.includes("missing-po") ? (
          <Row label="Purchase order" tone="warning">
            No PO on file
          </Row>
        ) : (
          <Row label="Purchase order" tone="neutral">
            No PO for this invoice
          </Row>
        )}
        {receiving ? (
          <Row label="Receiving log" tone={receiving.received === receiving.ordered ? "positive" : "warning"}>
            {receiving.received === receiving.ordered ? "Received in full" : "Partly received"} · {formatDate(receiving.date)} · {receiving.received} of {receiving.ordered} {receiving.unit}s
          </Row>
        ) : po && goods ? (
          <Row label="Receiving log" tone="warning">
            No receiving log for {po.number}
          </Row>
        ) : (
          <Row label="Receiving log" tone="neutral">
            {goods ? "No receiving log" : "Services invoice · no receiving log"}
          </Row>
        )}
        {po ? (
          <Row label="Invoice total vs PO" tone={Math.abs(invoiceTotal - po.amount) < 0.005 ? "positive" : "warning"}>
            {Math.abs(invoiceTotal - po.amount) < 0.005 ? `Matches ${po.number} · ${money(invoiceTotal)}` : `${money(invoiceTotal - po.amount)} ${invoiceTotal > po.amount ? "over" : "under"} ${po.number}`}
          </Row>
        ) : (
          <Row label="Invoice total vs PO" tone="neutral">
            No PO to compare · invoice {money(invoiceTotal)}
          </Row>
        )}
        {duplicate ? (
          <Row label="Duplicate check" tone="negative">
            Same vendor and total as{" "}
            <Link href={`/billpay/bills/${duplicate.id}`} className="underline underline-offset-2">
              {duplicate.invoiceNumber}
            </Link>
            , {duplicate.status === "paid" ? `paid ${formatDate(duplicate.payment.settledDate ?? duplicate.payment.payDate)}` : duplicate.status}
          </Row>
        ) : (
          <Row label="Duplicate check" tone="positive">
            No duplicate found
          </Row>
        )}
        {vendor ? (
          bankChanged ? (
            <Row label="Vendor bank details" tone="negative">
              Changed {formatDate(vendor.bank.lastChangedAt)} ·{" "}
              <Link href="/billpay/vendors/approvals" className="underline underline-offset-2">
                pending vendor approval
              </Link>
            </Row>
          ) : (
            <Row label="Vendor bank details" tone="positive">
              Unchanged since {formatMonth(vendor.bank.lastChangedAt)}
            </Row>
          )
        ) : (
          <Row label="Vendor bank details" tone="neutral">
            Vendor not identified yet
          </Row>
        )}
        <Row label="W-9" tone={!vendor ? "neutral" : vendor.w9 === "on-file" ? "positive" : "warning"}>
          {!vendor ? "—" : vendor.w9 === "on-file" ? "On file" : vendor.w9 === "expired" ? "Expired" : "Missing"}
        </Row>
        <Row label="Certificate of insurance" tone={!coi ? "neutral" : coi.status === "on-file" ? "positive" : "warning"}>
          {!coi ? "—" : coi.status === "on-file" ? `On file · expires ${formatMonth(coi.expiresAt!)}` : coi.status === "expired" ? `Expired ${coi.expiresAt ? formatMonth(coi.expiresAt) : ""}` : "Missing"}
        </Row>
      </ul>
    </Card>
  );
}
