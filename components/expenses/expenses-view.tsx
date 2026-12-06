"use client";

import { LAUNCH_FEATURES } from "@/lib/launch-scope";

import { NumberTile, hasPhoto } from "@/components/primitives/number-tile";

import { AgentStatusLine } from "@/components/agents/agent-timeline";
import { useFollowUps } from "@/lib/stores/agents-store";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { Receipt, SearchX } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Input } from "@/components/primitives/input";
import { DataTable, type Column } from "@/components/primitives/table";
import { CompletionBar } from "@/components/primitives/usage-bar";
import { Avatar } from "@/components/primitives/avatar";
import { Tooltip } from "@/components/primitives/tooltip";
import { EmptyState } from "@/components/primitives/empty-state";
import { PageHeader, SectionHeader } from "@/components/shared/page-header";
import { PageTabs } from "@/components/shared/page-tabs";
import { StatRow, StatTile } from "@/components/shared/stat-tile";
import { PropertyScopePill, usePropertyScope } from "@/components/shared/property-scope-pill";
import { ScopedNote, ViewBody } from "@/components/shared/embedded";
import { useQueryParams } from "@/hooks/use-query-state";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { formatCurrency, formatDate, money } from "@/lib/format";
import { TODAY } from "@/lib/seed/now";
import { propertyName } from "@/lib/data/properties";
import { sum } from "@/lib/data/bills";
import { useExpenses } from "@/lib/stores/expenses-store";
import type { Expense, PropertyCode } from "@/lib/types";
import { PolicyPill } from "@/components/policy/policy-ui";
import { useExpensePolicyResults } from "@/lib/stores/policy-store";
import type { PolicyResult } from "@/lib/policy/types";
import { useCardTxns } from "@/lib/stores/card-store";
import { recurringItemFor, useRecurringItems } from "@/lib/stores/recurring-store";
import { RecurringMark } from "./recurring-bits";

type Tab = "all" | "missing" | "outside" | "needs-info" | "submitted" | "approved" | "reimbursed";
const TABS: Tab[] = ["all", "missing", "outside", "needs-info", "submitted", "approved", "reimbursed"];
const LABEL: Record<Tab, string> = { all: "All", missing: "Missing receipts", outside: "Outside policy", "needs-info": "Needs information", submitted: "Submitted", approved: "Approved", reimbursed: "Reimbursed" };

function inTab(e: Expense, t: Tab, policy: Map<string, PolicyResult>): boolean {
  switch (t) {
    case "all":
      return true;
    case "missing":
      return e.receipt === "missing";
    case "outside":
      return policy.get(e.id)?.status === "outside";
    case "needs-info":
      return policy.get(e.id)?.status === "needs-info";
    case "submitted":
      return e.approvalStatus === "submitted";
    case "approved":
      return e.approvalStatus === "approved" && e.reimbursement?.status !== "paid";
    case "reimbursed":
      return e.reimbursement?.status === "paid";
  }
}

export function ExpensesView({ lockedPropertyCode }: { lockedPropertyCode?: PropertyCode } = {}) {
  const router = useRouter();
  const loading = useSimulatedLoading();
  const expenses = useExpenses();
  const { scope: urlScope } = usePropertyScope();
  const locked = !!lockedPropertyCode;
  const scope = lockedPropertyCode ?? urlScope;
  const tabKey = locked ? "view" : "tab";
  const { get, set } = useQueryParams();
  const tab = (TABS as string[]).includes(get(tabKey) ?? "") ? (get(tabKey) as Tab) : "all";
  const q = get("q") ?? "";
  const scoped = useMemo(() => expenses.filter((e) => !scope || e.propertyCode === scope), [expenses, scope]);
  const policy = useExpensePolicyResults();
  const followUps = useFollowUps();
  const followUpOf = (e: Expense) => followUps.find((f) => f.subject.id === e.id || (!!e.cardTransactionId && f.subject.id === e.cardTransactionId));
  const txns = useCardTxns();
  const recurring = useRecurringItems();
  const recurringOf = (e: Expense) => {
    const t = e.cardTransactionId ? txns.find((x) => x.id === e.cardTransactionId) : undefined;
    return t ? recurringItemFor(recurring, t.merchant, t.cardId) : undefined;
  };
  const outsideMonth = scoped.filter((e) => e.date.startsWith(TODAY.slice(0, 7)) && policy.get(e.id)?.status === "outside");
  const rows = scoped.filter((e) => inTab(e, tab, policy) && (!q || `${e.employeeName} ${e.merchant} ${e.category} ${e.amount.toFixed(2)} ${e.reportId}`.toLowerCase().includes(q.toLowerCase())));
  const month = scoped.filter((e) => e.date.startsWith(TODAY.slice(0, 7)));
  const awaiting = scoped.filter((e) => e.reimbursement && e.reimbursement.status !== "paid" && e.policyStatus !== "category-not-allowed");
  const columns: Column<Expense>[] = [
    {
      key: "merchant",
      header: "Merchant",
      render: (e) => {
        const item = recurringOf(e);
        return (
          <span className="flex min-w-[12.5rem] items-center gap-3 whitespace-nowrap">
            <Avatar name={e.merchant} />
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-[0.8125rem] font-normal text-text-primary">
                {e.merchant}
                {item && <RecurringMark item={item} />}
              </span>
              <span className="block text-[max(11px,0.75rem)] text-text-tertiary">{e.category}</span>
            </span>
          </span>
        );
      },
      sortValue: (e) => e.merchant,
    },
    { key: "emp", header: "Employee", render: (e) => <span className="flex min-w-[9.375rem] items-center gap-2 whitespace-nowrap"><Avatar name={e.employeeName} size="xs" />{e.employeeName}</span>, sortValue: (e) => e.employeeName },
    { key: "amount", header: "Amount", align: "right", render: (e) => money(e.amount), sortValue: (e) => e.amount },
    { key: "date", header: "Date", render: (e) => <span className="whitespace-nowrap">{formatDate(e.date)}</span>, sortValue: (e) => e.date },
    { key: "prop", header: "Property", render: (e) => <span className="whitespace-nowrap">{propertyName(e.propertyCode).replace("Hotelify ", "")}</span> },
    { key: "source", header: "Source", render: (e) => <span className="whitespace-nowrap text-text-secondary">{e.source === "card" ? "Card transaction" : "Out of pocket"}</span> },
    { key: "receipt", header: "Receipt", render: (e) => { const f = e.receipt === "missing" ? followUpOf(e) : undefined; return <span className="flex min-w-[9.375rem] items-center gap-2"><Tooltip label={e.receipt === "attached" ? "Receipt attached" : "Receipt missing"}><Receipt size="0.875rem" className={e.receipt === "attached" ? "text-text-primary" : "text-warning"} aria-label={e.receipt === "attached" ? "Receipt attached" : "Receipt missing"} /></Tooltip>{LAUNCH_FEATURES.agents && f && <AgentStatusLine followUp={f} />}</span>; } },
    { key: "policy", header: "Policy", render: (e) => { const r = policy.get(e.id); return r ? <PolicyPill status={r.status} /> : null; }, sortValue: (e) => policy.get(e.id)?.status ?? "" },
    { key: "report", header: "Report", render: (e) => <span className="whitespace-nowrap tabular-nums text-[max(11px,0.75rem)] text-text-secondary">{e.reportId}</span> },
  ];
  return (
    <ViewBody embedded={locked}>
      {!locked && <PageHeader title="All Expenses" subtitle="Card and out-of-pocket expenses, coded and checked against policy." right={<PropertyScopePill />} />}
      {!locked && (
      <StatRow>
        {hasPhoto("fur-umber") ? (
          <NumberTile photo="fur-umber" label="This month" value={formatCurrency(sum(month.map((e) => e.amount)), { compact: true })} caption={`${month.length} expenses`} className="min-h-[12.5rem]" />
        ) : (
          <StatTile label="This month" value={formatCurrency(sum(month.map((e) => e.amount)), { compact: true })} caption={`${month.length} expenses`} />
        )}
        <StatTile label="Missing receipts" value={String(scoped.filter((e) => e.receipt === "missing").length)} caption={`${money(sum(scoped.filter((e) => e.receipt === "missing").map((e) => e.amount)))} · ${scoped.filter((e) => e.receipt === "attached").length} of ${scoped.length} receipts collected`}>
          <CompletionBar size="sm" done={scoped.filter((e) => e.receipt === "attached").length} total={scoped.length} ariaLabel="Receipts collected" />
        </StatTile>
        <StatTile label="Outside policy" value={String(outsideMonth.length)} caption={`${money(sum(outsideMonth.map((e) => e.amount)))} this month`} />
        <StatTile label="Awaiting reimbursement" value={formatCurrency(sum(awaiting.map((e) => e.amount)), { cents: true })} caption={`${awaiting.length} out-of-pocket expenses`} />
      </StatRow>
      )}
      <PageTabs tabs={TABS.map((t) => ({ id: t, label: LABEL[t], count: scoped.filter((e) => inTab(e, t, policy)).length }))} active={tab} onChange={(t) => set({ [tabKey]: t === "all" ? null : t, page: null })} />
      <div className="flex flex-wrap items-center gap-3">
        <Input aria-label="Search expenses" placeholder="Search employee, merchant or report" className="w-64" value={q} onChange={(e) => set({ q: e.target.value, page: null })} />
      </div>
      {!loading && scoped.filter((e) => inTab(e, tab, policy)).length === 0 ? (
        <EmptyState icon={Receipt} title={`No expenses in ${LABEL[tab].toLowerCase()}.`} />
      ) : (
        <>
        {locked && <ScopedNote code={lockedPropertyCode!} />}
        <Card className="p-0">
          <SectionHeader title={LABEL[tab]} description={`${rows.length} expenses · ${money(sum(rows.map((e) => e.amount)))}`} />
          <div className="mt-4">
            <DataTable ariaLabel="Expenses" columns={columns.filter((c) => !locked || c.key !== "prop")} data={rows} rowKey={(e) => e.id} loading={loading} pageSize={25} initialSortKey="date" page={Number(get("page") ?? "1") || 1} onPageChange={(p) => set({ page: p === 1 ? null : p })} onRowClick={(e) => router.push(`/expenses/${e.id}`)} emptyContent={<EmptyState bare icon={SearchX} title="No expenses match these filters" action={<Button size="sm" onClick={() => set({ q: null })}>Clear filters</Button>} />} />
          </div>
        </Card>
        </>
      )}
    </ViewBody>
  );
}
