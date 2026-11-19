"use client";

import { Lock } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Tooltip } from "@/components/primitives/tooltip";
import { RadioCard } from "@/components/primitives/radio";
import { DatePicker } from "@/components/primitives/date-picker";
import { FLEXPAY_RATES } from "@/lib/config/credit";
import { diffDays } from "@/lib/dates";
import { formatDate, formatDateLong, formatPercent, money } from "@/lib/format";
import { METHOD_LABEL } from "@/lib/data/bills";
import { achArrivalDate, earliestPayDate } from "@/lib/logic/business-days";
import { computeFlexPay, flexPayAvailability, termOf } from "@/lib/logic/flexpay";
import { SEED_NOW } from "@/lib/seed/now";
import { usePayCheck } from "@/lib/stores/derived";
import { virtualAccountLabel } from "@/lib/data/banking";
import { routingRuleFor } from "@/lib/logic/routing";
import { formatCurrency } from "@/lib/format";
import type { PropertyFlexPayRoom } from "@/lib/logic/flexpay";
import type { Bill, PaymentMethod, Vendor } from "@/lib/types";
import type { ISODate } from "@/lib/dates";

const METHODS: PaymentMethod[] = ["ach", "flexpay30", "flexpay60"];

export function PaymentSummary({ bill, method, payDate }: { bill: Bill; method: PaymentMethod; payDate: ISODate }) {
  const pay = usePayCheck(bill);
  const term = termOf(method);
  const quote = term ? computeFlexPay(bill.total, term, payDate) : null;
  const arrival = achArrivalDate(payDate);
  const lateBy = diffDays(bill.dueDate, arrival);
  const rows: [string, string][] = [
    [quote ? "Atmos pays the vendor" : "Vendor paid", formatDateLong(payDate)],
    ["Vendor receives", formatDateLong(arrival)],
    ["Bill amount", money(bill.total)],
    ["FlexPay fee", money(quote?.fee ?? 0)],
  ];
  return (
    <div className="rounded-lg bg-surface-2 p-4">
      <dl className="flex flex-col gap-1.5 text-[13px]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4">
            <dt className="text-text-secondary">{k}</dt>
            <dd className="tabular-nums text-text-primary">{v}</dd>
          </div>
        ))}
        <div className="mt-1 flex justify-between gap-4 border-t border-border pt-2">
          {quote ? (
            <>
              <dt className="text-text-secondary">You repay</dt>
              <dd className="text-right tabular-nums text-text-primary">
                {money(quote.totalRepay)} · {formatDateLong(quote.repayDate)}
              </dd>
            </>
          ) : (
            <>
              <dt className="text-text-secondary">Paid from</dt>
              <dd className="text-right text-text-primary">{pay ? virtualAccountLabel(pay.account) : "—"}</dd>
            </>
          )}
        </div>
        {pay && (
          <div className="flex justify-between gap-4">
            <dt className="text-text-secondary">Balance after payment</dt>
            <dd className={pay.check.projectedAvailable - pay.amount < 0 ? "tabular-nums text-negative" : "tabular-nums text-text-primary"}>{money(pay.check.projectedAvailable - pay.amount)}</dd>
          </div>
        )}
      </dl>
      {lateBy > 0 && (
        <p className="mt-3 text-[12px] text-warning">
          Vendor receives this {lateBy} {lateBy === 1 ? "day" : "days"} after the due date.
        </p>
      )}
    </div>
  );
}

/** Pay with: ACH, FlexPay 30 or FlexPay 60. Every number comes from computeFlexPay. */
export function PayWithCard({
  bill,
  vendor,
  available,
  ownOutstanding,
  propertyRooms = [],
  editable,
  method,
  payDate,
  onChange,
}: {
  bill: Bill;
  vendor: Vendor | undefined;
  available: number;
  ownOutstanding: number;
  propertyRooms?: PropertyFlexPayRoom[];
  editable: boolean;
  method: PaymentMethod;
  payDate: ISODate;
  onChange: (method: PaymentMethod, payDate: ISODate) => void;
}) {
  const shown = editable ? METHODS : [method];
  return (
    <Card className="p-5">
      <h2 className="text-[17px] font-semibold tracking-[-0.01em] mb-4 text-text-primary">Pay with</h2>
      <fieldset className="flex flex-col gap-2" disabled={!editable}>
        <legend className="sr-only">Pay with</legend>
        {shown.map((m) => {
          const term = termOf(m);
          const quote = term ? computeFlexPay(bill.total, term, payDate) : null;
          const availability = term ? flexPayAvailability(bill, vendor ?? null, available, ownOutstanding, propertyRooms) : { available: true as const };
          const description = quote
            ? `${formatPercent(FLEXPAY_RATES[quote.term] * 100, 2)} fee · you repay ${formatDate(quote.repayDate)}`
            : `No fee · vendor receives ${formatDate(achArrivalDate(payDate))}`;
          return (
            <RadioCard
              key={m}
              name={`pay-with-${bill.id}`}
              value={m}
              checked={method === m}
              onChange={(v) => onChange(v as PaymentMethod, payDate)}
              title={METHOD_LABEL[m]}
              description={description}
              right={money(quote?.fee ?? 0)}
              disabled={!editable || !availability.available}
              disabledReason={availability.available ? undefined : availability.reason}
            />
          );
        })}
      </fieldset>
      <PaysFrom bill={bill} />
      <div className="mt-4">
        <p className="mb-1.5 text-[12px] text-text-secondary" aria-hidden>
          Pay date
        </p>
        {editable ? (
          <DatePicker label="Pay date" value={payDate} onChange={(d) => onChange(method, d)} businessDaysOnly min={earliestPayDate(SEED_NOW)} />
        ) : (
          <p id={`pay-date-${bill.id}`} className="text-[13px] tabular-nums text-text-primary">
            {formatDateLong(payDate)}
          </p>
        )}
      </div>
      <div className="mt-4">
        <PaymentSummary bill={bill} method={method} payDate={payDate} />
      </div>
    </Card>
  );
}

/** The virtual account the bill pays from. Set by routing rules; read-only when only one account is allowed. */
export function PaysFrom({ bill }: { bill: Bill }) {
  const pay = usePayCheck(bill);
  if (!pay) return null;
  const { account, check } = pay;
  const rule = routingRuleFor(bill);
  const limit = account.limits.perPayment;
  return (
    <div className="mt-4" data-testid="pays-from">
      <p className="mb-1.5 text-[12px] text-text-secondary">{bill.payment.flexpay ? "Repays from" : "Pays from"}</p>
      <Tooltip title="Set by routing rules" label={rule.text}>
        <span className="inline-flex items-center gap-1.5 text-[13px] text-text-primary" tabIndex={0}>
          <Lock size={12} className="shrink-0 text-text-tertiary" aria-label="Set by routing rules" />
          {virtualAccountLabel(account)}
        </span>
      </Tooltip>
      <p className="mt-0.5 text-[12px] text-text-tertiary">
        Available {formatCurrency(account.availableBalance)}
        {limit !== null && ` · limit ${formatCurrency(limit)} per payment`}
      </p>
      {check.problems.map((p) => (
        <p key={p} className="mt-1 text-[12px] text-negative">
          {p}
        </p>
      ))}
    </div>
  );
}
