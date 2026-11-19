"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { Building, Upload } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Avatar } from "@/components/primitives/avatar";
import { DataTable, type Column } from "@/components/primitives/table";
import { Drawer } from "@/components/primitives/drawer";
import { Field, Input } from "@/components/primitives/input";
import { EmptyState } from "@/components/primitives/empty-state";
import { Pill } from "@/components/primitives/pill";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { PageTabs } from "@/components/shared/page-tabs";
import { StatRow, StatTile } from "@/components/shared/stat-tile";
import { DateRangePill } from "@/components/shared/date-range-pill";
import { ChartTooltipBox } from "@/components/charts/chart-bits";
import { useChartColors } from "@/components/charts/use-chart-colors";
import { useQueryState } from "@/hooks/use-query-state";
import { formatCurrency, formatDate, formatDateLong, formatMonth, formatNumber, money } from "@/lib/format";
import { DEPARTMENT_LABEL } from "@/lib/config/usali";
import { TODAY } from "@/lib/seed/now";
import { dateRangeFor, DATE_RANGE_KEYS, type DateRangeKey } from "@/lib/date-range";
import { METHOD_LABEL } from "@/lib/data/bills";
import { propertyName } from "@/lib/data/properties";
import { CURRENT_USER_ID } from "@/lib/data/users";
import { vendorBills, vendorMonthlySpend, vendorSpendInRange, vendorStats } from "@/lib/data/vendors";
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
  const colors = useChartColors();
  const [tab, setTab] = useQueryState<Tab>("tab", "overview", TABS);
  const [range, setRange] = useQueryState<DateRangeKey>("range", "mtd", DATE_RANGE_KEYS);
  const [changing, setChanging] = useState(false);
  const mine = useMemo(() => vendorBills(vendor.id, bills), [vendor.id, bills]);
  const stats = vendorStats(vendor, bills);
  const r = dateRangeFor(range, TODAY);
  const spend = vendorSpendInRange(vendor, bills, r.start, r.end);
  const months = vendorMonthlySpend(vendor, bills, 12);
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
      <PageHeader
        back={{ href: "/billpay/vendors", label: "Vendors" }}
        leading={<Avatar name={vendor.name} initials={vendor.initials} className="mt-1.5 h-10 w-10 text-[13px]" />}
        title={vendor.name}
        status={<VendorStatusPill status={vendor.status} />}
        subtitle={`${DEPARTMENT_LABEL[vendor.category]} · ${vendor.city}, ${vendor.state} · Vendor since ${formatMonth(vendor.createdAt)}`}
        right={<DateRangePill value={range} onChange={setRange} />}
      />
      <StatRow>
        <StatTile label={`Total spend, ${r.label.toLowerCase()}`} value={formatCurrency(spend, { compact: true })} caption={`Lifetime ${formatCurrency(vendor.totalSpend, { compact: true })}`} />
        <StatTile label="Spend last 30 days" value={formatCurrency(stats.spendLast30, { compact: true })} />
        <StatTile label="Open bills" value={formatCurrency(stats.openTotal, { compact: true })} caption={`${stats.openCount} ${stats.openCount === 1 ? "bill" : "bills"}`} />
        <StatTile label="Average days to pay" value={stats.avgDaysToPay === null ? "—" : `${formatNumber(stats.avgDaysToPay, 1)} days`} caption="Invoice date to settlement" />
      </StatRow>
      <PageTabs tabs={TABS.map((t) => ({ id: t, label: TAB_LABEL[t], count: t === "bills" ? mine.length : undefined }))} active={tab} onChange={setTab} />

      {tab === "overview" && (
        <div className="flex flex-wrap gap-6">
          <Card className="min-w-0 flex-1 basis-[360px] p-5">
            <h2 className="mb-4 text-[13px] font-medium">Details</h2>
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
          <Card className="min-w-0 flex-[1.4] basis-[420px] p-5">
            <h2 className="text-[13px] font-medium">Spend by month</h2>
            <p className="mt-0.5 text-[12px] text-text-tertiary">Last 12 months · paid bills, from Sage Intacct before Aug 2026</p>
            <div className="mt-4 h-[220px]" role="img" aria-label={`Monthly spend with ${vendor.name}: ${months.map((m) => `${formatMonth(m.month)} ${formatCurrency(m.amount)}`).join(", ")}`}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={months} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={colors.gridline} />
                  <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: colors.axisText, fontSize: 11 }} tickFormatter={(m) => formatMonth(m).split(" ")[0]} />
                  <YAxis tickLine={false} axisLine={false} width={52} tick={{ fill: colors.axisText, fontSize: 11 }} tickFormatter={(v) => formatCurrency(v, { compact: true })} />
                  <RTooltip cursor={{ fill: colors.surface2 }} content={({ active, payload }) => (active && payload?.length ? <ChartTooltipBox title={formatMonth(String(payload[0].payload.month))} rows={[{ label: "Spend", value: money(Number(payload[0].value)), color: colors.primary }]} /> : null)} />
                  <Bar dataKey="amount" fill={colors.primary} radius={[3, 3, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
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
              <h2 className="text-[13px] font-medium">Current account</h2>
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
            <h2 className="mb-3 text-[13px] font-medium">Change history</h2>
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
