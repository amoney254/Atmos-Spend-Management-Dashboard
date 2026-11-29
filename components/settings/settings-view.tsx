"use client";

import { useState } from "react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { DataTable, type Column } from "@/components/primitives/table";
import { Select } from "@/components/primitives/input";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { PageTabs } from "@/components/shared/page-tabs";
import { SettingRow, SettingsSection, ToggleRow } from "@/components/billpay/billpay-settings-view";
import { UsersPanel } from "@/components/billpay/users-roles";
import { ConnectionsPanel } from "./connections-panel";
import { DepartmentsPanel } from "./departments-panel";
import { AppearancePanel } from "./appearance-panel";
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

export const SETTINGS_TABS = ["company", "members", "properties", "departments", "connections", "notifications", "appearance", "security"] as const;
type Tab = (typeof SETTINGS_TABS)[number];
export const SETTINGS_TAB_LABEL: Record<Tab, string> = { company: "Company", members: "Members", properties: "Properties", departments: "Departments", connections: "Connections", notifications: "Notifications", appearance: "Appearance", security: "Security" };

function PropertiesPanel() {
  const accounts = useVirtualAccounts();
  const columns: Column<Property>[] = [
    { key: "code", header: "Code", render: (p) => <span className="tabular-nums">{p.code}</span> },
    { key: "name", header: "Property", render: (p) => p.name },
    { key: "city", header: "City", render: (p) => `${p.city}, ${p.state}` },
    { key: "rooms", header: "Rooms", align: "right", render: (p) => formatNumber(p.rooms) },
    { key: "sage", header: "Sage Intacct location", render: (p) => SAGE.locations.find((l) => l.id === p.code)?.id ?? "—" },
    {
      key: "accounts",
      header: "Virtual accounts",
      render: (p) => (
        <span className="block whitespace-nowrap text-[max(11px,0.75rem)] text-text-secondary">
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
      <SectionHeader title="Properties" description="From Sage Intacct. Read only." />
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
          {[
              ["Legal name", COMPANY.legalName],
              ["EIN", COMPANY.einMasked],
              ["Address", COMPANY.address],
              ["Fiscal year start", COMPANY.fiscalYearStart],
              ["Time zone", COMPANY.timeZone],
              ["Properties", `${PROPERTIES.length}`],
            ].map(([k, v]) => (
              <SettingRow key={k} label={k}>
                <span className="tabular-nums">{v}</span>
              </SettingRow>
            ))}
        </SettingsSection>
      )}
      {tab === "members" && <UsersPanel title="Members" allowDeactivate />}
      {tab === "properties" && <PropertiesPanel />}
      {tab === "departments" && <DepartmentsPanel />}
      {tab === "connections" && <ConnectionsPanel />}
      {tab === "notifications" && <NotificationsPanel />}
      {tab === "appearance" && <AppearancePanel />}
      {tab === "security" && (
        <>
          <SettingsSection title="Security">
            <ToggleRow label="Require 2-step verification" checked={s.twoStep} onChange={(v) => setS({ ...s, twoStep: v })} />
            <SettingRow label="Session timeout" htmlFor="set-timeout">
              <Select id="set-timeout" className="w-40" value={s.sessionTimeout} onChange={(e) => setS({ ...s, sessionTimeout: e.target.value })}>
                <option value="15">15 minutes</option>
                <option value="30">30 minutes</option>
                <option value="60">1 hour</option>
                <option value="240">4 hours</option>
              </Select>
            </SettingRow>
          </SettingsSection>
          <SaveBar s={s} />
        </>
      )}
    </PageBody>
  );
}
