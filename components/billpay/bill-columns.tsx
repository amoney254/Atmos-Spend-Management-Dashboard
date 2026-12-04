"use client";

import { paymentLabel } from "@/lib/logic/rails";
import type { Column } from "@/components/primitives/table";
import { Avatar } from "@/components/primitives/avatar";
import { Tooltip } from "@/components/primitives/tooltip";
import { cn } from "@/lib/utils";
import { formatDate, formatDueRelative, money, formatPercent } from "@/lib/format";
import { billPropertyLabel, isOverdue, vendorOf } from "@/lib/data/bills";
import { propertyName } from "@/lib/data/properties";
import { DEPARTMENT_LABEL } from "@/lib/config/usali";
import { TODAY } from "@/lib/seed/now";
import type { Bill, Vendor } from "@/lib/types";
import { routedAccountShortLabel } from "@/lib/logic/routing";
import { ApprovalStack } from "./approval-stack";
import { BillIssueText, BillStatusPill } from "./bill-pills";

export function VendorCell({ vendor, sub }: { vendor: Vendor | undefined; sub: string }) {
  return (
    <span className="flex min-w-[10.625rem] max-w-[14.375rem] items-center gap-2.5">
      <Avatar name={vendor?.name ?? "Unknown vendor"} initials={vendor?.initials ?? "?"} />
      <span className="min-w-0">
        <span className="block truncate text-[0.8125rem] text-text-primary">{vendor?.name ?? "Unknown vendor"}</span>
        <span className="block text-[0.8125rem] text-text-tertiary">{sub || "—"}</span>
      </span>
    </span>
  );
}

export function PropertyCell({ bill }: { bill: Bill }) {
  if (bill.propertyCode) return <span className="block min-w-[6.875rem] text-[0.8125rem] text-text-primary">{propertyName(bill.propertyCode).replace("Hotelify ", "")}</span>;
  if (!bill.allocation) return <span className="text-[0.8125rem] text-text-tertiary">—</span>;
  const label = bill.allocation.splits.map((s) => `${propertyName(s.propertyCode)} · ${formatPercent(s.percent, 2)} · ${money(s.amount)}`).join("\n");
  return (
    <Tooltip label={label} title="Allocation">
      <span className="whitespace-nowrap text-[0.8125rem] text-text-primary underline decoration-dotted underline-offset-4">{billPropertyLabel(bill)}</span>
    </Tooltip>
  );
}

export function DueCell({ bill }: { bill: Bill }) {
  const overdue = isOverdue(bill);
  return (
    <span className="block whitespace-nowrap">
      <span className={cn("block text-[0.8125rem]", overdue ? "text-accent-ink" : "text-text-primary")}>{formatDate(bill.dueDate)}</span>
      <span className="block text-[0.8125rem] text-text-tertiary">{formatDueRelative(bill.dueDate, TODAY)}</span>
    </span>
  );
}

export function PayWithCell({ bill }: { bill: Bill }) {
  return (
    <span className="block whitespace-nowrap">
      <span className="flex items-baseline gap-2 text-[0.8125rem] text-text-primary">
        {paymentLabel(bill.payment)}
        {bill.payment.flexpay && <span className="text-[0.8125rem] text-text-tertiary">Fee {money(bill.payment.flexpay.fee)}</span>}
      </span>
      <span className="block text-[0.8125rem] text-text-tertiary">{routedAccountShortLabel(bill)}</span>
    </span>
  );
}

export function billColumns(vendors: Vendor[], approvalOnly = false): Column<Bill>[] {
  return [
    { key: "vendor", header: "Vendor", render: (b) => <VendorCell vendor={vendorOf(b, vendors)} sub={b.invoiceNumber} />, sortValue: (b) => vendorOf(b, vendors)?.name ?? "" },
    { key: "property", header: "Property", render: (b) => <PropertyCell bill={b} />, sortValue: (b) => billPropertyLabel(b) },
    {
      key: "department",
      header: "Department",
      render: (b) => (
        <span className="block min-w-[6.875rem] max-w-[9.375rem]">
          <span className="block truncate text-[0.8125rem] text-text-primary" title={DEPARTMENT_LABEL[b.department]}>{DEPARTMENT_LABEL[b.department]}</span>
          <span className="block text-[0.8125rem] text-text-tertiary">GL {b.glAccount || "—"}</span>
        </span>
      ),
      sortValue: (b) => b.glAccount,
    },
    { key: "amount", header: "Amount", align: "right", render: (b) => <span className="whitespace-nowrap">{money(b.total)}</span>, sortValue: (b) => b.total },
    { key: "due", header: "Due", render: (b) => <DueCell bill={b} />, sortValue: (b) => b.dueDate },
    { key: "method", header: "Pay with", render: (b) => <PayWithCell bill={b} />, sortValue: (b) => b.payment.method },
    { key: "approval", header: "Approval", render: (b) => <ApprovalStack steps={b.approvals} /> },
    {
      key: "status",
      header: approvalOnly ? "Issues" : "Status",
      render: (b) => (
        <span className="flex min-w-[8.125rem] max-w-[16.25rem] items-center gap-2 whitespace-nowrap">
          {(!approvalOnly || b.status !== "needs-approval") && <BillStatusPill status={b.status} />}
          {approvalOnly && b.status === "needs-approval" && !b.flags.length && !b.missingItems.length && <span className="text-text-tertiary">—</span>}
          <BillIssueText flags={b.flags} missing={b.missingItems} />
        </span>
      ),
      sortValue: (b) => b.status,
    },
  ];
}
