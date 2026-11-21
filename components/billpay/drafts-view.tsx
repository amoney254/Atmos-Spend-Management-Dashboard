"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Inbox, Plus, Upload } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { DataTable, type Column } from "@/components/primitives/table";
import { EmptyState } from "@/components/primitives/empty-state";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { PropertyScopePill, usePropertyScope } from "@/components/shared/property-scope-pill";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { formatTimestamp, money } from "@/lib/format";
import { billInScope, billPropertyLabel, vendorOf } from "@/lib/data/bills";
import { DRAFT_FIELD_LABEL, draftCompleteness, missingDraftFields } from "@/lib/data/drafts";
import { createBlankDraft, useBills, useVendors } from "@/lib/stores/billpay-store";
import type { Bill } from "@/lib/types";
import { VendorCell } from "./bill-columns";
import { InboxAddress, UploadBillModal } from "./upload-bill-modal";

const SOURCE: Record<Bill["receivedVia"], string> = { email: "Email", upload: "Upload", recurring: "Recurring", "vendor-portal": "Vendor portal" };

export function DraftsView() {
  const router = useRouter();
  const loading = useSimulatedLoading();
  const bills = useBills();
  const vendors = useVendors();
  const { scope } = usePropertyScope();
  const [upload, setUpload] = useState(false);
  const drafts = useMemo(() => bills.filter((b) => b.status === "draft" && (!scope || !b.propertyCode || billInScope(b, scope))), [bills, scope]);

  const columns: Column<Bill>[] = [
    { key: "source", header: "Source", render: (b) => SOURCE[b.receivedVia], sortValue: (b) => b.receivedVia },
    { key: "vendor", header: "Vendor", render: (b) => <VendorCell vendor={vendorOf(b, vendors)} sub={b.invoiceNumber} />, sortValue: (b) => vendorOf(b, vendors)?.name ?? "" },
    { key: "amount", header: "Amount", align: "right", render: (b) => (b.total > 0 ? money(b.total) : "—"), sortValue: (b) => b.total },
    { key: "received", header: "Received", render: (b) => <span className="whitespace-nowrap">{formatTimestamp(b.receivedAt)}</span>, sortValue: (b) => b.receivedAt },
    {
      key: "complete",
      header: "Fields complete",
      render: (b) => {
        const { complete, total } = draftCompleteness(b);
        return (
          <span className="flex min-w-[9.375rem] items-center gap-2">
            <span className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={complete} aria-valuemin={0} aria-valuemax={total} aria-label="Fields complete">
              <span className="block h-full rounded-full bg-text-primary" style={{ width: `${(complete / total) * 100}%` }} />
            </span>
            <span className="text-[max(11px,0.75rem)] text-text-secondary">
              {complete} of {total} fields
            </span>
          </span>
        );
      },
      sortValue: (b) => draftCompleteness(b).complete,
    },
    { key: "missing", header: "Missing", render: (b) => <span className="block max-w-[16.25rem] text-[max(11px,0.75rem)] text-warning">{missingDraftFields(b).map((f) => DRAFT_FIELD_LABEL[f].toLowerCase()).join(", ") || "—"}</span> },
    { key: "property", header: "Property", render: (b) => (b.propertyCode || b.allocation ? billPropertyLabel(b) : <span className="text-text-tertiary">—</span>) },
  ];

  return (
    <PageBody>
      <PageHeader
        title="Invoice Drafts"
        subtitle="Invoices received but not yet submitted for approval."
        right={
          <>
            <PropertyScopePill />
            <Button onClick={() => setUpload(true)}>
              <Upload size="0.875rem" />
              Upload invoice
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                const d = createBlankDraft();
                router.push(`/billpay/bills/${d.id}`);
              }}
            >
              <Plus size="0.875rem" />
              New invoice
            </Button>
          </>
        }
      />
      <InboxAddress />
      {!loading && drafts.length === 0 ? (
        <EmptyState icon={Inbox} title="No drafts." description="Invoices forwarded to the inbox or uploaded appear here until they're submitted." />
      ) : (
        <Card className="p-0">
          <SectionHeader title="Drafts" description={`${drafts.length} ${drafts.length === 1 ? "draft" : "drafts"}`} />
          <div className="mt-4">
            <DataTable ariaLabel="Invoice drafts" columns={columns} data={drafts} rowKey={(b) => b.id} loading={loading} initialSortKey="received" onRowClick={(b) => router.push(`/billpay/bills/${b.id}`)} />
          </div>
        </Card>
      )}
      <UploadBillModal open={upload} onClose={() => setUpload(false)} />
    </PageBody>
  );
}
