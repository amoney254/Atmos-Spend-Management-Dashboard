"use client";

import { AgentTimeline } from "@/components/agents/agent-timeline";
import { useFollowUpFor } from "@/lib/stores/agents-store";

import { UsageBar } from "@/components/primitives/usage-bar";
import { useMemo } from "react";
import Link from "next/link";
import {
  FileText,
  MessageSquare,
  Receipt as ReceiptIcon,
  SearchX,
  Tags,
  UploadCloud,
} from "lucide-react";
import { Card, CardLabel } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { KpiNumber } from "@/components/primitives/kpi-number";
import { Input, Select, Field } from "@/components/primitives/input";
import { FilterChip } from "@/components/primitives/filter-chip";
import {
  CardSpendSelects,
  NoMatchingSpend,
  UsaliChips,
  useCardSpendFilters,
} from "./spend-filters";
import { DataTable, type Column } from "@/components/primitives/table";
import { Pill, StatusDot, type PillTone } from "@/components/primitives/pill";
import { Tooltip } from "@/components/primitives/tooltip";
import { Avatar } from "@/components/primitives/avatar";
import { Drawer } from "@/components/primitives/drawer";
import { EmptyState } from "@/components/primitives/empty-state";
import { PageHeader, SectionHeader } from "@/components/shared/page-header";
import { PageTabs } from "@/components/shared/page-tabs";
import { DateRangePill } from "@/components/shared/date-range-pill";
import {
  PropertyScopePill,
  usePropertyScope,
} from "@/components/shared/property-scope-pill";
import { ScopedNote, ViewBody } from "@/components/shared/embedded";
import { useQueryParams } from "@/hooks/use-query-state";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { cn } from "@/lib/utils";
import {
  formatCurrency,
  formatDateLong,
  formatWeekday,
  money,
} from "@/lib/format";
import { TODAY } from "@/lib/seed/now";
import {
  dateRangeFor,
  isDateRangeKey,
  type DateRangeKey,
} from "@/lib/date-range";
import {
  DEPARTMENT_LABEL,
  DEPARTMENT_SHORT,
} from "@/lib/config/usali";
import { departmentOfGl } from "@/lib/data/accounts";
import { DEPT_COLOR } from "@/lib/card-art";
import { GlSelect } from "@/components/shared/gl-select";
import { PROPERTIES, propertyName } from "@/lib/data/properties";
import {
  TXN_STATUS_LABEL,
  txnDisplayStatus,
  txnMissing,
  txnOwnerLabel,
  type TxnDisplayStatus,
} from "@/lib/data/card";
import { updateTxn, useCards, useCardTxns } from "@/lib/stores/card-store";
import { useAutopay } from "@/lib/stores/payments-store";
import { useCardBalance } from "@/lib/stores/derived";
import { toast } from "@/lib/stores/toast-store";
import {
  detailsStore,
  recheck,
  useCardPolicyResults,
  useCurrentPolicy,
} from "@/lib/stores/policy-store";
import { txnItem } from "@/lib/policy/context";
import type { PolicyResult } from "@/lib/policy/types";
import { PolicyPill, PolicySection } from "@/components/policy/policy-ui";
import type { CardTransaction, PropertyCode } from "@/lib/types";

type Tab =
  | "overview"
  | "missing"
  | "flagged"
  | "outside"
  | "needs-info"
  | "complete";
const TABS: Tab[] = [
  "overview",
  "missing",
  "flagged",
  "outside",
  "needs-info",
  "complete",
];
const TAB_LABEL: Record<Tab, string> = {
  overview: "Overview",
  missing: "Missing items",
  flagged: "Flagged",
  outside: "Outside policy",
  "needs-info": "Needs information",
  complete: "Requirements complete",
};
const STATUS_TONE: Record<TxnDisplayStatus, PillTone> = {
  pending: "neutral",
  cleared: "positive",
  declined: "negative",
  "missing-items": "warning",
};

export function TxnStatusPill({ t }: { t: CardTransaction }) {
  const s = txnDisplayStatus(t);
  return (
    <Pill tone={STATUS_TONE[s]}>
      {s === "pending" && <StatusDot tone="neutral" />}
      {TXN_STATUS_LABEL[s]}
    </Pill>
  );
}

function ItemIcons({ t }: { t: CardTransaction }) {
  if (t.status === "declined")
    return <span className="text-[12px] text-text-tertiary">—</span>;
  const items: {
    key: string;
    Icon: typeof ReceiptIcon;
    done: boolean;
    label: string;
  }[] = [
    {
      key: "r",
      Icon: ReceiptIcon,
      done: !t.receiptRequired || t.receipt,
      label: t.receiptRequired
        ? t.receipt
          ? "Receipt attached"
          : "Receipt missing"
        : "Receipt not required",
    },
    {
      key: "m",
      Icon: MessageSquare,
      done: !t.memoRequired || !!t.memo,
      label: t.memoRequired
        ? t.memo
          ? "Memo added"
          : "Memo missing"
        : "Memo not required",
    },
    {
      key: "g",
      Icon: Tags,
      done: !!t.glAccount,
      label: t.glAccount ? `GL ${t.glAccount}` : "GL coding missing",
    },
  ];
  return (
    <span className="flex items-center gap-2">
      {items.map(({ key, Icon, done, label }) => (
        <Tooltip key={key} label={label}>
          <Icon
            size={14}
            className={done ? "text-text-primary" : "text-warning"}
            aria-label={label}
          />
        </Tooltip>
      ))}
    </span>
  );
}

export function txnColumns(
  results?: Map<string, PolicyResult>,
): Column<CardTransaction>[] {
  const policyCol: Column<CardTransaction>[] = results
    ? [
        {
          key: "policy",
          header: "Policy",
          render: (t) => {
            const r = results.get(t.id);
            return r ? (
              <PolicyPill status={r.status} />
            ) : (
              <span className="text-[12px] text-text-tertiary">—</span>
            );
          },
          sortValue: (t) => results.get(t.id)?.status ?? "",
        },
      ]
    : [];
  return [
    {
      key: "merchant",
      header: "Merchant",
      render: (t) => (
        <span className="flex min-w-[180px] items-center gap-2.5">
          <Avatar name={t.merchant} />
          <span>
            <span className="block font-medium text-text-primary">
              {t.merchant}
            </span>
            <span className="flex items-center gap-1.5 whitespace-nowrap text-[12px] text-text-tertiary">
              {t.category} ·
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: DEPT_COLOR[t.department] }}
                aria-hidden
              />
              {DEPARTMENT_SHORT[t.department]}
            </span>
          </span>
        </span>
      ),
      sortValue: (t) => t.merchant,
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      render: (t) => (
        <span
          className={cn(
            "whitespace-nowrap",
            t.status === "declined" && "text-text-tertiary line-through",
          )}
        >
          {money(t.amount)}
        </span>
      ),
      sortValue: (t) => t.amount,
    },
    {
      key: "date",
      header: "Date",
      render: (t) => (
        <span className="block whitespace-nowrap">
          <span className="block text-[11px] text-text-tertiary">
            {formatWeekday(t.date)}
          </span>
          <span className="block">{formatDateLong(t.date)}</span>
        </span>
      ),
      sortValue: (t) => t.date + t.time,
    },
    { key: "items", header: "Items", render: (t) => <ItemIcons t={t} /> },
    {
      key: "status",
      header: "Status",
      render: (t) => (
        <span className="block">
          <TxnStatusPill t={t} />
          {t.declineReason && (
            <span className="mt-0.5 block whitespace-nowrap text-[12px] text-negative">
              {t.declineReason}
            </span>
          )}
        </span>
      ),
    },
    ...policyCol,
    {
      key: "holder",
      header: "Cardholder",
      render: (t) => (
        <span className="flex min-w-[150px] items-center gap-2">
          <Avatar name={t.cardholderName} size="sm" />
          {t.cardholderName}
        </span>
      ),
      sortValue: (t) => t.cardholderName,
    },
    {
      key: "card",
      header: "Card",
      render: (t) => (
        <span className="flex items-center gap-1.5 whitespace-nowrap tabular-nums">
          •••• {t.cardLast4}
          {isVirtualCardId(t.cardId) && (
            <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-text-secondary">
              Virtual
            </span>
          )}
        </span>
      ),
    },
    {
      key: "property",
      header: "Property",
      render: (t) => <TxnOwnerCell t={t} />,
    },
  ];
}

export function isVirtualCardId(id: string): boolean {
  return id.startsWith("VC-");
}

function splitText(t: CardTransaction): string {
  return (t.allocationSplits ?? [])
    .map((s) => `${s.propertyCode} ${money(s.amount)}`)
    .join("\n");
}

/** Property cell; allocated virtual-card charges show "Portfolio · 12 properties" with the split in a tooltip. */
export function TxnOwnerCell({ t }: { t: CardTransaction }) {
  const label = txnOwnerLabel(t, (c) =>
    propertyName(c).replace("Hotelify ", ""),
  );
  if (!t.allocationSplits)
    return <span className="whitespace-nowrap">{label}</span>;
  return (
    <Tooltip title={`Split by rooms · ${money(t.amount)}`} label={splitText(t)}>
      <span
        className="whitespace-nowrap underline decoration-dotted underline-offset-2"
        tabIndex={0}
      >
        {label}
      </span>
    </Tooltip>
  );
}

export function TxnDrawer({
  txn,
  onClose,
}: {
  txn: CardTransaction | null;
  onClose: () => void;
}) {
  const results = useCardPolicyResults();
  const { doc, clauses } = useCurrentPolicy("card");
  const details = detailsStore.useStore();
  const t = txn;
  const followUp = useFollowUpFor(t?.id);
  return (
    <Drawer
      open={!!t}
      onClose={onClose}
      title={t ? `${money(t.amount)} · ${t.merchant}` : ""}
      subtitle={
        t
          ? `${formatDateLong(t.date)}, ${t.time} · •••• ${t.cardLast4} · ${t.cardholderName}`
          : undefined
      }
    >
      {t && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <TxnStatusPill t={t} />
            {t.flagged && <Pill tone="negative">{t.flagReason}</Pill>}
          </div>
          {t.declineReason && (
            <p className="text-[13px] text-negative">
              Declined · {t.declineReason}
            </p>
          )}
          <div>
            <p className="mb-1.5 text-[12px] text-text-secondary">Receipt</p>
            {t.receipt ? (
              <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-2 px-3 py-2.5 text-[13px]">
                <span className="flex items-center gap-2 text-text-primary">
                  <FileText size={14} /> Receipt attached
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => updateTxn(t.id, { receipt: false })}
                >
                  Remove
                </Button>
              </div>
            ) : (
              <label className="flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border border-dashed border-border-strong bg-surface-1 px-4 py-6 text-center text-[12px] text-text-secondary hover:border-text-tertiary">
                <UploadCloud size={18} className="text-text-tertiary" />
                Drop a receipt or choose a file
                <input
                  type="file"
                  accept="image/*,.pdf"
                  className="sr-only"
                  onChange={() => {
                    updateTxn(t.id, { receipt: true });
                    recheck(t.id, "card");
                    toast("Receipt attached.");
                  }}
                />
              </label>
            )}
          </div>
          {followUp && (
            <section aria-label="Atmos receipt follow-up">
              <p className="mb-2 text-[12px] text-text-secondary">{followUp.status === "received" ? "Atmos collected the receipt" : "Atmos is on it"}</p>
              <AgentTimeline followUp={followUp} />
            </section>
          )}
          <Field
            label={`Memo${t.memoRequired ? " (required)" : ""}`}
            htmlFor={`memo-${t.id}`}
          >
            <Input
              id={`memo-${t.id}`}
              value={t.memo ?? ""}
              placeholder="What was this for"
              onChange={(e) =>
                updateTxn(t.id, { memo: e.target.value || null })
              }
            />
          </Field>
          <Field
            label="GL account"
            htmlFor={`gl-${t.id}`}
            hint={
              t.glAccount
                ? DEPARTMENT_LABEL[departmentOfGl(t.glAccount)]
                : undefined
            }
          >
            <GlSelect
              id={`gl-${t.id}`}
              value={t.glAccount ?? ""}
              includeCapex={false}
              onChange={(code) =>
                updateTxn(t.id, {
                  glAccount: code || null,
                  department: code ? departmentOfGl(code) : t.department,
                })
              }
            />
          </Field>
          {t.propertyCode === "GROUP" ? (
            <div className="text-[13px]">
              <p className="mb-1.5 text-[12px] text-text-secondary">Property</p>
              <p className="text-text-primary">
                {txnOwnerLabel(t, propertyName)}
              </p>
              <p className="mt-0.5 text-[12px] text-text-tertiary">
                Coded from the virtual card
                {t.allocationSplits ? ", split by rooms" : ""}
              </p>
              {t.allocationSplits && (
                <ul
                  className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[12px]"
                  aria-label="Allocation"
                >
                  {t.allocationSplits.map((s) => (
                    <li
                      key={s.propertyCode}
                      className="flex justify-between gap-2"
                    >
                      <span className="text-text-secondary">
                        {s.propertyCode}
                      </span>
                      <span className="tabular-nums text-text-primary">
                        {money(s.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <Field label="Property" htmlFor={`prop-${t.id}`}>
              <Select
                id={`prop-${t.id}`}
                value={t.propertyCode}
                onChange={(e) =>
                  updateTxn(t.id, {
                    propertyCode: e.target.value as PropertyCode,
                  })
                }
              >
                {PROPERTIES.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {t.receiptSource === "vendor-email" && (
            <p className="text-[12px] text-text-tertiary">
              Receipt from vendor email
            </p>
          )}
          {t.status !== "declined" && (
            <div className="rounded-lg bg-surface-2 p-3 text-[13px] text-text-primary">
              Cash back {money(t.cashBack)}
            </div>
          )}
          <PolicySection
            item={txnItem(t, details[t.id])}
            result={results.get(t.id)}
            doc={doc}
            clauses={clauses}
          />
        </div>
      )}
    </Drawer>
  );
}

export function TransactionsView({
  lockedPropertyCode,
}: { lockedPropertyCode?: PropertyCode } = {}) {
  const loading = useSimulatedLoading();
  const txns = useCardTxns();
  const cards = useCards();
  const balance = useCardBalance();
  const policy = useCardPolicyResults();
  const autopay = useAutopay();
  const { scope: urlScope, setScope } = usePropertyScope();
  const locked = !!lockedPropertyCode;
  const scope = lockedPropertyCode ?? urlScope;
  const tabKey = locked ? "view" : "tab";
  const scopeLimit = scope
    ? balance.byProperty.find((p) => p.owner === scope)
    : undefined;
  const { get, set } = useQueryParams();
  const tab = (TABS as string[]).includes(get(tabKey) ?? "")
    ? (get(tabKey) as Tab)
    : "overview";
  const q = get("q") ?? "";
  const status = get("status") ?? "";
  const cardId = get("card") ?? "";
  const cardKind = get("cardType") ?? "";
  const spendFilters = useCardSpendFilters();
  const rangeKey: DateRangeKey = isDateRangeKey(get("range"))
    ? (get("range") as DateRangeKey)
    : "mtd";
  const openId = get("txn");
  const range = dateRangeFor(rangeKey, TODAY);

  const { apply: applySpend } = spendFilters;
  const base = useMemo(
    () =>
      applySpend(
        txns.filter(
          (t) =>
            (!scope || t.propertyCode === scope) &&
            t.date >= range.start &&
            t.date <= range.end,
        ),
      ),
    [txns, scope, range.start, range.end, applySpend],
  );
  const inTab = (t: CardTransaction, tb: Tab) => {
    const p = policy.get(t.id)?.status;
    if (tb === "overview") return true;
    if (tb === "missing") return txnMissing(t).length > 0;
    if (tb === "flagged") return t.flagged || p === "outside";
    if (tb === "outside") return p === "outside";
    if (tb === "needs-info") return p === "needs-info";
    return t.status !== "declined" && txnMissing(t).length === 0;
  };
  const counts = Object.fromEntries(
    TABS.map((tb) => [tb, base.filter((t) => inTab(t, tb)).length]),
  ) as Record<Tab, number>;
  const rows = base.filter((t) => {
    if (!inTab(t, tab)) return false;
    if (status && txnDisplayStatus(t) !== status) return false;
    if (cardId && t.cardId !== cardId) return false;
    if (cardKind && (cardKind === "virtual") !== isVirtualCardId(t.cardId))
      return false;
    if (
      q &&
      !`${t.merchant} ${t.category} ${t.cardholderName} ${t.amount.toFixed(2)} ${t.cardLast4}`
        .toLowerCase()
        .includes(q.toLowerCase())
    )
      return false;
    return true;
  });
  const chips: { k: string; label: string; clear: () => void }[] = [];
  if (scope && !locked)
    chips.push({
      k: "p",
      label: `Property: ${propertyName(scope)}`,
      clear: () => setScope(null),
    });
  if (status)
    chips.push({
      k: "s",
      label: `Status: ${TXN_STATUS_LABEL[status as TxnDisplayStatus]}`,
      clear: () => set({ status: null }),
    });
  if (cardId)
    chips.push({
      k: "c",
      label: `Card: •••• ${cards.find((c) => c.id === cardId)?.last4}`,
      clear: () => set({ card: null }),
    });
  if (cardKind)
    chips.push({
      k: "ct",
      label: `Card type: ${cardKind === "virtual" ? "Virtual" : "Physical"}`,
      clear: () => set({ cardType: null }),
    });
  chips.push(...spendFilters.chips);
  if (q)
    chips.push({
      k: "q",
      label: `Search: ${q}`,
      clear: () => set({ q: null }),
    });
  const clearAll = () => {
    if (!locked) setScope(null);
    set({
      status: null,
      holder: null,
      card: null,
      cardType: null,
      dept: null,
      category: null,
      team: null,
      q: null,
      page: null,
    });
  };

  return (
    <ViewBody embedded={locked}>
      {!locked && (
        <PageHeader
          title="Transactions"
          subtitle="Atmos Corporate Card spend across every property."
          right={<PropertyScopePill />}
        />
      )}
      {!locked && (
        <Card className="flex flex-wrap items-end justify-between gap-6 p-5">
          <div className="min-w-[260px] flex-1">
            <CardLabel>Current balance</CardLabel>
            <div className="mt-2">
              <KpiNumber size="tile">{money(balance.balance)}</KpiNumber>
            </div>
            <p className="mt-1 text-[12px] text-text-tertiary">
              {money(balance.pending)} pending
            </p>
            <div className="mt-4 max-w-md">
              <UsageBar
                used={balance.balance}
                limit={balance.limit}
                ariaLabel="Atmos Corporate Card balance against the card limit"
              />
            </div>
            <p className="mt-1.5 text-[12px] text-text-secondary">
              Available credit {formatCurrency(balance.available)} of{" "}
              {formatCurrency(balance.limit)}
            </p>
            {scopeLimit && (
              <div className="mt-4 max-w-md" data-testid="property-sub-limit">
                <p className="mb-1.5 text-[12px] text-text-secondary">
                  {scopeLimit.name} sub-limit
                </p>
                <UsageBar
                  used={scopeLimit.used}
                  limit={scopeLimit.limit}
                  showLabel
                  ariaLabel={`${scopeLimit.name} card spend against its sub-limit`}
                />
              </div>
            )}
          </div>
          <dl className="grid grid-cols-3 gap-6 text-[13px]">
            <div>
              <dt className="text-[12px] text-text-tertiary">
                Statement closes
              </dt>
              <dd className="text-text-primary">
                {formatDateLong(balance.closesOn)}
              </dd>
            </div>
            <div>
              <dt className="text-[12px] text-text-tertiary">Payment due</dt>
              <dd className="text-text-primary">
                {formatDateLong(balance.dueDate)}
              </dd>
            </div>
            <div>
              <dt className="text-[12px] text-text-tertiary">Autopay</dt>
              <dd className="text-text-primary">
                {autopay.cardStatements ? "On · pay in full" : "Off"}
              </dd>
            </div>
          </dl>
          <div className="flex gap-2">
            <Link
              href="/payments/new"
              className="inline-flex h-9 items-center rounded-lg bg-text-primary px-4 text-sm font-medium text-white hover:bg-text-primary/90"
            >
              Make a payment
            </Link>
            <Link
              href="/card/statements"
              className="inline-flex h-9 items-center rounded-lg border border-border-strong bg-surface-2 px-4 text-sm font-medium text-text-primary hover:border-text-tertiary"
            >
              Statements
            </Link>
          </div>
        </Card>
      )}

      <PageTabs
        tabs={TABS.map((tb) => ({
          id: tb,
          label: TAB_LABEL[tb],
          count: counts[tb],
        }))}
        active={tab}
        onChange={(tb) =>
          set({ [tabKey]: tb === "overview" ? null : tb, page: null })
        }
      />

      <UsaliChips
        filters={spendFilters.filters}
        onChange={(dept) => spendFilters.update({ dept })}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Input
          aria-label="Search transactions"
          placeholder="Search merchant, amount or card"
          className="w-64"
          value={q}
          onChange={(e) => set({ q: e.target.value, page: null })}
        />
        <Select
          aria-label="Status"
          value={status}
          onChange={(e) => set({ status: e.target.value, page: null })}
        >
          <option value="">Any status</option>
          {(Object.keys(TXN_STATUS_LABEL) as TxnDisplayStatus[]).map((s) => (
            <option key={s} value={s}>
              {TXN_STATUS_LABEL[s]}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Card"
          value={cardId}
          onChange={(e) => set({ card: e.target.value, page: null })}
        >
          <option value="">All cards</option>
          {cards.map((c) => (
            <option key={c.id} value={c.id}>
              •••• {c.last4} · {c.nickname}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Card type"
          value={cardKind}
          onChange={(e) =>
            set({ cardType: e.target.value || null, page: null })
          }
        >
          <option value="">All card types</option>
          <option value="physical">Physical</option>
          <option value="virtual">Virtual</option>
        </Select>
        <CardSpendSelects f={spendFilters} />
        {!locked && (
          <Select
            aria-label="Property"
            value={scope ?? ""}
            onChange={(e) => setScope(e.target.value || null)}
          >
            <option value="">All properties</option>
            {PROPERTIES.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </Select>
        )}
        {!locked && (
          <DateRangePill
            value={rangeKey}
            onChange={(v) => set({ range: v === "mtd" ? null : v, page: null })}
          />
        )}
        {chips.map((c) => (
          <FilterChip key={c.k} label={c.label} onRemove={c.clear} />
        ))}
        {chips.length > 0 && (
          <button
            type="button"
            onClick={clearAll}
            className="text-[12px] text-text-secondary hover:text-text-primary"
          >
            Clear all
          </button>
        )}
      </div>

      {locked && <ScopedNote code={lockedPropertyCode!} />}
      {spendFilters.active && base.length === 0 ? (
        <NoMatchingSpend onClear={clearAll} />
      ) : (
        <Card className="p-0">
          <SectionHeader
            title={TAB_LABEL[tab]}
            description={`${rows.length} transactions · ${money(rows.filter((t) => t.status !== "declined").reduce((s, t) => s + t.amount, 0))} · ${range.label}`}
          />
          <div className="mt-4">
            <DataTable
              ariaLabel="Card transactions"
              columns={txnColumns(policy).filter(
                (c) => !locked || c.key !== "property",
              )}
              data={rows}
              rowKey={(t) => t.id}
              loading={loading}
              pageSize={25}
              sort={{
                key: get("sort") ?? "date",
                dir: get("dir") === "asc" ? "asc" : "desc",
              }}
              onSortChange={(s) =>
                set({
                  sort: s.key === "date" ? null : s.key,
                  dir: s.dir === "desc" ? null : s.dir,
                })
              }
              page={Number(get("page") ?? "1") || 1}
              onPageChange={(p) => set({ page: p === 1 ? null : p })}
              onRowClick={(t) => set({ txn: t.id })}
              emptyContent={
                <EmptyState
                  bare
                  icon={SearchX}
                  title="No transactions match these filters"
                  action={
                    <Button size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  }
                />
              }
            />
          </div>
        </Card>
      )}
      <TxnDrawer
        txn={txns.find((t) => t.id === openId) ?? null}
        onClose={() => set({ txn: null })}
      />
    </ViewBody>
  );
}
