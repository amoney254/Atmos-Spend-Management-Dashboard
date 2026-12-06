"use client";

import { LAUNCH_FEATURES } from "@/lib/launch-scope";

import { Lock } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Tooltip } from "@/components/primitives/tooltip";
import { RadioCard } from "@/components/primitives/radio";
import { DatePicker } from "@/components/primitives/date-picker";
import { FLEXPAY_RATES } from "@/lib/config/credit";
import { diffDays } from "@/lib/dates";
import { formatDate, formatDateLong, formatPercent, money } from "@/lib/format";
import { METHOD_LABEL } from "@/lib/data/bills";
import { earliestPayDate } from "@/lib/logic/business-days";
import { PAY_GROUPS, RAIL_LABEL, groupOf, paymentLabel, railArrivalDate, railOf, type PayGroup } from "@/lib/logic/rails";
import { computeFlexPay, flexPayAvailability, termOf } from "@/lib/logic/flexpay";
import { SEED_NOW } from "@/lib/seed/now";
import { usePayCheck } from "@/lib/stores/derived";
import { virtualAccountLabel } from "@/lib/data/banking";
import { routingRuleFor } from "@/lib/logic/routing";
import { formatCurrency } from "@/lib/format";
import type { PropertyFlexPayRoom } from "@/lib/logic/flexpay";
import type { Bill, PaymentMethod, PaymentRail, Vendor } from "@/lib/types";
import type { ISODate } from "@/lib/dates";

export function PaymentSummary({ bill, method, payDate }: { bill: Bill; method: PaymentMethod; payDate: ISODate }) {
  const pay = usePayCheck(bill);
  const term = termOf(method);
  const quote = term ? computeFlexPay(bill.total, term, payDate) : null;
  const arrival = railArrivalDate(railOf({ method, rail: bill.payment.rail }), payDate);
  const lateBy = diffDays(bill.dueDate, arrival);
  const rows: [string, string][] = [
    [quote ? "ΛTMOS pays the vendor" : `Sent by ${paymentLabel({ method, rail: bill.payment.rail })}`, formatDateLong(payDate)],
    ["Vendor receives", formatDateLong(arrival)],
    ["Invoice amount", money(bill.total)],
    ...(quote ? [["FlexPay fee", money(quote.fee)] as [string, string]] : []),
  ];
  return (
    <div className="rounded-[1rem] bg-surface-2 p-4">
      <dl className="flex flex-col gap-1.5 text-[0.8125rem]">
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
        <p className="mt-3 text-[max(11px,0.75rem)] text-warning">
          Vendor receives this {lateBy} {lateBy === 1 ? "day" : "days"} after the due date.
        </p>
      )}
    </div>
  );
}

/**
 * Pay with: four choices, ACH, Wire, Check and FlexPay. Picking one shows its
 * two options underneath (standard or same-day ACH, domestic or international
 * wire, e-Check or paper check, FlexPay 30 or 60). FlexPay numbers come from
 * computeFlexPay; arrival dates from railArrivalDate.
 */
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
  onChange: (method: PaymentMethod, payDate: ISODate, rail?: PaymentRail) => void;
}) {
  const current = { method, rail: bill.payment.rail };
  const group = groupOf(current);
  const rail = railOf(current);
  const flexAvailability = flexPayAvailability(bill, vendor ?? null, available, ownOutstanding, propertyRooms);
  const groups = (editable ? PAY_GROUPS : PAY_GROUPS.filter((g) => g.id === group)).filter((g) => LAUNCH_FEATURES.flexPay || g.id !== "flexpay");

  function pickGroup(id: PayGroup) {
    if (id === group || (!LAUNCH_FEATURES.flexPay && id === "flexpay")) return;
    if (id === "flexpay") onChange("flexpay30", payDate);
    else onChange("ach", payDate, PAY_GROUPS.find((g) => g.id === id)!.rails![0]);
  }

  return (
    <Card className="p-5">
      <h2 className="mb-4 text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">Pay with</h2>
      {!LAUNCH_FEATURES.flexPay && group === "flexpay" && <p className="mb-3 text-[0.8125rem] text-text-secondary">Historical FlexPay record. New financing is unavailable at launch.</p>}
      <fieldset className="flex flex-col gap-2" disabled={!editable}>
        <legend className="sr-only">Pay with</legend>
        {groups.map((g) => {
          const isFlex = g.id === "flexpay";
          const groupDisabled = !editable || (isFlex && !flexAvailability.available);
          return (
            <div key={g.id} className="flex flex-col gap-2">
              <RadioCard
                name={`pay-group-${bill.id}`}
                value={g.id}
                ariaLabel={g.label}
                checked={group === g.id}
                onChange={(v) => pickGroup(v as PayGroup)}
                title={g.label}
                description={g.description}
                disabled={groupDisabled}
                disabledReason={isFlex && !flexAvailability.available ? flexAvailability.reason : undefined}
              />
              {group === g.id && (
                <div role="radiogroup" aria-label={`${g.label} options`} className="ml-7 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {isFlex
                    ? (["flexpay30", "flexpay60"] as PaymentMethod[]).map((m) => {
                        const quote = computeFlexPay(bill.total, termOf(m)!, payDate);
                        return (
                          <RadioCard
                            key={m}
                            compact
                            name={`pay-option-${bill.id}`}
                            value={m}
                            ariaLabel={METHOD_LABEL[m]}
                            checked={method === m}
                            onChange={(v) => onChange(v as PaymentMethod, payDate)}
                            title={METHOD_LABEL[m]}
                            description={`${formatPercent(FLEXPAY_RATES[quote.term] * 100, 2)} fee · you repay ${formatDate(quote.repayDate)}`}
                            right={money(quote.fee)}
                            disabled={!editable || !flexAvailability.available}
                          />
                        );
                      })
                    : g.rails!.map((r) => (
                        <RadioCard
                          key={r}
                          compact
                          name={`pay-option-${bill.id}`}
                          value={r}
                          ariaLabel={RAIL_LABEL[r]}
                          checked={rail === r}
                          onChange={(v) => onChange("ach", payDate, v as PaymentRail)}
                          title={RAIL_LABEL[r]}
                          description={`${r === "ach-standard" ? "No fee · " : ""}vendor receives ${formatDate(railArrivalDate(r, payDate))}`}
                          disabled={!editable}
                        />
                      ))}
                </div>
              )}
            </div>
          );
        })}
      </fieldset>
      <PaysFrom bill={bill} />
      <div className="mt-4">
        <p className="mb-1.5 text-[max(11px,0.75rem)] text-text-secondary" aria-hidden>
          Pay date
        </p>
        {editable ? (
          <DatePicker label="Pay date" value={payDate} onChange={(d) => onChange(method, d, bill.payment.rail)} businessDaysOnly min={earliestPayDate(SEED_NOW)} />
        ) : (
          <p id={`pay-date-${bill.id}`} className="text-[0.8125rem] tabular-nums text-text-primary">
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
      <p className="mb-1.5 text-[max(11px,0.75rem)] text-text-secondary">{bill.payment.flexpay ? "Repays from" : "Pays from"}</p>
      <Tooltip title="Set by routing rules" label={rule.text}>
        <span className="inline-flex items-center gap-1.5 text-[0.8125rem] text-text-primary" tabIndex={0}>
          <Lock size="0.75rem" className="shrink-0 text-text-tertiary" aria-label="Set by routing rules" />
          {virtualAccountLabel(account)}
        </span>
      </Tooltip>
      <p className="mt-0.5 text-[max(11px,0.75rem)] text-text-tertiary">
        Available {formatCurrency(account.availableBalance)}
        {limit !== null && ` · limit ${formatCurrency(limit)} per payment`}
      </p>
      {check.problems.map((p) => (
        <p key={p} className="mt-1 text-[max(11px,0.75rem)] text-negative">
          {p}
        </p>
      ))}
    </div>
  );
}
