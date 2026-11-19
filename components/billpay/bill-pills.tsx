import { Pill, StatusDot, type PillTone } from "@/components/primitives/pill";
import { STATUS_LABEL } from "@/lib/data/bills";
import type { BillFlag, BillStatus, MissingItem } from "@/lib/types";

export const STATUS_TONE: Record<BillStatus, PillTone> = {
  draft: "neutral",
  "needs-approval": "warning",
  scheduled: "neutral",
  processing: "neutral",
  paid: "positive",
  "sent-back": "warning",
  failed: "negative",
  void: "neutral",
};

export const FLAG_LABEL: Record<BillFlag, string> = { "possible-duplicate": "Possible duplicate", "bank-details-changed": "Bank details changed" };
export const MISSING_LABEL: Record<MissingItem, string> = { "missing-po": "Missing PO", "missing-w9": "Missing W-9", "missing-receipt-of-goods": "Missing receipt of goods", "missing-coi": "Missing COI" };

export function BillStatusPill({ status }: { status: BillStatus }) {
  const tone = STATUS_TONE[status];
  return (
    <Pill tone={tone}>
      {(status === "scheduled" || status === "processing") && <StatusDot tone={status === "processing" ? "warning" : "neutral"} />}
      {STATUS_LABEL[status]}
    </Pill>
  );
}

export function BillIssuePills({ flags, missing }: { flags: BillFlag[]; missing: MissingItem[] }) {
  return (
    <>
      {flags.map((f) => (
        <Pill key={f} tone="negative">
          {FLAG_LABEL[f]}
        </Pill>
      ))}
      {missing.map((m) => (
        <Pill key={m} tone="warning">
          {MISSING_LABEL[m]}
        </Pill>
      ))}
    </>
  );
}
