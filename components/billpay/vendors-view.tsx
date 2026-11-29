"use client";

import { useCurrentUser } from "@/components/data/viewer-context";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FileCheck2, Plus, SearchX, ShieldCheck } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Input, Select, Field } from "@/components/primitives/input";
import { FilterChip } from "@/components/primitives/filter-chip";
import { DataTable, type Column } from "@/components/primitives/table";
import { Pill } from "@/components/primitives/pill";
import { Tooltip } from "@/components/primitives/tooltip";
import { Drawer } from "@/components/primitives/drawer";
import { Checkbox } from "@/components/primitives/checkbox";
import { EmptyState } from "@/components/primitives/empty-state";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { PageTabs } from "@/components/shared/page-tabs";
import { PropertyScopePill, usePropertyScope } from "@/components/shared/property-scope-pill";
import { useQueryParams } from "@/hooks/use-query-state";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { cn } from "@/lib/utils";
import { money } from "@/lib/format";
import { DEPARTMENTS, DEPARTMENT_LABEL } from "@/lib/config/usali";
import { METHOD_LABEL } from "@/lib/data/bills";
import { propertyName } from "@/lib/data/properties";
import { VENDOR_STATUS_LABEL } from "@/lib/data/vendors";

import { addVendor, useVendors, type NewVendorInput } from "@/lib/stores/billpay-store";
import { useBillPaySettings } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import type { Department, DocStatus, NetTerms, PaymentMethod, Vendor } from "@/lib/types";
import { VendorCell } from "./bill-columns";

const TERMS: NetTerms[] = ["Due on receipt", "Net 7", "Net 10", "Net 15", "Net 30", "Net 45", "Net 60"];

function DocIcon({ label, status }: { label: string; status: DocStatus }) {
  const Icon = label === "W-9" ? FileCheck2 : ShieldCheck;
  const text = status === "on-file" ? "on file" : status;
  return (
    <Tooltip label={`${label} ${text}`}>
      <Icon size="0.875rem" className={status === "on-file" ? "text-text-primary" : "text-warning"} aria-label={`${label} ${text}`} />
    </Tooltip>
  );
}

export function VendorStatusPill({ status }: { status: Vendor["status"] }) {
  return <Pill tone={status === "active" ? "positive" : status === "pending-approval" ? "warning" : "neutral"}>{VENDOR_STATUS_LABEL[status]}</Pill>;
}

export function AddVendorForm({ onClose }: { onClose: () => void }) {
  const me = useCurrentUser();
  const settings = useBillPaySettings();
  const [f, setF] = useState<NewVendorInput & { confirmAccount: string }>({
    name: "",
    category: "pom",
    contactName: "",
    email: "",
    phone: "",
    address: "",
    netTerms: "Net 30",
    defaultMethod: settings.defaultMethodForNewVendors,
    bankName: "",
    routing: "",
    account: "",
    confirmAccount: "",
    w9Uploaded: false,
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const mismatch = f.confirmAccount.length > 0 && f.confirmAccount !== f.account;
  const valid = f.name.trim() && f.bankName.trim() && /^\d{9}$/.test(f.routing) && f.account.length >= 4 && f.account === f.confirmAccount;
  return (
    <div className="flex flex-col gap-4">
      <Field label="Vendor name" htmlFor="v-name">
        <Input id="v-name" value={f.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field label="Category" htmlFor="v-cat">
        <Select id="v-cat" value={f.category} onChange={(e) => set({ category: e.target.value as Department })}>
          {DEPARTMENTS.map((d) => (
            <option key={d} value={d}>
              {DEPARTMENT_LABEL[d]}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Contact name" htmlFor="v-contact">
          <Input id="v-contact" value={f.contactName} onChange={(e) => set({ contactName: e.target.value })} />
        </Field>
        <Field label="Phone" htmlFor="v-phone">
          <Input id="v-phone" value={f.phone} onChange={(e) => set({ phone: e.target.value })} />
        </Field>
      </div>
      <Field label="Email" htmlFor="v-email">
        <Input id="v-email" type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} />
      </Field>
      <Field label="Address" htmlFor="v-address" hint="Street, city, state">
        <Input id="v-address" value={f.address} onChange={(e) => set({ address: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Net terms" htmlFor="v-terms">
          <Select id="v-terms" value={f.netTerms} onChange={(e) => set({ netTerms: e.target.value as NetTerms })}>
            {TERMS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </Field>
        <Field label="Default pay method" htmlFor="v-method">
          <Select id="v-method" value={f.defaultMethod} onChange={(e) => set({ defaultMethod: e.target.value as PaymentMethod })}>
            {(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => (
              <option key={m} value={m}>
                {METHOD_LABEL[m]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex flex-col gap-3 rounded-lg bg-surface-2 p-3">
        <p className="text-[max(11px,0.75rem)] text-text-tertiary">Bank details for ACH</p>
        <Field label="Bank name" htmlFor="v-bank">
          <Input id="v-bank" value={f.bankName} onChange={(e) => set({ bankName: e.target.value })} />
        </Field>
        <Field label="Routing number" htmlFor="v-routing" hint="9 digits">
          <Input id="v-routing" inputMode="numeric" autoComplete="off" value={f.routing} onChange={(e) => set({ routing: e.target.value.replace(/\D/g, "").slice(0, 9) })} />
        </Field>
        <Field label="Account number" htmlFor="v-account">
          <Input id="v-account" type="password" inputMode="numeric" autoComplete="off" value={f.account} onChange={(e) => set({ account: e.target.value.replace(/\D/g, "").slice(0, 17) })} />
        </Field>
        <Field label="Confirm account number" htmlFor="v-account2" hint={mismatch ? <span className="text-negative">Account numbers don&apos;t match.</span> : undefined}>
          <Input id="v-account2" type="password" inputMode="numeric" autoComplete="off" value={f.confirmAccount} onChange={(e) => set({ confirmAccount: e.target.value.replace(/\D/g, "").slice(0, 17) })} />
        </Field>
      </div>
      <Checkbox label="W-9 uploaded" checked={f.w9Uploaded} onChange={(on) => set({ w9Uploaded: on })} />
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="primary"
          disabled={!valid}
          onClick={() => {
            addVendor(f, me.id);
            toast(`${f.name} sent to Vendors for Approval.`);
            onClose();
          }}
        >
          Save vendor
        </Button>
      </div>
    </div>
  );
}

export function VendorsView() {
  const router = useRouter();
  const loading = useSimulatedLoading();
  const vendors = useVendors();
  const { scope, setScope } = usePropertyScope();
  const { get, set } = useQueryParams();
  const [adding, setAdding] = useState(false);
  const tab = get("tab") === "inactive" ? "inactive" : "active";
  const q = get("q") ?? "";
  const cat = get("cat") ?? "";
  const method = get("method") ?? "";
  const w9 = get("w9") ?? "";

  const inScope = useMemo(() => vendors.filter((v) => v.status !== "pending-approval" && (!scope || v.propertiesServed.includes(scope as never))), [vendors, scope]);
  const rows = useMemo(
    () =>
      inScope.filter((v) => {
        if (v.status !== tab) return false;
        if (cat && v.category !== cat) return false;
        if (method && v.defaultMethod !== method) return false;
        if (w9 && v.w9 !== w9) return false;
        if (q && !`${v.name} ${v.city} ${v.state}`.toLowerCase().includes(q.toLowerCase())) return false;
        return true;
      }),
    [inScope, tab, cat, method, w9, q]
  );

  const chips: { k: string; label: string; clear: () => void }[] = [];
  if (scope) chips.push({ k: "p", label: `Property: ${propertyName(scope)}`, clear: () => setScope(null) });
  if (cat) chips.push({ k: "c", label: `Category: ${DEPARTMENT_LABEL[cat as Department]}`, clear: () => set({ cat: null }) });
  if (method) chips.push({ k: "m", label: `Default method: ${METHOD_LABEL[method as PaymentMethod]}`, clear: () => set({ method: null }) });
  if (w9) chips.push({ k: "w", label: `W-9: ${w9.replace("-", " ")}`, clear: () => set({ w9: null }) });
  if (q) chips.push({ k: "q", label: `Search: ${q}`, clear: () => set({ q: null }) });
  const clearAll = () => {
    setScope(null);
    set({ cat: null, method: null, w9: null, q: null });
  };

  const columns: Column<Vendor>[] = [
    { key: "vendor", header: "Vendor", render: (v) => <VendorCell vendor={v} sub={`${DEPARTMENT_LABEL[v.category]} · ${v.city}, ${v.state}`} />, sortValue: (v) => v.name },
    { key: "status", header: "Status", render: (v) => <VendorStatusPill status={v.status} /> },
    { key: "total", header: "Total spend", align: "right", render: (v) => money(v.totalSpend), sortValue: (v) => v.totalSpend },
    { key: "last30", header: "Spend last 30 days", align: "right", render: (v) => money(v.spendLast30Days), sortValue: (v) => v.spendLast30Days },
    { key: "terms", header: "Net terms", render: (v) => <span className="whitespace-nowrap">{v.netTerms}</span>, sortValue: (v) => v.netTerms },
    { key: "method", header: "Default method", render: (v) => METHOD_LABEL[v.defaultMethod] },
    {
      key: "props",
      header: "Properties",
      align: "right",
      render: (v) =>
        v.propertiesServed.length ? (
          <Tooltip label={v.propertiesServed.map(propertyName).join("\n")} title="Properties served">
            <span className="tabular-nums underline decoration-dotted underline-offset-4">{v.propertiesServed.length}</span>
          </Tooltip>
        ) : (
          "0"
        ),
      sortValue: (v) => v.propertiesServed.length,
    },
    {
      key: "docs",
      header: "Documents",
      render: (v) => (
        <span className={cn("flex items-center gap-2")}>
          <DocIcon label="W-9" status={v.w9} />
          <DocIcon label="COI" status={v.certificateOfInsurance.status} />
        </span>
      ),
    },
  ];

  return (
    <PageBody>
      <PageHeader
        title="Vendors"
        subtitle="Every supplier BillPay pays, with terms, documents and spend."
        right={
          <>
            <PropertyScopePill />
            <Button variant="primary" onClick={() => setAdding(true)}>
              <Plus size="0.875rem" />
              Add vendor
            </Button>
          </>
        }
      />
      <PageTabs
        tabs={[
          { id: "active", label: "Active", count: inScope.filter((v) => v.status === "active").length },
          { id: "inactive", label: "Inactive", count: inScope.filter((v) => v.status === "inactive").length },
        ]}
        active={tab}
        onChange={(t) => set({ tab: t === "active" ? null : t, page: null })}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Input aria-label="Search vendors" placeholder="Search vendors" className="w-64" value={q} onChange={(e) => set({ q: e.target.value, page: null })} />
        <Select aria-label="Category" value={cat} onChange={(e) => set({ cat: e.target.value, page: null })}>
          <option value="">All categories</option>
          {DEPARTMENTS.map((d) => (
            <option key={d} value={d}>
              {DEPARTMENT_LABEL[d]}
            </option>
          ))}
        </Select>
        <Select aria-label="Default method" value={method} onChange={(e) => set({ method: e.target.value, page: null })}>
          <option value="">Any default method</option>
          {(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => (
            <option key={m} value={m}>
              {METHOD_LABEL[m]}
            </option>
          ))}
        </Select>
        <Select aria-label="W-9 status" value={w9} onChange={(e) => set({ w9: e.target.value, page: null })}>
          <option value="">Any W-9 status</option>
          <option value="on-file">On file</option>
          <option value="missing">Missing</option>
          <option value="expired">Expired</option>
        </Select>
        {chips.map((c) => (
          <FilterChip key={c.k} label={c.label} onRemove={c.clear} />
        ))}
        {chips.length > 0 && (
          <button type="button" className="text-[max(11px,0.75rem)] text-text-secondary hover:text-text-primary" onClick={clearAll}>
            Clear all
          </button>
        )}
      </div>
      <Card className="p-0">
        <SectionHeader title={tab === "active" ? "Active vendors" : "Inactive vendors"} description={`${rows.length} vendors`} />
        <div className="mt-4">
          <DataTable
            ariaLabel="Vendors"
            columns={columns}
            data={rows}
            rowKey={(v) => v.id}
            loading={loading}
            pageSize={25}
            sort={{ key: get("sort") ?? "last30", dir: get("dir") === "asc" ? "asc" : "desc" }}
            onSortChange={(s) => set({ sort: s.key === "last30" ? null : s.key, dir: s.dir === "desc" ? null : s.dir })}
            page={Number(get("page") ?? "1") || 1}
            onPageChange={(p) => set({ page: p === 1 ? null : p })}
            onRowClick={(v) => router.push(`/billpay/vendors/${v.id}`)}
            emptyContent={<EmptyState bare icon={SearchX} title="No vendors match these filters" action={<Button size="sm" onClick={clearAll}>Clear filters</Button>} />}
          />
        </div>
      </Card>
      <Drawer open={adding} onClose={() => setAdding(false)} title="Add vendor" subtitle="New vendors go to Vendors for Approval before they can be paid.">
        <AddVendorForm onClose={() => setAdding(false)} />
      </Drawer>
    </PageBody>
  );
}
