"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Building, Upload } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Avatar } from "@/components/primitives/avatar";
import { DataTable, type Column } from "@/components/primitives/table";
import { Drawer } from "@/components/primitives/drawer";
import { Field, Input } from "@/components/primitives/input";
import { EmptyState } from "@/components/primitives/empty-state";
import { Pill } from "@/components/primitives/pill";
import { BackLink, PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { CardLabel, CardTitle } from "@/components/primitives/card";
import { Figure } from "@/components/primitives/figure";
import { CapsuleColumns, Legend, Lollipop } from "@/components/charts/grammar";
import { paymentTimingColor, urgencyColor } from "@/lib/chart-colors";
import { PageTabs } from "@/components/shared/page-tabs";
import { DateRangePill } from "@/components/shared/date-range-pill";
import { useQueryState } from "@/hooks/use-query-state";
import { formatCurrency, formatDate, formatDateLong, formatMonth, formatNumber, money } from "@/lib/format";
import { DEPARTMENT_LABEL } from "@/lib/config/usali";
import { TODAY } from "@/lib/seed/now";
import { dateRangeFor, DATE_RANGE_KEYS, type DateRangeKey } from "@/lib/date-range";
import { METHOD_LABEL } from "@/lib/data/bills";
import { propertyName } from "@/lib/data/properties";
import { CURRENT_USER_ID } from "@/lib/data/users";
import { vendorBills, vendorMonthlySpend, vendorSpendInRange, vendorStats, vendorDaysToPay, netTermsDays } from "@/lib/data/vendors";
import { LEDGER_TYPE_LABEL } from "@/lib/data/ledger";
import { requestBankChange, useBills, useVendorRequests, useVendors } from "@/lib/stores/billpay-store";
import { useLedger } from "@/lib/stores/derived";
import { toast } from "@/lib/stores/toast-store";
import type { Bill, LedgerEntry, Vendor } from "@/lib/types";
import { billColumns } from "./bill-columns";
import { VendorStatusPill } from "./vendors-view";
import { LedgerStatusPill } from "./payments-out-view";
import { pmsHeadline } from "@/lib/data/pms-context";

type Tab = "overview" | "bills" | "payments" | "documents" | "bank";
const TABS: Tab[] = ["overview", "bills", "payments", "documents", "bank"];
const TAB_LABEL: Record<Tab, string> = { overview: "Overview", bills: "Bills", payments: "Payments", documents: "Documents", bank: "Bank details" };

function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt className="text-[12px] text-text-tertiary">{k}</dt>
          <dd className="mt-0.5 text-[13px] text-text-primary">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function VendorDetailView({ vendorId }: { vendorId: string }) {
  const vendors = useVendors();
  const vendor = vendors.find((v) => v.id === vendorId);
  if (!vendor)
    return (
      <PageBody>
        <PageHeader title="Vendor not found" back={{ href: "/billpay/vendors", label: "Vendors" }} />
        <EmptyState icon={Building} title="This vendor doesn't exist." />
      </PageBody>
    );
  return <VendorDetail vendor={vendor} vendors={vendors} />;
}

function VendorDetail({ vendor, vendors }: { vendor: Vendor; vendors: Vendor[] }) {
  const router = useRouter();
  const bills = useBills();
  const ledger = useLedger();
  const [tab, setTab] = useQueryState<Tab>("tab", "overview", TABS);
  const [range, setRange] = useQueryState<DateRangeKey>("range", "mtd", DATE_RANGE_KEYS);
  const [changing, setChanging] = useState(false);
  const mine = useMemo(() => vendorBills(vendor.id, bills), [vendor.id, bills]);
  const stats = vendorStats(vendor, bills);
  const r = dateRangeFor(range, TODAY);
  const spend = vendorSpendInRange(vendor, bills, r.start, r.end);
  const months = vendorMonthlySpend(vendor, bills, 12);
  const daysToPay = useMemo(() => vendorDaysToPay(vendor, bills), [vendor, bills]);
  const payments = ledger.filter((e) => e.billId && mine.some((b) => b.id === e.billId) && e.type !== "flexpay-repayment");
  const requests = useVendorRequests();
  const pendingChange = requests.some((x) => x.vendorId === vendor.id && x.status === "pending" && x.type === "bank-details-changed");
  const columns = useMemo(() => billColumns(vendors, (b: Bill) => pmsHeadline(b, bills, vendor)).filter((c) => c.key !== "vendor"), [vendors, bills, vendor]);

  const payCols: Column<LedgerEntry>[] = [
    { key: "date", header: "Date", render: (e) => formatDate(e.date), sortValue: (e) => e.date },
    { key: "ref", header: "Reference", render: (e) => e.reference },
    { key: "type", header: "Type", render: (e) => LEDGER_TYPE_LABEL[e.type] },
    { key: "amount", header: "Amount", align: "right", render: (e) => money(e.amount), sortValue: (e) => e.amount },
    { key: "status", header: "Status", render: (e) => <LedgerStatusPill status={e.status} /> },
    { key: "trace", header: "Trace number", render: (e) => <span className="text-[12px] text-text-secondary">{e.traceNumber ?? "—"}</span> },
  ];

  return (
    <PageBody>
      <BackLink href="/billpay/vendors" label="Vendors" />
      <Card className="p-0">
        <div className="flex flex-wrap items-start justify-between gap-4 px-6 pb-5 pt-6">
          <div className="flex min-w-0 items-center gap-4">
            <Avatar name={vendor.name} initials={vendor.initials} size="xl" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-[28px] font-medium leading-tight tracking-[-0.02em] text-text-primary">{vendor.name}</h1>
                <VendorStatusPill status={vendor.status} />
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[DEPARTMENT_LABEL[vendor.category], `${vendor.city}, ${vendor.state}`, vendor.netTerms, `Vendor since ${formatMonth(vendor.createdAt)}`].map((chip) => (
                  <span key={chip} className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[12px] text-text-secondary">
                    {chip}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <DateRangePill value={range} onChange={setRange} />
        </div>
        <div className="grid grid-cols-1 border-t border-border sm:grid-cols-3">
          <div className="px-6 py-5 sm:border-r sm:border-border">
            <CardLabel>Total spend, {r.label.toLowerCase()}</CardLabel>
            <Figure value={formatCurrency(spend, { compact: true })} className="mt-2" />
            <p className="mt-2 text-[12px] text-text-tertiary">
              Last 30 days {formatCurrency(stats.spendLast30, { compact: true })} · lifetime {formatCurrency(vendor.totalSpend, { compact: true })}
            </p>
          </div>
          <div className="border-t border-border px-6 py-5 sm:border-r sm:border-t-0">
            <CardLabel>Open bills</CardLabel>
            <Figure value={formatCurrency(stats.openTotal, { compact: true })} className="mt-2" />
            <p className="mt-2 text-[12px] text-text-tertiary">{`${stats.openCount} ${stats.openCount === 1 ? "bill" : "bills"}`}</p>
          </div>
          <div className="border-t border-border px-6 py-5 sm:border-t-0">
            <CardLabel>Average days to pay</CardLabel>
            <Figure value={stats.avgDaysToPay === null ? "—" : `${formatNumber(stats.avgDaysToPay, 1)} days`} className="mt-2" />
            <p className="mt-2 text-[12px] text-text-tertiary">Invoice date to settlement</p>
          </div>
        </div>
      </Card>
      <PageTabs tabs={TABS.map((t) => ({ id: t, label: TAB_LABEL[t], count: t === "bills" ? mine.length : undefined }))} active={tab} onChange={setTab} />

      {tab === "overview" && (
        <div className="flex flex-wrap gap-4">
          <Card className="min-w-0 flex-1 basis-[360px]">
            <CardTitle className="mb-4">Details</CardTitle>
            <Facts
              rows={[
                ["Contact", `${vendor.contact.name}`],
                ["Email", vendor.contact.email],
                ["Phone", vendor.contact.phone],
                ["Address", vendor.address],
                ["Net terms", vendor.netTerms],
                ["Default pay method", METHOD_LABEL[vendor.defaultMethod]],
                ["Properties served", vendor.propertiesServed.length ? vendor.propertiesServed.map((c) => propertyName(c).replace("Hotelify ", "")).join(", ") : "None yet"],
                ["Contract", vendor.contract.status === "on-file" ? `${formatDateLong(vendor.contract.start)} – ${formatDateLong(vendor.contract.end)}${vendor.contract.monthlyAmount ? ` · ${money(vendor.contract.monthlyAmount)} a month` : ""}` : "None"],
              ]}
            />
          </Card>
          <Card className="min-w-0 flex-[1.4] basis-[420px]">
            <CardTitle>Spend by month</CardTitle>
            <p className="mt-1 text-[13px] text-text-tertiary">Last 12 months · paid bills, from Sage Intacct before Aug 2026</p>
            <CapsuleColumns
              className="mt-5"
              height={150}
              ariaLabel={`Monthly spend with ${vendor.name}: ${months.map((m) => `${formatMonth(m.month)} ${formatCurrency(m.amount)}`).join(", ")}`}
              todayLabel="This month"
              data={months.map((m) => ({
                key: m.month,
                label: formatMonth(m.month).split(" ")[0],
                value: m.amount,
                state: m.month === TODAY.slice(0, 7) ? ("current" as const) : ("past" as const),
                valueLabel: formatCurrency(m.amount, { compact: true }).replace(/K$/, "k"),
                tooltip: { title: formatMonth(m.month), amount: money(m.amount), fact: "Paid bills" },
              }))}
            />
          </Card>
          <Card className="min-w-0 basis-full">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>Days from invoice to payment</CardTitle>
                <p className="mt-1 text-[13px] text-text-tertiary">
                  Last {daysToPay.length} paid bills · {vendor.netTerms}
                </p>
              </div>
              <Legend items={[{ label: "Within terms", color: urgencyColor("notDue") }, { label: "Near terms", color: urgencyColor("dueThisWeek") }, { label: "1–30 days late", color: urgencyColor("overdue") }, { label: "31+ days late", color: urgencyColor("longOverdue") }]} />
            </div>
            {daysToPay.length === 0 ? (
              <p className="mt-6 text-[13px] text-text-tertiary">No paid bills yet.</p>
            ) : (
              <Lollipop
                className="mt-6"
                height={170}
                reference={netTermsDays(vendor.netTerms)}
                referenceLabel={`${vendor.netTerms} · ${netTermsDays(vendor.netTerms)} days`}
                ariaLabel={`Days from invoice to payment for the last ${daysToPay.length} paid bills`}
                points={daysToPay.map((d) => ({ key: d.billId, value: d.days, late: d.late, color: paymentTimingColor(d.days, netTermsDays(vendor.netTerms)), label: formatDate(d.invoiceDate), detail: `${d.invoiceNumber} · invoiced ${formatDate(d.invoiceDate)}, paid ${formatDate(d.paidDate)}` }))}
              />
            )}
          </Card>
        </div>
      )}

      {tab === "bills" && (
        <Card className="p-0">
          <SectionHeader title="Bills" description={`${mine.length} bills`} />
          <div className="mt-4">
            <DataTable ariaLabel="Vendor bills" columns={columns} data={mine} rowKey={(b) => b.id} pageSize={25} initialSortKey="due" onRowClick={(b) => router.push(`/billpay/bills/${b.id}`)} emptyMessage="No bills from this vendor." />
          </div>
        </Card>
      )}

      {tab === "payments" && (
        <Card className="p-0">
          <SectionHeader title="Payments" description={`${payments.length} payments`} />
          <div className="mt-4">
            <DataTable ariaLabel="Vendor payments" columns={payCols} data={payments} rowKey={(e) => e.id} pageSize={25} initialSortKey="date" emptyMessage="No payments to this vendor." />
          </div>
        </Card>
      )}

      {tab === "documents" && (
        <Card className="p-5">
          <ul className="flex flex-col">
            {[
              { name: "W-9", status: vendor.w9, detail: vendor.w9 === "on-file" ? "On file" : vendor.w9 === "expired" ? "Expired" : "Missing" },
              { name: "Certificate of insurance", status: vendor.certificateOfInsurance.status, detail: vendor.certificateOfInsurance.expiresAt ? `${vendor.certificateOfInsurance.status === "expired" ? "Expired" : "Expires"} ${formatDateLong(vendor.certificateOfInsurance.expiresAt)}` : "Missing" },
              { name: "Contract", status: vendor.contract.status === "on-file" ? "on-file" : "missing", detail: vendor.contract.status === "on-file" ? `Through ${formatDateLong(vendor.contract.end)}` : "None on file" },
            ].map((d) => (
              <li key={d.name} className="flex items-center justify-between gap-3 border-t border-border py-3 first:border-t-0 first:pt-0">
                <div>
                  <p className="text-[13px] text-text-primary">{d.name}</p>
                  <p className={d.status === "on-file" ? "text-[12px] text-text-secondary" : "text-[12px] text-warning"}>{d.detail}</p>
                </div>
                <Button size="sm" onClick={() => toast(`${d.name} uploaded.`)}>
                  <Upload size={13} />
                  Upload
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {tab === "bank" && (
        <div className="flex flex-col gap-6">
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Current account</h2>
              {pendingChange ? <Pill tone="negative">Change pending approval</Pill> : <Button onClick={() => setChanging(true)}>Change bank details</Button>}
            </div>
            <Facts
              rows={[
                ["Bank", vendor.bank.bankName],
                ["Routing number", `•••••${vendor.bank.routingLast4}`],
                ["Account number", `••••${vendor.bank.accountLast4}`],
                ["Verified", formatDateLong(vendor.bank.verifiedAt)],
              ]}
            />
          </Card>
          <Card className="p-5">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em] mb-3">Change history</h2>
            <ul className="flex flex-col gap-2 text-[13px]">
              {vendor.bankHistory.map((h, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span className="text-text-primary">
                    {h.bankName} ••{h.accountLast4}
                  </span>
                  <span className="text-text-tertiary">
                    {formatDateLong(h.at)} · {h.changedBy.startsWith("u-") ? "Atmos user" : h.changedBy}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      <Drawer open={changing} onClose={() => setChanging(false)} title="Change bank details" subtitle="Saving sends the change to Vendors for Approval and flags this vendor's open bills.">
        <BankChangeForm vendor={vendor} onClose={() => setChanging(false)} />
      </Drawer>
    </PageBody>
  );
}

function BankChangeForm({ vendor, onClose }: { vendor: Vendor; onClose: () => void }) {
  const [bankName, setBankName] = useState("");
  const [routing, setRouting] = useState("");
  const [account, setAccount] = useState("");
  const [confirm, setConfirm] = useState("");
  const valid = bankName.trim() && /^\d{9}$/.test(routing) && account.length >= 4 && account === confirm;
  return (
    <div className="flex flex-col gap-4">
      <Field label="Bank name" htmlFor="bc-bank">
        <Input id="bc-bank" value={bankName} onChange={(e) => setBankName(e.target.value)} />
      </Field>
      <Field label="Routing number" htmlFor="bc-routing" hint="9 digits">
        <Input id="bc-routing" inputMode="numeric" value={routing} onChange={(e) => setRouting(e.target.value.replace(/\D/g, "").slice(0, 9))} />
      </Field>
      <Field label="Account number" htmlFor="bc-account">
        <Input id="bc-account" type="password" inputMode="numeric" autoComplete="off" value={account} onChange={(e) => setAccount(e.target.value.replace(/\D/g, ""))} />
      </Field>
      <Field label="Confirm account number" htmlFor="bc-confirm" hint={confirm && confirm !== account ? <span className="text-negative">Account numbers don&apos;t match.</span> : undefined}>
        <Input id="bc-confirm" type="password" inputMode="numeric" autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value.replace(/\D/g, ""))} />
      </Field>
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="primary"
          disabled={!valid}
          onClick={() => {
            requestBankChange(vendor.id, CURRENT_USER_ID, { bankName, routing, account });
            toast(`Bank change for ${vendor.name} sent to Vendors for Approval.`);
            onClose();
          }}
        >
          Save
        </Button>
      </div>
    </div>
  );
}
