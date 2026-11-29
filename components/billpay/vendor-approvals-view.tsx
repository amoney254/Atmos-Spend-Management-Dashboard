"use client";

import { useCurrentUser } from "@/components/data/viewer-context";
import { useMemo, useState } from "react";
import { UserCheck } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { DataTable, type Column } from "@/components/primitives/table";
import { Drawer } from "@/components/primitives/drawer";
import { Toggle } from "@/components/primitives/toggle";
import { Field, Textarea } from "@/components/primitives/input";
import { Pill } from "@/components/primitives/pill";
import { EmptyState } from "@/components/primitives/empty-state";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { PageTabs } from "@/components/shared/page-tabs";
import { useQueryState } from "@/hooks/use-query-state";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { cn } from "@/lib/utils";
import { formatTimestamp, money } from "@/lib/format";
import { UNPAID_STATUSES, sum } from "@/lib/data/bills";
import { actorName } from "@/lib/data/users";
import { approveVendorRequest, rejectVendorRequest, setRequestChecks, useBills, useVendorRequests, useVendors } from "@/lib/stores/billpay-store";
import { toast } from "@/lib/stores/toast-store";
import type { VendorRequest, VendorRequestType } from "@/lib/types";
import { VendorCell } from "./bill-columns";

const TYPE_LABEL: Record<VendorRequestType, string> = { "new-vendor": "New vendor", "bank-details-changed": "Bank details changed", "details-updated": "Details updated" };

export function VendorApprovalsView() {
  const loading = useSimulatedLoading();
  const requests = useVendorRequests();
  const vendors = useVendors();
  const bills = useBills();
  const [tab, setTab] = useQueryState<"pending" | "decided">("tab", "pending", ["pending", "decided"]);
  const [openId, setOpenId] = useState<string | null>(null);
  const affected = (r: VendorRequest) => bills.filter((b) => b.vendorId === r.vendorId && (UNPAID_STATUSES.includes(b.status) || b.status === "draft"));
  const rows = useMemo(() => requests.filter((r) => (tab === "pending" ? r.status === "pending" : r.status !== "pending")), [requests, tab]);
  const open = requests.find((r) => r.id === openId) ?? null;

  const columns: Column<VendorRequest>[] = [
    { key: "type", header: "Type", render: (r) => <Pill tone={r.type === "bank-details-changed" ? "negative" : "warning"}>{TYPE_LABEL[r.type]}</Pill> },
    { key: "vendor", header: "Vendor", render: (r) => <VendorCell vendor={vendors.find((v) => v.id === r.vendorId)} sub={r.id} /> },
    { key: "by", header: "Requested by", render: (r) => (r.requestedBy.startsWith("u-") ? actorName(r.requestedBy) : r.requestedBy) },
    { key: "at", header: "Requested", render: (r) => <span className="whitespace-nowrap">{formatTimestamp(r.requestedAt)}</span>, sortValue: (r) => r.requestedAt },
    {
      key: "bills",
      header: "Affected open invoices",
      align: "right",
      render: (r) => {
        const a = affected(r);
        return a.length ? `${a.length} · ${money(sum(a.map((b) => b.total)))}` : "None";
      },
    },
    ...(tab === "decided" ? [{ key: "status", header: "Decision", render: (r: VendorRequest) => <Pill tone={r.status === "approved" ? "positive" : "negative"}>{r.status === "approved" ? "Approved" : "Rejected"}</Pill> }] : []),
  ];

  return (
    <PageBody>
      <PageHeader title="Vendors for Approval" subtitle="New vendors and bank detail changes wait here until someone verifies them." />
      <PageTabs
        tabs={[
          { id: "pending", label: "Pending", count: requests.filter((r) => r.status === "pending").length },
          { id: "decided", label: "Decided", count: requests.filter((r) => r.status !== "pending").length },
        ]}
        active={tab}
        onChange={setTab}
      />
      {!loading && rows.length === 0 ? (
        <EmptyState icon={UserCheck} title={tab === "pending" ? "No vendor requests to review." : "No decisions yet."} />
      ) : (
        <Card className="p-0">
          <SectionHeader title={tab === "pending" ? "Pending requests" : "Decided requests"} description={`${rows.length} requests`} />
          <div className="mt-4">
            <DataTable ariaLabel="Vendor requests" columns={columns} data={rows} rowKey={(r) => r.id} loading={loading} initialSortKey="at" onRowClick={(r) => setOpenId(r.id)} />
          </div>
        </Card>
      )}
      <Drawer open={!!open} onClose={() => setOpenId(null)} title={open ? `${TYPE_LABEL[open.type]} · ${vendors.find((v) => v.id === open.vendorId)?.name}` : ""} subtitle={open ? `Requested ${formatTimestamp(open.requestedAt)}` : undefined}>
        {open && <RequestReview key={open.id} request={open} affectedCount={affected(open).length} onClose={() => setOpenId(null)} />}
      </Drawer>
    </PageBody>
  );
}

function RequestReview({ request, affectedCount, onClose }: { request: VendorRequest; affectedCount: number; onClose: () => void }) {
  const me = useCurrentUser();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const pending = request.status === "pending";
  return (
    <div className="flex flex-col gap-5">
      <div className="overflow-hidden rounded-lg border border-border">
        <table className="w-full text-[max(11px,0.75rem)]">
          <thead className="bg-surface-1">
            <tr className="text-left text-[max(11px,0.75rem)] font-normal text-text-tertiary">
              <th scope="col" className="px-3 py-2 font-medium">Field</th>
              <th scope="col" className="px-3 py-2 font-medium">Current</th>
              <th scope="col" className="px-3 py-2 font-medium">Requested</th>
            </tr>
          </thead>
          <tbody>
            {request.changes.map((c) => {
              const changed = c.current !== c.requested;
              return (
                <tr key={c.field} className={cn("border-t border-border", changed && "bg-warning/10")}>
                  <th scope="row" className="px-3 py-2 text-left font-normal text-text-secondary">{c.field}</th>
                  <td className="px-3 py-2 tabular-nums text-text-primary">{c.current}</td>
                  <td className="px-3 py-2 tabular-nums text-text-primary">{c.requested}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {affectedCount > 0 && <p className="text-[max(11px,0.75rem)] text-text-secondary">{affectedCount} open {affectedCount === 1 ? "invoice is" : "invoices are"} flagged until this is decided.</p>}
      <div className="flex flex-col gap-3 rounded-lg bg-surface-2 p-4">
        <p className="text-[max(11px,0.75rem)] text-text-tertiary">Verification</p>
        <label className="flex items-center justify-between gap-3 text-[0.8125rem] text-text-primary">
          Micro-deposit verified
          <Toggle checked={request.microDepositVerified} label="Micro-deposit verified" disabled={!pending} onChange={(on) => setRequestChecks(request.id, { microDepositVerified: on })} />
        </label>
        <label className="flex items-center justify-between gap-3 text-[0.8125rem] text-text-primary">
          Callback to vendor&apos;s known phone number recorded
          <Toggle checked={request.callbackRecorded} label="Callback recorded" disabled={!pending} onChange={(on) => setRequestChecks(request.id, { callbackRecorded: on })} />
        </label>
      </div>
      {request.decisionNote && <p className="text-[0.8125rem] text-text-secondary">Note: {request.decisionNote}</p>}
      {pending &&
        (rejecting ? (
          <div className="flex flex-col gap-3">
            <Field label="Reason for rejecting (required)" htmlFor="reject-note">
              <Textarea id="reject-note" value={note} onChange={(e) => setNote(e.target.value)} data-autofocus />
            </Field>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setRejecting(false)}>Back</Button>
              <Button
                variant="primary"
                disabled={!note.trim()}
                onClick={() => {
                  rejectVendorRequest(request.id, me.id, note.trim());
                  toast("Request rejected.");
                  onClose();
                }}
              >
                Reject
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button onClick={() => setRejecting(true)}>Reject</Button>
            <Button
              variant="primary"
              onClick={() => {
                approveVendorRequest(request.id, me.id);
                toast(request.type === "new-vendor" ? "Vendor approved." : "Bank details approved. Flags cleared on open invoices.");
                onClose();
              }}
            >
              Approve
            </Button>
          </div>
        ))}
    </div>
  );
}
