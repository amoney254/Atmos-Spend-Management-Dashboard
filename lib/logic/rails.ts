import type { BillPayment, PaymentRail } from "@/lib/types";
import type { ISODate } from "@/lib/dates";
import { RAIL_ARRIVAL_BUSINESS_DAYS } from "@/lib/config/banking";
import { achArrivalDate, addBusinessDays } from "./business-days";

// How a bill is paid. Four choices: ACH, Wire, Check and FlexPay. The first
// three each offer two rails; FlexPay offers its 30 and 60 day terms. Every
// rail pays from the bill's routed virtual account, so routing, cash out and
// journal entries treat them alike (method "ach"); only the label and the
// vendor's arrival date differ.

export type PayGroup = "ach" | "wire" | "check" | "flexpay";

export const RAIL_LABEL: Record<PaymentRail, string> = {
  "ach-standard": "Standard ACH",
  "ach-same-day": "Same-day ACH",
  "wire-domestic": "Domestic wire",
  "wire-international": "International wire",
  echeck: "e-Check",
  "paper-check": "Paper check",
};

export const PAY_GROUPS: { id: PayGroup; label: string; description: string; rails?: [PaymentRail, PaymentRail] }[] = [
  { id: "ach", label: "ACH", description: "Standard or same-day", rails: ["ach-standard", "ach-same-day"] },
  { id: "wire", label: "Wire", description: "Domestic or international", rails: ["wire-domestic", "wire-international"] },
  { id: "check", label: "Check", description: "e-Check or paper check", rails: ["echeck", "paper-check"] },
  { id: "flexpay", label: "FlexPay", description: "Pay the vendor now, repay in 30 or 60 days" },
];

export function railOf(payment: Pick<BillPayment, "method" | "rail">): PaymentRail | null {
  return payment.method === "ach" ? (payment.rail ?? "ach-standard") : null;
}

export function groupOf(payment: Pick<BillPayment, "method" | "rail">): PayGroup {
  const rail = railOf(payment);
  if (!rail) return "flexpay";
  return rail.startsWith("wire") ? "wire" : rail === "echeck" || rail === "paper-check" ? "check" : "ach";
}

/** "Same-day ACH", "Paper check", "FlexPay 30". Standard ACH stays "ACH", as before. */
export function paymentLabel(payment: Pick<BillPayment, "method" | "rail">): string {
  const rail = railOf(payment);
  if (!rail) return payment.method === "flexpay30" ? "FlexPay 30" : "FlexPay 60";
  return rail === "ach-standard" ? "ACH" : RAIL_LABEL[rail];
}

/** When the vendor has the money for a payment sent on `payDate`. */
export function railArrivalDate(rail: PaymentRail | null, payDate: ISODate): ISODate {
  if (!rail || rail === "ach-standard") return achArrivalDate(payDate);
  const days = RAIL_ARRIVAL_BUSINESS_DAYS[rail];
  return days === 0 ? payDate : addBusinessDays(payDate, days);
}
