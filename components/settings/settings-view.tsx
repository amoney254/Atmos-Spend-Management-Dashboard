"use client";

import { useState } from "react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { DataTable, type Column } from "@/components/primitives/table";
import { Field, Select } from "@/components/primitives/input";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { PageTabs } from "@/components/shared/page-tabs";
import { SettingsSection, ToggleRow } from "@/components/billpay/billpay-settings-view";
import { ConnectionsPanel } from "./connections-panel";
import { NotificationsPanel } from "./notifications/notifications-panel";
import { useQueryState } from "@/hooks/use-query-state";
import { COMPANY } from "@/lib/config/company";
import { PROPERTIES } from "@/lib/data/properties";
import { formatNumber } from "@/lib/format";
import { SAGE } from "@/lib/seed/sage";
import { PURPOSE_LABEL } from "@/lib/data/banking";
import { useVirtualAccounts } from "@/lib/stores/payments-store";
import { appSettingsStore, useAppSettings, type AppSettings } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import type { Property } from "@/lib/types";

export const SETTINGS_TABS = ["company", "properties", "connections", "notifications", "security"] as const;
type Tab = (typeof SETTINGS_TABS)[number];
export const SETTINGS_TAB_LABEL: Record<Tab, string> = { company: "Company", properties: "Properties", connections: "Connections", notifications: "Notifications", security: "Security" };

function PropertiesPanel() {
  const accounts = useVirtualAccounts();
  const columns: Column<Property>[] = [
    { key: "code", header: "Code", render: (p) => <span className="tabular-nums">{p.code}</span> },
    { key: "name", header: "Property", render: (p) => p.name },
    { key: "city", header: "City", render: (p) => `${p.city}, ${p.state}` },
    { key: "rooms", header: "Rooms", align: "right", render: (p) => formatNumber(p.rooms) },
    { key: "pms", header: "PMS", render: (p) => p.pms },
    { key: "sage", header: "Sage Intacct location", render: (p) => SAGE.locations.find((l) => l.id === p.code)?.id ?? "—" },
    {
      key: "accounts",
      header: "Virtual accounts",
      render: (p) => (
        <span className="block whitespace-nowrap text-[12px] text-text-secondary">
          {accounts
            .filter((a) => a.propertyCode === p.code)
            .map((a) => `${PURPOSE_LABEL[a.purpose]} ••${a.accountLast4}`)
            .join(" · ")}
        </span>
      ),
    },
  ];
  return (
    <Card className="p-0">
      <SectionHeader title="Properties" description="From the PMS and Sage Intacct. Read only." />
      <div className="mt-4">
        <DataTable ariaLabel="Properties" columns={columns} data={PROPERTIES} rowKey={(p) => p.code} density="compact" />
      </div>
    </Card>
  );
}

function SaveBar({ s }: { s: AppSettings }) {
  return (
    <div className="flex justify-end">
      <Button
        variant="primary"
        onClick={() => {
          appSettingsStore.setState(s);
          toast("Settings saved.");
        }}
      >
        Save changes
      </Button>
    </div>
  );
}

export function SettingsView() {
  const saved = useAppSettings();
  const [s, setS] = useState<AppSettings>(saved);
  const [tab, setTab] = useQueryState<Tab>("tab", "company", SETTINGS_TABS);
  return (
    <PageBody>
      <PageHeader title="Settings" subtitle="Company-wide settings for Hotelify Group." />
      <PageTabs ariaLabel="Settings" tabs={SETTINGS_TABS.map((id) => ({ id, label: SETTINGS_TAB_LABEL[id] }))} active={tab} onChange={setTab} />
      {tab === "company" && (
        <SettingsSection title="Company profile">
          <dl className="grid grid-cols-1 gap-4 text-[13px] sm:grid-cols-2">
            {[
              ["Legal name", COMPANY.legalName],
              ["EIN", COMPANY.einMasked],
              ["Address", COMPANY.address],
              ["Fiscal year start", COMPANY.fiscalYearStart],
              ["Time zone", COMPANY.timeZone],
              ["Properties", `${PROPERTIES.length}`],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-[12px] text-text-tertiary">{k}</dt>
                <dd className="mt-0.5 text-text-primary">{v}</dd>
              </div>
            ))}
          </dl>
        </SettingsSection>
      )}
      {tab === "properties" && <PropertiesPanel />}
      {tab === "connections" && <ConnectionsPanel />}
      {tab === "notifications" && <NotificationsPanel />}
      {tab === "security" && (
        <>
          <SettingsSection title="Security">
            <ToggleRow label="Require 2-step verification" checked={s.twoStep} onChange={(v) => setS({ ...s, twoStep: v })} />
            <Field label="Session timeout" htmlFor="set-timeout">
              <Select id="set-timeout" value={s.sessionTimeout} onChange={(e) => setS({ ...s, sessionTimeout: e.target.value })}>
                <option value="15">15 minutes</option>
                <option value="30">30 minutes</option>
                <option value="60">1 hour</option>
                <option value="240">4 hours</option>
              </Select>
            </Field>
          </SettingsSection>
          <SaveBar s={s} />
        </>
      )}
    </PageBody>
  );
}
