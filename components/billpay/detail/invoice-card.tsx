"use client";

import { useState } from "react";
import { FileText } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Drawer } from "@/components/primitives/drawer";
import { formatDateLong, formatNumber, money } from "@/lib/format";
import { billPropertyLabel } from "@/lib/data/bills";
import { propertyByCode } from "@/lib/data/properties";
import type { Bill, Vendor } from "@/lib/types";

/** The invoice rendered as a document. */
export function InvoiceCard({ bill, vendor }: { bill: Bill; vendor: Vendor | undefined }) {
  const [open, setOpen] = useState(false);
  const property = bill.propertyCode ? propertyByCode(bill.propertyCode) : null;
  const attachment = bill.attachments[0];

  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">Invoice</h2>
        {attachment && (
          <Button size="sm" onClick={() => setOpen(true)}>
            <FileText size="0.8125rem" />
            View original
          </Button>
        )}
      </div>
      <article className="rounded-xl border border-border bg-surface-elevated p-5 sm:p-8" aria-label={`Invoice ${bill.invoiceNumber}`}>
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <p className="text-[1.0625rem] font-semibold text-text-primary">{vendor?.name ?? "Unknown vendor"}</p>
            <p className="mt-1 text-[max(11px,0.75rem)] text-text-secondary">{vendor?.address ?? "Vendor not identified yet"}</p>
            {vendor && <p className="text-[max(11px,0.75rem)] text-text-secondary">{vendor.contact.email}</p>}
          </div>
          <dl className="grid grid-cols-[auto_auto] gap-x-6 gap-y-1 text-[max(11px,0.75rem)]">
            <dt className="text-text-tertiary">Invoice</dt>
            <dd className="text-right tabular-nums text-text-primary">{bill.invoiceNumber || "—"}</dd>
            <dt className="text-text-tertiary">Invoice date</dt>
            <dd className="text-right tabular-nums text-text-primary">{formatDateLong(bill.invoiceDate)}</dd>
            <dt className="text-text-tertiary">Due date</dt>
            <dd className="text-right tabular-nums text-text-primary">{formatDateLong(bill.dueDate)}</dd>
            <dt className="text-text-tertiary">PO number</dt>
            <dd className="text-right tabular-nums text-text-primary">{bill.poNumber ?? "—"}</dd>
          </dl>
        </div>
        <div className="mt-6">
          <p className="text-[max(11px,0.75rem)] font-normal text-text-tertiary">Invoice to</p>
          <p className="mt-1 text-[0.8125rem] text-text-primary">{property ? property.name : "Hotelify Group"}</p>
          <p className="text-[max(11px,0.75rem)] text-text-secondary">{property ? `${property.city}, ${property.state}` : billPropertyLabel(bill)}</p>
        </div>
        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-[max(11px,0.75rem)]">
            <thead>
              <tr className="border-b border-border text-left text-[max(11px,0.75rem)] font-normal text-text-tertiary">
                <th scope="col" className="py-2 pr-3 font-normal">Description</th>
                <th scope="col" className="py-2 pr-3 text-right font-normal">Qty</th>
                <th scope="col" className="py-2 pr-3 font-normal">Unit</th>
                <th scope="col" className="py-2 pr-3 text-right font-normal">Unit price</th>
                <th scope="col" className="py-2 text-right font-normal">Amount</th>
              </tr>
            </thead>
            <tbody>
              {bill.lineItems.map((l, i) => (
                <tr key={`${l.description}-${i}`} className="border-b border-border">
                  <td className="py-2 pr-3 text-text-primary">{l.description}</td>
                  <td className="py-2 pr-3 text-right tabular-nums text-text-secondary">{formatNumber(l.quantity)}</td>
                  <td className="py-2 pr-3 text-text-secondary">{l.unit}</td>
                  <td className="py-2 pr-3 text-right tabular-nums text-text-secondary">{money(l.unitPrice)}</td>
                  <td className="py-2 text-right tabular-nums text-text-primary">{money(l.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="ml-auto mt-4 grid w-60 grid-cols-2 gap-y-1 text-[max(11px,0.75rem)]">
          <dt className="text-text-tertiary">Subtotal</dt>
          <dd className="text-right tabular-nums text-text-primary">{money(bill.subtotal)}</dd>
          <dt className="text-text-tertiary">Tax</dt>
          <dd className="text-right tabular-nums text-text-primary">{money(bill.tax)}</dd>
          <dt className="border-t border-border pt-1.5 text-[0.8125rem] font-normal text-text-primary">Total</dt>
          <dd className="border-t border-border pt-1.5 text-right text-[0.8125rem] font-normal tabular-nums text-text-primary">{money(bill.total)}</dd>
        </dl>
      </article>
      <Drawer open={open} onClose={() => setOpen(false)} title={attachment?.fileName ?? "Original"} subtitle={attachment ? `${attachment.pages} ${attachment.pages === 1 ? "page" : "pages"}` : undefined}>
        <div className="flex flex-col gap-4">
          {Array.from({ length: attachment?.pages ?? 1 }, (_, i) => (
            <div key={i} className="flex aspect-[8.5/11] flex-col items-center justify-center gap-2 rounded-lg border border-border bg-surface-sunken text-center">
              <FileText size="1.25rem" className="text-text-tertiary" />
              <p className="text-[max(11px,0.75rem)] text-text-secondary">{attachment?.fileName}</p>
              <p className="text-[max(11px,0.75rem)] text-text-tertiary">
                Page {i + 1} of {attachment?.pages ?? 1}
              </p>
            </div>
          ))}
        </div>
      </Drawer>
    </Card>
  );
}
