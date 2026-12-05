"use client";

import { paymentLabel } from "@/lib/logic/rails";
import { ArrowRight, Landmark, Receipt } from "lucide-react";
import { Card, CardLabel } from "@/components/primitives/card";
import { Avatar } from "@/components/primitives/avatar";
import { formatDate, money } from "@/lib/format";
import { virtualAccountShortLabel } from "@/lib/data/banking";
import { usePayCheck } from "@/lib/stores/derived";
import type { Bill, Vendor } from "@/lib/types";

/**
 * The bill at a glance: the invoice on the left and how it is paid on the
 * right, two cards joined by a round orange connector. Facts only.
 */
export function BillMatchStrip({ bill, vendor }: { bill: Bill; vendor: Vendor | undefined }) {
  const pay = usePayCheck(bill);
  const fp = bill.payment.flexpay;
  return (
    <div className="relative grid grid-cols-1 gap-4 md:grid-cols-2">
      <Card className="flex items-center gap-4">
        <Avatar name={vendor?.name ?? "Vendor"} size="lg" />
        <div className="min-w-0">
          <CardLabel className="flex items-center gap-1.5">
            <Receipt size="0.8125rem" aria-hidden /> Invoice {bill.invoiceNumber}
          </CardLabel>
          <p className="mt-1 text-[1.5rem] font-semibold tabular-nums tracking-[-0.015em] text-text-primary">{money(bill.total)}</p>
          <p className="text-[0.8125rem] text-text-tertiary">
            Dated {formatDate(bill.invoiceDate)} · {bill.netTerms} · due {formatDate(bill.dueDate)}
          </p>
        </div>
      </Card>
      <span className="absolute left-1/2 top-1/2 z-10 hidden h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-accent text-white shadow-[0_0_0_0.375rem_var(--color-bg)] md:flex" aria-hidden>
        <ArrowRight size="1rem" strokeWidth={2} />
      </span>
      <Card className="flex items-center gap-4 md:pl-10">
        <Avatar name={pay ? virtualAccountShortLabel(pay.account) : "Account"} icon={Landmark} size="lg" />
        <div className="min-w-0">
          <CardLabel>Pay with {paymentLabel(bill.payment)}</CardLabel>
          <p className="mt-1 text-[1.5rem] font-semibold tabular-nums tracking-[-0.015em] text-text-primary">{formatDate(bill.payment.payDate)}</p>
          <p className="truncate text-[0.8125rem] text-text-tertiary">
            {pay ? `From ${virtualAccountShortLabel(pay.account)}` : "No paying account"}
            {fp ? ` · repay ${money(fp.totalRepay)} on ${formatDate(fp.repayDate)}` : ""}
          </p>
        </div>
      </Card>
    </div>
  );
}
