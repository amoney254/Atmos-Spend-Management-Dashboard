"use client";

import { useState } from "react";
import Link from "next/link";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Field, Select } from "@/components/primitives/input";
import { Toggle } from "@/components/primitives/toggle";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { METHOD_LABEL } from "@/lib/data/bills";
import { ROUTING_RULES } from "@/lib/logic/routing";
import { BANK_NAME } from "@/lib/data/banking";
import { billPaySettingsStore, useBillPaySettings, type BillPaySettings } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import type { PaymentMethod } from "@/lib/types";
import { InboxAddress } from "./upload-bill-modal";

export function SettingsSection({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card className="p-5">
      <h2 className="text-[13px] font-medium text-text-primary">{title}</h2>
      {description && <p className="mt-0.5 text-[12px] text-text-tertiary">{description}</p>}
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </Card>
  );
}

export function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-[13px] text-text-primary">{label}</span>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </div>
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
        subtitle="How bills arrive, how they're paid and who hears about it."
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
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <SettingsSection title="Bill intake">
          <InboxAddress />
          <ToggleRow label="Create drafts automatically from forwarded bills" checked={s.autoCreateDrafts} onChange={(v) => set({ autoCreateDrafts: v })} />
        </SettingsSection>
        <SettingsSection title="Payment routing" description={`Which ${BANK_NAME} virtual account pays each bill. Set by Hotelify Group; read only.`}>
          <ol className="flex list-decimal flex-col gap-2 pl-4 text-[13px] text-text-primary" aria-label="Payment routing rules">
            {ROUTING_RULES.map((r) => (
              <li key={r.id}>{r.text}</li>
            ))}
          </ol>
          <div className="text-[13px]">
            <p className="text-[12px] text-text-tertiary">ACH company entry description</p>
            <p className="mt-0.5 font-mono text-text-primary">HTLFY {"{PROPERTY CODE}"} {"{INVOICE NUMBER}"}</p>
            <p className="mt-0.5 text-[12px] text-text-tertiary">For example, HTLFY NYC-MID INV-88213</p>
          </div>
        </SettingsSection>
        <SettingsSection title="Payment defaults">
          <Field label="Default method for new vendors" htmlFor="set-method">
            <Select id="set-method" value={s.defaultMethodForNewVendors} onChange={(e) => set({ defaultMethodForNewVendors: e.target.value as PaymentMethod })}>
              {(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => (
                <option key={m} value={m}>
                  {METHOD_LABEL[m]}
                </option>
              ))}
            </Select>
          </Field>
          <div>
            <p className="text-[12px] text-text-secondary">Default pay timing</p>
            <p className="mt-1 text-[13px] text-text-primary">2 business days before due date</p>
          </div>
        </SettingsSection>
        <SettingsSection title="Approval reminders and notifications">
          <p className="text-[13px] text-text-secondary">Approval reminders, the due-soon notice and every other BillPay notification are set in one place, with company defaults by role.</p>
          <Link href="/settings?tab=notifications&view=company" className="self-start text-[13px] underline underline-offset-2">
            Settings › Notifications › Company defaults
          </Link>
        </SettingsSection>
      </div>
    </PageBody>
  );
}
