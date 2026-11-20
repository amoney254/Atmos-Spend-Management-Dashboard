"use client";

import { PageBody, PageHeader } from "@/components/shared/page-header";
import { PageTabs } from "@/components/shared/page-tabs";
import { useQueryState } from "@/hooks/use-query-state";
import { RolesMatrix, UsersPanel } from "./users-roles";

export function RolesView() {
  const [tab, setTab] = useQueryState<"users" | "roles">("tab", "users", ["users", "roles"]);
  return (
    <PageBody>
      <PageHeader title="Roles and Permissions" subtitle="Who can see, create, approve and pay invoices, and up to what amount." />
      <PageTabs tabs={[{ id: "users", label: "Users" }, { id: "roles", label: "Roles" }]} active={tab} onChange={setTab} />
      {tab === "users" ? <UsersPanel /> : <RolesMatrix />}
    </PageBody>
  );
}
