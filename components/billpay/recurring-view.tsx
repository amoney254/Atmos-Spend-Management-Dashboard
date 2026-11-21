"use client";

import { useMemo, useState } from "react";
import { Plus, Repeat } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { DataTable, type Column } from "@/components/primitives/table";
import { Drawer } from "@/components/primitives/drawer";
import { Modal } from "@/components/primitives/modal";
import { Field, Input, Select } from "@/components/primitives/input";
import { Toggle } from "@/components/primitives/toggle";
import { Radio } from "@/components/primitives/radio";
import { DatePicker } from "@/components/primitives/date-picker";
import { EmptyState } from "@/components/primitives/empty-state";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { PropertyScopePill, usePropertyScope } from "@/components/shared/property-scope-pill";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { formatDate, money } from "@/lib/format";
import { DEPARTMENT_LABEL } from "@/lib/config/usali";
import { METHOD_LABEL } from "@/lib/data/bills";
import { departmentOfGl } from "@/lib/data/accounts";
import { GlSelect } from "@/components/shared/gl-select";
import { PROPERTIES, propertyName } from "@/lib/data/properties";
import { ALLOCATION_RULE_LABEL } from "@/lib/logic/allocation";
import { saveRecurring, setRecurringActive, useRecurring, useVendors } from "@/lib/stores/billpay-store";
import { toast } from "@/lib/stores/toast-store";
import { TODAY } from "@/lib/seed/now";
import { addDays } from "@/lib/dates";
import type { AllocationRule, Cadence, PaymentMethod, PropertyCode, RecurringBill } from "@/lib/types";
import { VendorCell } from "./bill-columns";

const ORD = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
const WEEKDAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function cadenceLabel(c: Cadence, day: number): string {
  if (c === "weekly") return `Weekly on ${WEEKDAY[(day - 1) % 7]}`;
  if (c === "monthly") return `Monthly on the ${ORD(day)}`;
  if (c === "quarterly") return `Quarterly on the ${ORD(day)}`;
  return `Annually on the ${ORD(day)}`;
}


function blank(): RecurringBill {
  return { id: `RB-${Date.now().toString(36)}`, vendorId: "", propertyCode: "NYC-MID", department: "fnb", glAccount: "5110", cadence: "monthly", dayOfPeriod: 1, amountType: "fixed", amount: 0, method: "ach", nextRun: addDays(TODAY, 13), endDate: null, active: true };
}

function RecurringForm({ initial, onClose }: { initial: RecurringBill; onClose: () => void }) {
  const vendors = useVendors();
  const [r, setR] = useState(initial);
  const valid = !!r.vendorId && (r.amountType === "variable" || (r.amount ?? 0) > 0) && r.dayOfPeriod >= 1;
  const set = (p: Partial<RecurringBill>) => setR((x) => ({ ...x, ...p }));
  return (
    <div className="flex flex-col gap-4">
      <Field label="Vendor" htmlFor="rec-vendor">
        <Select id="rec-vendor" value={r.vendorId} onChange={(e) => set({ vendorId: e.target.value })}>
          <option value="">Choose a vendor</option>
          {vendors
            .filter((v) => v.status === "active")
            .map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
        </Select>
      </Field>
      <Field label="Property or allocation" htmlFor="rec-prop">
        <Select id="rec-prop" value={r.propertyCode ?? `alloc:${r.allocationRule}`} onChange={(e) => (e.target.value.startsWith("alloc:") ? set({ propertyCode: undefined, allocationRule: e.target.value.slice(6) as AllocationRule }) : set({ propertyCode: e.target.value as PropertyCode, allocationRule: undefined }))}>
          {PROPERTIES.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
          {(["occupied-room-nights", "rooms", "headcount", "equal"] as AllocationRule[]).map((a) => (
            <option key={a} value={`alloc:${a}`}>
              All properties · by {ALLOCATION_RULE_LABEL[a].toLowerCase()}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="GL account" htmlFor="rec-gl" hint={`Department: ${DEPARTMENT_LABEL[departmentOfGl(r.glAccount)]}`}>
        <GlSelect id="rec-gl" value={r.glAccount} includeCapex={false} onChange={(code) => set({ glAccount: code, department: departmentOfGl(code) })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Cadence" htmlFor="rec-cadence">
          <Select id="rec-cadence" value={r.cadence} onChange={(e) => set({ cadence: e.target.value as Cadence })}>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
            <option value="annual">Annual</option>
          </Select>
        </Field>
        <Field label={r.cadence === "weekly" ? "Day of week (1 = Mon)" : "Day of period"} htmlFor="rec-day">
          <Input id="rec-day" inputMode="numeric" value={String(r.dayOfPeriod)} onChange={(e) => set({ dayOfPeriod: Math.max(1, Math.min(r.cadence === "weekly" ? 7 : 31, Number(e.target.value) || 1)) })} />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[max(11px,0.75rem)] text-text-secondary">Amount</legend>
        <Radio name="amount-type" value="fixed" checked={r.amountType === "fixed"} onChange={() => set({ amountType: "fixed", amount: r.amount ?? 0 })} label="Fixed amount · schedules automatically" />
        <Radio name="amount-type" value="variable" checked={r.amountType === "variable"} onChange={() => set({ amountType: "variable", amount: null })} label="Variable · creates a draft each period for review" />
        {r.amountType === "fixed" && <Input aria-label="Fixed amount" inputMode="decimal" value={r.amount ? String(r.amount) : ""} onChange={(e) => set({ amount: Number(e.target.value.replace(/[^\d.]/g, "")) || 0 })} placeholder="0.00" />}
      </fieldset>
      <Field label="Pay with" htmlFor="rec-method">
        <Select id="rec-method" value={r.method} onChange={(e) => set({ method: e.target.value as PaymentMethod })}>
          {(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => (
            <option key={m} value={m}>
              {METHOD_LABEL[m]}
            </option>
          ))}
        </Select>
      </Field>
      <div>
        <p className="mb-1.5 text-[max(11px,0.75rem)] text-text-secondary">Next run</p>
        <DatePicker label="Next run" value={r.nextRun} min={TODAY} onChange={(d) => set({ nextRun: d })} />
      </div>
      <div>
        <p className="mb-1.5 text-[max(11px,0.75rem)] text-text-secondary">Ends</p>
        <div className="flex flex-col gap-2">
          <Radio name="ends" value="none" checked={r.endDate === null} onChange={() => set({ endDate: null })} label="No end date" />
          <Radio name="ends" value="date" checked={r.endDate !== null} onChange={() => set({ endDate: addDays(r.nextRun, 365) })} label="On a date" />
          {r.endDate && <DatePicker label="End date" value={r.endDate} min={r.nextRun} onChange={(d) => set({ endDate: d })} />}
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="primary"
          disabled={!valid}
          onClick={() => {
            saveRecurring(r);
            toast("Recurring invoice saved.");
            onClose();
          }}
        >
          Save
        </Button>
      </div>
    </div>
  );
}

export function RecurringView() {
  const loading = useSimulatedLoading();
  const recurring = useRecurring();
  const vendors = useVendors();
  const { scope } = usePropertyScope();
  const [editing, setEditing] = useState<RecurringBill | null>(null);
  const [confirmOff, setConfirmOff] = useState<RecurringBill | null>(null);
  const rows = useMemo(() => recurring.filter((r) => !scope || !r.propertyCode || r.propertyCode === scope), [recurring, scope]);

  const columns: Column<RecurringBill>[] = [
    { key: "vendor", header: "Vendor", render: (r) => <VendorCell vendor={vendors.find((v) => v.id === r.vendorId)} sub={r.id} />, sortValue: (r) => vendors.find((v) => v.id === r.vendorId)?.name ?? "" },
    { key: "property", header: "Property", render: (r) => <span className="block min-w-[8.75rem]">{r.propertyCode ? propertyName(r.propertyCode) : `Portfolio · by ${ALLOCATION_RULE_LABEL[r.allocationRule ?? "equal"].toLowerCase()}`}</span> },
    { key: "dept", header: "Department", render: (r) => <span className="block min-w-[7.5rem]">{DEPARTMENT_LABEL[r.department]}<span className="block text-[max(11px,0.75rem)] text-text-tertiary">GL {r.glAccount}</span></span> },
    { key: "cadence", header: "Cadence", render: (r) => <span className="whitespace-nowrap">{cadenceLabel(r.cadence, r.dayOfPeriod)}</span>, sortValue: (r) => r.cadence },
    { key: "amount", header: "Amount", align: "right", render: (r) => (r.amountType === "fixed" ? money(r.amount ?? 0) : <span className="text-text-secondary">Variable</span>), sortValue: (r) => r.amount ?? 0 },
    { key: "method", header: "Method", render: (r) => METHOD_LABEL[r.method] },
    { key: "next", header: "Next run", render: (r) => formatDate(r.nextRun), sortValue: (r) => r.nextRun },
    { key: "ends", header: "Ends", render: (r) => (r.endDate ? formatDate(r.endDate) + `, ${r.endDate.slice(0, 4)}` : "No end date") },
    {
      key: "active",
      header: "Active",
      render: (r) => (
        <Toggle
          checked={r.active}
          label={`${r.active ? "Deactivate" : "Activate"} recurring invoice ${r.id}`}
          onChange={(on) => {
            if (on) {
              setRecurringActive(r.id, true);
              toast("Recurring invoice activated.");
            } else setConfirmOff(r);
          }}
        />
      ),
    },
  ];

  return (
    <PageBody>
      <PageHeader
        title="Recurring Invoices"
        subtitle="Utilities, contracts and subscriptions that invoice on a schedule."
        right={
          <>
            <PropertyScopePill />
            <Button variant="primary" onClick={() => setEditing(blank())}>
              <Plus size="0.875rem" />
              New recurring invoice
            </Button>
          </>
        }
      />
      {!loading && rows.length === 0 ? (
        <EmptyState icon={Repeat} title="No recurring invoices." description="Set up a schedule for a vendor that invoices the same way every period." />
      ) : (
        <Card className="p-0">
          <SectionHeader title="Schedules" description={`${rows.filter((r) => r.active).length} active · ${rows.filter((r) => !r.active).length} inactive`} />
          <div className="mt-4">
            <DataTable ariaLabel="Recurring invoices" columns={columns} data={rows} rowKey={(r) => r.id} loading={loading} pageSize={25} initialSortKey="next" initialSortDir="asc" onRowClick={(r) => setEditing(r)} />
          </div>
        </Card>
      )}
      <Drawer open={!!editing} onClose={() => setEditing(null)} title={editing && recurring.some((r) => r.id === editing.id) ? "Edit recurring invoice" : "New recurring invoice"}>
        {editing && <RecurringForm key={editing.id} initial={editing} onClose={() => setEditing(null)} />}
      </Drawer>
      <Modal
        open={!!confirmOff}
        onClose={() => setConfirmOff(null)}
        title="Deactivate recurring invoice"
        footer={
          <>
            <Button onClick={() => setConfirmOff(null)}>Keep active</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (confirmOff) setRecurringActive(confirmOff.id, false);
                toast("Recurring invoice deactivated.");
                setConfirmOff(null);
              }}
            >
              Deactivate
            </Button>
          </>
        }
      >
        No new bills are created from this schedule until it is turned back on.
      </Modal>
    </PageBody>
  );
}
