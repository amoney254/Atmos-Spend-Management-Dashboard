"use client";

import { Accordion } from "@/components/primitives/accordion";

import { useMemo } from "react";
import Link from "next/link";
import { Card } from "@/components/primitives/card";
import { DataTable, type Column } from "@/components/primitives/table";
import { Select } from "@/components/primitives/input";
import { Pill } from "@/components/primitives/pill";
import { CompletionBar } from "@/components/primitives/usage-bar";
import { FilterChip } from "@/components/primitives/filter-chip";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { StatRow, StatTile } from "@/components/shared/stat-tile";
import { PropertyScopePill, usePropertyScope } from "@/components/shared/property-scope-pill";
import { ConnectionStatusPill, connectionHref } from "@/components/settings/connections-panel";
import { useQueryParams } from "@/hooks/use-query-state";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { formatAgo, formatDate, formatNumber, formatTimestamp, money } from "@/lib/format";
import { SEED_NOW, TODAY } from "@/lib/seed/now";
import { DEPARTMENTS, DEPARTMENT_GL_RANGES, DEPARTMENT_LABEL } from "@/lib/config/usali";
import { PROPERTIES, propertyName } from "@/lib/data/properties";
import { JOURNAL_SOURCE_LABEL, accountLabel } from "@/lib/data/journal";
import { useConnections } from "@/lib/stores/billpay-store";
import { useJournal } from "@/lib/stores/accounting-store";
import { useSage } from "@/lib/stores/sage-store";
import { LAST_SYNC_AT, SYNCS_TODAY, SYNC_INTERVAL_MIN } from "@/lib/seed/sage-sync";
import type { GlAccount, JournalLine, JournalSource } from "@/lib/types";

const STATUS_TONE = { posted: "positive", pending: "neutral" } as const;
const STATUS_LABEL = { posted: "Posted", pending: "Pending" } as const;

function journalColumns(): Column<JournalLine>[] {
  return [
    { key: "date", header: "Date", render: (l) => <span className="whitespace-nowrap">{formatDate(l.date)}</span>, sortValue: (l) => l.date },
    { key: "source", header: "Source", render: (l) => <span className="whitespace-nowrap">{JOURNAL_SOURCE_LABEL[l.source]}</span>, sortValue: (l) => l.source },
    { key: "ref", header: "Reference", render: (l) => (l.href ? <Link href={l.href} className="tabular-nums underline underline-offset-2">{l.reference}</Link> : l.reference) },
    { key: "dr", header: "Debit", render: (l) => <span className="whitespace-nowrap text-[max(11px,0.75rem)]">{accountLabel(l.debit)}</span> },
    { key: "cr", header: "Credit", render: (l) => <span className="whitespace-nowrap text-[max(11px,0.75rem)]">{accountLabel(l.credit)}</span> },
    { key: "amount", header: "Amount", align: "right", render: (l) => money(l.amount), sortValue: (l) => l.amount },
    { key: "prop", header: "Property", render: (l) => <span className="whitespace-nowrap">{(l.propertyLabel || "—").replace("Hotelify ", "")}</span> },
    { key: "status", header: "Status", render: (l) => <Pill tone={STATUS_TONE[l.status]}>{STATUS_LABEL[l.status]}</Pill> },
  ];
}

export function SyncStatusView() {
  const loading = useSimulatedLoading();
  const journal = useJournal();
  const sage = useConnections().find((c) => c.id === "sage")!;
  const pending = journal.filter((l) => l.status === "pending");
  const posted = useMemo(() => journal.filter((l) => l.status === "posted").sort((a, b) => (b.postedAt ?? "").localeCompare(a.postedAt ?? "") || a.id.localeCompare(b.id)), [journal]);
  const postedToday = posted.filter((l) => l.postedAt?.startsWith(TODAY)).length;
  const postedMonth = posted.filter((l) => l.postedAt?.startsWith(TODAY.slice(0, 7))).length;
  const nextSyncIn = Math.max(1, SYNC_INTERVAL_MIN - Math.round((SEED_NOW.getTime() - new Date(LAST_SYNC_AT).getTime()) / 60_000));
  const columns: Column<JournalLine>[] = [
    { key: "postedAt", header: "Posted at", render: (l) => <span className="whitespace-nowrap tabular-nums">{formatTimestamp(l.postedAt!)}</span>, sortValue: (l) => l.postedAt ?? "" },
    { key: "source", header: "Source type", render: (l) => <span className="whitespace-nowrap">{JOURNAL_SOURCE_LABEL[l.source]}</span>, sortValue: (l) => l.source },
    { key: "ref", header: "Reference", render: (l) => (l.href ? <Link href={l.href} className="tabular-nums underline underline-offset-2">{l.reference}</Link> : l.reference) },
    { key: "doc", header: "Sage Intacct document", render: (l) => <span className="tabular-nums">{l.sageDocument}</span> },
    { key: "amount", header: "Amount", align: "right", render: (l) => money(l.amount), sortValue: (l) => l.amount },
    { key: "prop", header: "Property", render: (l) => <span className="whitespace-nowrap">{(l.propertyLabel || "—").replace("Hotelify ", "")}</span> },
    { key: "synced", header: "Sage Intacct", render: () => <Pill tone="positive">Synced</Pill> },
  ];
  const latest = posted.slice(0, 5);

  return (
    <PageBody>
      <PageHeader title="Sync Status" subtitle="Approved invoices, payments and card activity posting to Sage Intacct." />
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em]">Sage Intacct</h2>
            <ConnectionStatusPill status={sage.status} />
            <Pill tone="positive">Synced {formatAgo(LAST_SYNC_AT)}</Pill>
          </div>
          <p className="mt-1 text-[0.8125rem] text-text-secondary">Entity: Hotelify Group LLC · 12 locations · syncs every {SYNC_INTERVAL_MIN} minutes</p>
        </div>
        <Link href={connectionHref("Sage Intacct")} className="press rounded-full bg-surface-2 px-3.5 py-1.5 text-[0.8125rem] font-normal text-text-primary hover:bg-[#ebe9e5]">
          Connection details
        </Link>
      </Card>
      <StatRow>
        <StatTile label="Posted today" value={formatNumber(postedToday)} caption={`${SYNCS_TODAY} syncs since midnight`} />
        <StatTile label="Posted this month" value={formatNumber(postedMonth)} caption={`Oct 1–${Number(TODAY.slice(8, 10))}`} />
        <StatTile label="Pending sync" value={formatNumber(pending.length)} caption={`${pending.length ? `Next sync in ${nextSyncIn} min` : "Nothing queued"} · ${formatNumber(postedToday)} of ${formatNumber(postedToday + pending.length)} today synced`}>
          <CompletionBar size="sm" done={postedToday} total={postedToday + pending.length} ariaLabel="Today's lines synced" />
        </StatTile>
        <StatTile label="Last sync" value={formatAgo(LAST_SYNC_AT)} caption={formatTimestamp(LAST_SYNC_AT)} />
      </StatRow>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em]">Latest syncs</h2>
          <Link href="/accounting/log" className="text-[0.8125rem] font-normal text-text-primary hover:underline">
            View all
          </Link>
        </div>
        <ol className="mt-4 flex flex-col" aria-label="Latest syncs">
          {latest.map((l, i) => (
            <li key={l.id} className="relative flex gap-3 pb-4 last:pb-0">
              {i < latest.length - 1 && <span className="absolute left-[0.1875rem] top-3 h-full w-px bg-border" aria-hidden />}
              <span className="relative mt-1.5 h-[0.4375rem] w-[0.4375rem] shrink-0 rounded-full bg-positive" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.8125rem] text-text-primary">
                  {JOURNAL_SOURCE_LABEL[l.source]} · {l.reference} · {money(l.amount)}
                </span>
                <span className="block truncate text-[max(11px,0.75rem)] text-text-tertiary">
                  Posted as {l.sageDocument} · {formatAgo(l.postedAt!)}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </Card>
      {pending.length > 0 ? (
        <Card className="p-0">
          <SectionHeader title="Pending sync" description="Created since the last sync." />
          <ul className="mt-4 flex flex-col" aria-label="Pending sync">
            {pending.map((l) => (
              <li key={l.id} data-testid="pending-line" className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-3 text-[0.8125rem]">
                <span className="text-text-primary">
                  {JOURNAL_SOURCE_LABEL[l.source]} ·{" "}
                  {l.href ? (
                    <Link href={l.href} className="underline underline-offset-2">
                      {l.reference}
                    </Link>
                  ) : (
                    l.reference
                  )}{" "}
                  · {money(l.amount)}
                </span>
                <span className="text-[max(11px,0.75rem)] text-text-tertiary">Queued · next sync in {nextSyncIn} min</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <Card className="flex items-center">
          <p className="text-[0.8125rem] text-text-secondary">Nothing is waiting to sync.</p>
        </Card>
      )}
      </div>

      <Accordion id="recently-posted" title="Recently posted" summary={`${formatNumber(posted.length)} journal lines in Sage Intacct`}>
        <DataTable ariaLabel="Recently posted" columns={columns} data={posted} rowKey={(l) => l.id} loading={loading} pageSize={25} initialSortKey="postedAt" />
      </Accordion>
    </PageBody>
  );
}

export function ChartOfAccountsView() {
  const sage = useSage();
  const columns: Column<GlAccount>[] = [
    { key: "code", header: "Code", render: (a) => <span className="tabular-nums">{a.code}</span>, sortValue: (a) => a.code },
    { key: "name", header: "Name", render: (a) => a.name, sortValue: (a) => a.name },
    { key: "type", header: "Type", render: (a) => a.type.charAt(0).toUpperCase() + a.type.slice(1) },
    { key: "dept", header: "USALI department", render: (a) => (a.department ? DEPARTMENT_LABEL[a.department] : "Balance sheet") },
    { key: "dims", header: "Required dimensions", render: (a) => (a.requiredDimensions.length ? a.requiredDimensions.map((d) => d.charAt(0).toUpperCase() + d.slice(1)).join(", ") : "None") },
    { key: "active", header: "Active in Sage", render: (a) => (a.active ? <Pill tone="positive">Active</Pill> : <Pill>Inactive</Pill>), sortValue: (a) => (a.active ? 0 : 1) },
  ];
  return (
    <PageBody>
      <PageHeader title="Chart of Accounts" subtitle={`Synced from Sage Intacct · ${formatAgo(LAST_SYNC_AT)}`} />
      <Card className="p-0">
        <SectionHeader title="Accounts" description={`${sage.accounts.filter((a) => a.active).length} active · ${sage.accounts.filter((a) => !a.active).length} inactive`} />
        <div className="mt-4">
          <DataTable ariaLabel="Chart of accounts" columns={columns} data={sage.accounts} rowKey={(a) => a.code} initialSortKey="code" initialSortDir="asc" density="compact" />
        </div>
      </Card>
    </PageBody>
  );
}

export function UsaliMappingView() {
  const sage = useSage();
  return (
    <PageBody>
      <PageHeader title="USALI Mapping" subtitle={`Department assignments and locations from Sage Intacct · synced ${formatAgo(LAST_SYNC_AT)}`} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(18.75rem,1fr))] gap-4">
        {DEPARTMENTS.map((d) => {
          const accts = sage.accounts.filter((a) => a.department === d);
          return (
            <Card key={d} className="p-5">
              <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em]">{DEPARTMENT_LABEL[d]}</h2>
              <p className="text-[max(11px,0.75rem)] text-text-tertiary">GL {DEPARTMENT_GL_RANGES[d]}</p>
              <ul className="mt-3 flex flex-col gap-1 text-[max(11px,0.75rem)]">
                {accts.map((a) => (
                  <li key={a.code} className="flex justify-between gap-3">
                    <span className="text-text-primary">
                      {a.code} {a.name}
                    </span>
                    <span className="text-text-secondary">{a.active ? "Active" : "Inactive"}</span>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>
      <Card className="p-0">
        <SectionHeader title="Locations" description="One Sage Intacct location per property." />
        <ul className="mt-4 grid grid-cols-1 sm:grid-cols-2">
          {sage.locations.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 border-t border-border px-5 py-2.5 text-[0.8125rem]">
              <span>
                <span className="tabular-nums text-text-tertiary">{l.id}</span> {l.name}
              </span>
              {l.active ? <Pill tone="positive">Active</Pill> : <Pill>Inactive</Pill>}
            </li>
          ))}
        </ul>
      </Card>
    </PageBody>
  );
}

const SOURCES = Object.keys(JOURNAL_SOURCE_LABEL) as JournalSource[];

export function SyncLogView() {
  const loading = useSimulatedLoading();
  const journal = useJournal();
  const { scope, setScope } = usePropertyScope();
  const { get, set } = useQueryParams();
  const source = get("source") ?? "";
  const rows = useMemo(() => journal.filter((l) => (!source || l.source === source) && (!scope || l.propertyCode === scope)), [journal, source, scope]);
  return (
    <PageBody>
      <PageHeader title="Sync Log" subtitle="One row per journal line sent to Sage Intacct." right={<PropertyScopePill />} />
      <div className="flex flex-wrap items-center gap-3">
        <Select aria-label="Source type" value={source} onChange={(e) => set({ source: e.target.value, page: null })}>
          <option value="">All source types</option>
          {SOURCES.map((s) => (
            <option key={s} value={s}>
              {JOURNAL_SOURCE_LABEL[s]}
            </option>
          ))}
        </Select>
        <Select aria-label="Property" value={scope ?? ""} onChange={(e) => setScope(e.target.value || null)}>
          <option value="">All properties</option>
          {PROPERTIES.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </Select>
        {source && <FilterChip label={`Source: ${JOURNAL_SOURCE_LABEL[source as JournalSource]}`} onRemove={() => set({ source: null })} />}
        {scope && <FilterChip label={`Property: ${propertyName(scope)}`} onRemove={() => setScope(null)} />}
      </div>
      <Card className="p-0">
        <SectionHeader title="Journal lines" description={`${formatNumber(rows.length)} lines`} />
        <div className="mt-4">
          <DataTable ariaLabel="Sync log" columns={journalColumns()} data={rows} rowKey={(l) => l.id} loading={loading} pageSize={25} initialSortKey="date" page={Number(get("page") ?? "1") || 1} onPageChange={(p) => set({ page: p === 1 ? null : p })} emptyMessage="No journal lines match these filters." />
        </div>
      </Card>
    </PageBody>
  );
}
