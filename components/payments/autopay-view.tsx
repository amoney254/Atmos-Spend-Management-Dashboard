"use client";

import { LAUNCH_FEATURES } from "@/lib/launch-scope";

import { Card } from "@/components/primitives/card";
import { Toggle } from "@/components/primitives/toggle";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { setAutopay, useAutopay } from "@/lib/stores/payments-store";
import { toast } from "@/lib/stores/toast-store";

export function AutopayView() {
  const autopay = useAutopay();
  const rows = [
    { key: "card", title: "Card statements", detail: "Pays the statement balance in full 3 days before the due date. A statement closes on the last day of the month and is due 21 days later.", on: autopay.cardStatements, from: "Each property's share from its Operating virtual account. Shared virtual-card charges from Operating · Group.", setOn: (v: boolean) => setAutopay({ cardStatements: v }) },
    { key: "flex", title: "FlexPay repayments", detail: "Pay each FlexPay repayment on its repayment date.", on: autopay.flexpay, from: "The virtual account that would have paid the invoice: the property's Operating account, its Reserve account for capex, or Operating · Group for allocated invoices.", setOn: (v: boolean) => setAutopay({ flexpay: v }) },
  ];
  return (
    <PageBody>
      <PageHeader title="Autopay" subtitle="Repay ΛTMOS automatically from each property's virtual accounts." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {rows.filter((r) => LAUNCH_FEATURES.flexPay || r.key === "card").map((r) => (
          <Card key={r.key} className="p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em]">{r.title}</h2>
                <p className="mt-0.5 text-[max(11px,0.75rem)] text-text-tertiary">{r.detail}</p>
              </div>
              <Toggle
                checked={r.on}
                label={`Autopay for ${r.title.toLowerCase()}`}
                onChange={(v) => {
                  r.setOn(v);
                  toast(`Autopay for ${r.title.toLowerCase()} ${v ? "on" : "off"}.`);
                }}
              />
            </div>
            <div className="mt-4 text-[0.8125rem]">
              <p className="text-[max(11px,0.75rem)] text-text-tertiary">Pays from · set by routing rules</p>
              <p className="mt-0.5 text-text-primary">{r.from}</p>
            </div>
          </Card>
        ))}
      </div>
    </PageBody>
  );
}
