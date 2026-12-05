"use client";

import { useState } from "react";
import Link from "next/link";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Select } from "@/components/primitives/input";
import { Toggle } from "@/components/primitives/toggle";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { METHOD_LABEL } from "@/lib/data/bills";
import { ROUTING_RULES } from "@/lib/logic/routing";
import { BANK_NAME } from "@/lib/data/banking";
import { billPaySettingsStore, useBillPaySettings, type BillPaySettings } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import type { PaymentMethod } from "@/lib/types";
import { InboxAddress } from "./upload-bill-modal";

/** A settings card: title, optional grey description, then rows separated by hairlines. */
export function SettingsSection({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card className="p-6 pb-3">
      <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">{title}</h2>
      {description && <p className="mt-1 text-[0.8125rem] text-text-tertiary">{description}</p>}
      <div className="mt-3 flex flex-col divide-y divide-border [&>*]:py-3.5">{children}</div>
    </Card>
  );
}

/** Label on the left, control or value on the right. */
export function SettingRow({ label, hint, htmlFor, children }: { label: string; hint?: React.ReactNode; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <div className="min-w-0 flex-1">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-[0.8125rem] text-text-primary">
            {label}
          </label>
        ) : (
          <p className="text-[0.8125rem] text-text-primary">{label}</p>
        )}
        {hint && <p className="mt-0.5 text-[max(11px,0.75rem)] text-text-tertiary">{hint}</p>}
      </div>
      <div className="flex shrink-0 items-center text-[0.8125rem] text-text-secondary">{children}</div>
    </div>
  );
}

export function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <SettingRow label={label}>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </SettingRow>
  );
}

export function BillPaySettingsView() {
  const saved = useBillPaySettings();
  const [s, setS] = useState<BillPaySettings>(saved);
  const set = (p: Partial<BillPaySettings>) => setS((x) => ({ ...x, ...p }));
  return (
    <PageBody>
      <PageHeader
        title="BillPay Settings"
        subtitle="How invoices arrive, how they're paid and who hears about it."
        right={
          <Button
            variant="primary"
            onClick={() => {
              billPaySettingsStore.setState(s);
              toast("BillPay settings saved.");
            }}
          >
            Save changes
          </Button>
        }
      />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <SettingsSection title="Invoice intake">
          <InboxAddress />
          <ToggleRow label="Create drafts automatically from forwarded invoices" checked={s.autoCreateDrafts} onChange={(v) => set({ autoCreateDrafts: v })} />
        </SettingsSection>
        <SettingsSection title="Payment routing" description={`Which ${BANK_NAME} virtual account pays each invoice. Set by Hotelify Group; read only.`}>
          <ol className="flex list-decimal flex-col gap-2 pl-4 text-[0.8125rem] text-text-primary marker:text-text-tertiary" aria-label="Payment routing rules">
            {ROUTING_RULES.map((r) => (
              <li key={r.id}>{r.text}</li>
            ))}
          </ol>
          <SettingRow label="ACH company entry description" hint="For example, HTLFY NYC-MID INV-88213">
            <span className="rounded-full bg-surface-2 px-3 py-1 text-[0.8125rem] text-text-primary">HTLFY {"{PROPERTY CODE}"} {"{INVOICE NUMBER}"}</span>
          </SettingRow>
        </SettingsSection>
        <SettingsSection title="Payment defaults">
          <SettingRow label="Default method for new vendors" htmlFor="set-method">
            <Select id="set-method" className="w-44" value={s.defaultMethodForNewVendors} onChange={(e) => set({ defaultMethodForNewVendors: e.target.value as PaymentMethod })}>
              {(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => (
                <option key={m} value={m}>
                  {METHOD_LABEL[m]}
                </option>
              ))}
            </Select>
          </SettingRow>
          <SettingRow label="Default pay timing">2 business days before due date</SettingRow>
        </SettingsSection>
        <SettingsSection title="Approval reminders and notifications">
          <p className="text-[0.8125rem] text-text-secondary">Approval reminders, the due-soon notice and every other BillPay notification are set in one place, with company defaults by role.</p>
          <SettingRow label="Company defaults by role">
            <Link href="/settings?tab=notifications&view=company" className="press rounded-full bg-surface-2 px-3.5 py-1.5 text-[0.8125rem] font-normal text-text-primary hover:bg-[#ebe9e5]">
              Settings › Notifications › Company defaults
            </Link>
          </SettingRow>
        </SettingsSection>
      </div>
    </PageBody>
  );
}
