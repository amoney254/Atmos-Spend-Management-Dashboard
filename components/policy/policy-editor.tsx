"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { History } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Pill } from "@/components/primitives/pill";
import { Drawer } from "@/components/primitives/drawer";
import { DataTable, type Column } from "@/components/primitives/table";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { StatRow, StatTile } from "@/components/shared/stat-tile";
import { cn } from "@/lib/utils";
import { formatDate, formatNumber, formatTimestamp, money } from "@/lib/format";
import { actorName, CURRENT_USER_ID } from "@/lib/data/users";
import type { PolicyCheck, PolicyClause, PolicyResult, PolicyScope } from "@/lib/policy/types";
import { cardItemsInWindow, detailsStore, evaluateExpenses, evaluateTxns, policyInterpreter, savePolicyVersion, tripsStore, useCurrentPolicy, usePolicyVersions } from "@/lib/stores/policy-store";
import { useCardTxns } from "@/lib/stores/card-store";
import { useExpenses } from "@/lib/stores/expenses-store";
import { toast } from "@/lib/stores/toast-store";
import { POLICY_LABEL, PolicyPill, SourceChip } from "./policy-ui";

function money0(n: number) {
  return `$${new Intl.NumberFormat("en-US").format(n)}`;
}

/** Labelled facts for a mapped check: applies to, limit, requires. */
export function checkFacts(check: PolicyCheck): { appliesTo: string; limit: string; requires: string } {
  const a = check.appliesTo;
  const appliesTo = a.label ?? (a.kind === "everyone" ? "Everyone" : a.kind === "roles" ? a.roles.join(", ") : a.kind === "departments" ? a.departments.join(", ") : a.kind === "properties" ? a.properties.join(", ") : "Named cardholders");
  const l = check.limits;
  const limits = [l.perPurchase && `${money0(l.perPurchase)} each`, l.perPerson && `${money0(l.perPerson)} per person`, l.perDay && `${money0(l.perDay)} a day${l.perDayByCity ? ` (${Object.entries(l.perDayByCity).map(([c, v]) => `${money0(v)} in ${c}`).join(", ")})` : ""}`, l.perNight && `${money0(l.perNight)} a night`, l.perMonth && `${money0(l.perMonth)} a month`, l.perMile && "Mileage rate in policy settings"].filter(Boolean);
  const r = check.requirements;
  const reqs = [r.itemizedReceiptAbove !== undefined && `Itemized receipt over ${money0(r.itemizedReceiptAbove)}${r.receiptWithinDays ? ` within ${r.receiptWithinDays} days` : ""}`, r.receiptAbove !== undefined && `Receipt over ${money0(r.receiptAbove)}`, r.attendeeNames && "Attendee names", r.priorApprovalByRole && `${r.priorApprovalByRole} approval before purchase${r.priorApprovalAbove ? ` over ${money0(r.priorApprovalAbove)}` : ""}`, r.submitWithinDays && `Submitted within ${r.submitWithinDays} days`, ...check.conditions.map((c) => (c.kind === "group-on-books" ? `Group or banquet within ${c.daysBefore} days` : c.kind === "beo-bar-package" ? "BEO with a bar package" : c.kind === "business-trip-for-airport" ? "Calendar trip for airport rides" : c.kind === "hotelify-property-within-miles" ? `Hotelify property within ${c.miles} miles` : c.kind === "traveling-between-properties" ? "Travel between properties" : c.kind === "not-home-commute" ? "Not a commute to the home property" : "Same-city properties"))].filter(Boolean);
  return { appliesTo, limit: check.effect === "block" ? "Not allowed" : limits.join(" · ") || "None", requires: (reqs as string[]).join(" · ") || "Nothing extra" };
}

export function ClauseRow({ clause, onHover }: { clause: PolicyClause; onHover?: (c: PolicyClause | null) => void }) {
  const events = { onMouseEnter: () => onHover?.(clause), onMouseLeave: () => onHover?.(null), onFocus: () => onHover?.(clause), onBlur: () => onHover?.(null), tabIndex: 0 };
  if (!clause.check)
    return (
      <li {...events} className="rounded-lg border border-warning/30 bg-warning/5 p-3 outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
        <p className="text-[13px] text-warning">Sentence {clause.sentenceIndex} isn&apos;t mapped to a check.</p>
        <p className="mt-1 text-[12px] text-text-secondary">{clause.sourceText}</p>
        <p className="mt-1 text-[12px] text-text-tertiary">Nothing is enforced for this sentence until it is rewritten.</p>
      </li>
    );
  const f = checkFacts(clause.check);
  return (
    <li {...events} className="rounded-lg border border-border bg-surface-elevated p-3 outline-none hover:border-border-strong focus-visible:ring-2 focus-visible:ring-text-primary/30">
      <p className="text-[13px] text-text-primary">
        <span className="mr-2 tabular-nums text-text-tertiary">{clause.sentenceIndex}</span>
        {clause.check.summary}
      </p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]">
        <dt className="text-text-tertiary">Applies to</dt>
        <dd className="text-text-secondary">{f.appliesTo}</dd>
        <dt className="text-text-tertiary">Limit</dt>
        <dd className="text-text-secondary">{f.limit}</dd>
        <dt className="text-text-tertiary">Requires</dt>
        <dd className="text-text-secondary">{f.requires}</dd>
        {clause.check.context && clause.check.context.length > 0 && (
          <>
            <dt className="text-text-tertiary">Uses context from</dt>
            <dd className="flex flex-wrap gap-1">
              {clause.check.context.map((s) => (
                <SourceChip key={s} source={s} />
              ))}
            </dd>
          </>
        )}
      </dl>
    </li>
  );
}

/** Line diff (LCS) between two versions. */
export function lineDiff(a: string, b: string): { type: "same" | "added" | "removed"; text: string }[] {
  const x = a.split("\n");
  const y = b.split("\n");
  const dp = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: { type: "same" | "added" | "removed"; text: string }[] = [];
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) {
      out.push({ type: "same", text: x[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ type: "removed", text: x[i++] });
    else out.push({ type: "added", text: y[j++] });
  }
  while (i < x.length) out.push({ type: "removed", text: x[i++] });
  while (j < y.length) out.push({ type: "added", text: y[j++] });
  return out;
}

type ChangedRow = { id: string; date: string; merchant: string; person: string; amount: number; before: PolicyResult; after: PolicyResult; clause: string };

/** Debounced interpretation: re-reads the text 400 ms after typing stops. */
function useInterpreted(text: string, ms = 400): PolicyClause[] {
  const [clauses, setClauses] = useState(() => policyInterpreter.interpret(text));
  useEffect(() => {
    const t = setTimeout(() => setClauses(policyInterpreter.interpret(text)), ms);
    return () => clearTimeout(t);
  }, [text, ms]);
  return clauses;
}

export function PolicyEditor({ scope, title, controls }: { scope: Exclude<PolicyScope, "approvals">; title: string; controls?: React.ReactNode }) {
  const { doc, clauses: currentClauses } = useCurrentPolicy(scope);
  const versions = usePolicyVersions().filter((d) => d.scope === scope).sort((a, b) => b.version - a.version);
  const [text, setText] = useState(doc.text);
  const [baseVersion, setBaseVersion] = useState(doc.version);
  if (baseVersion !== doc.version) {
    setBaseVersion(doc.version);
    setText(doc.text);
  }
  const clauses = useInterpreted(text);
  const [hover, setHover] = useState<PolicyClause | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  const txns = useCardTxns();
  const expenses = useExpenses();
  const details = detailsStore.useStore();
  const trips = tripsStore.useStore();
  const dirty = text !== doc.text;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;

  const test = useMemo(() => {
    const evalWith = (cl: PolicyClause[]) => (scope === "card" ? evaluateTxns(txns, cl, details, trips) : evaluateExpenses(expenses, cl, details, trips));
    const before = evalWith(currentClauses);
    const after = evalWith(clauses);
    const counts = { within: 0, "needs-info": 0, outside: 0 };
    const changed: ChangedRow[] = [];
    const rows = scope === "card" ? cardItemsInWindow(txns).map((t) => ({ id: t.id, date: t.date, merchant: t.merchant, person: t.cardholderName, amount: t.amount })) : expenses.map((e) => ({ id: e.id, date: e.date, merchant: e.merchant, person: e.employeeName, amount: e.amount }));
    for (const r of rows) {
      const a = after.get(r.id)!;
      const b = before.get(r.id)!;
      if (a.status !== "overridden") counts[a.status]++;
      if (a.status !== b.status) changed.push({ ...r, before: b, after: a, clause: (a.clauseIds[0] ?? b.clauseIds[0] ?? "").replace("s", "Sentence ") });
    }
    return { counts, changed, total: rows.length };
  }, [scope, txns, expenses, details, trips, currentClauses, clauses]);

  const highlight = hover ? { start: hover.start, end: hover.end } : null;
  const changedCols: Column<ChangedRow>[] = [
    { key: "date", header: "Date", render: (r) => formatDate(r.date), sortValue: (r) => r.date },
    { key: "merchant", header: "Merchant", render: (r) => r.merchant },
    { key: "person", header: scope === "card" ? "Cardholder" : "Employee", render: (r) => r.person },
    { key: "amount", header: "Amount", align: "right", render: (r) => money(r.amount) },
    { key: "before", header: "Current result", render: (r) => <PolicyPill status={r.before.status} /> },
    { key: "after", header: "Result with edits", render: (r) => <PolicyPill status={r.after.status} /> },
    { key: "clause", header: "Clause", render: (r) => r.clause || "—" },
  ];

  return (
    <PageBody>
      <PageHeader
        title={title}
        subtitle="Written in plain English. Atmos checks every transaction against it."
        right={
          <>
            <Pill>
              v{doc.version} · {formatDate(doc.editedAt)} · {actorName(doc.editedBy)}
            </Pill>
            <Button onClick={() => setHistoryOpen(true)}>
              <History size={14} />
              History
            </Button>
          </>
        }
      />
      <div className="flex flex-wrap items-start gap-6">
        <Card className="min-w-0 flex-[3] basis-[420px] p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Policy</h2>
            <span className="text-[12px] text-text-tertiary">
              {formatNumber(words)} words{dirty && <span className="ml-2 text-warning">· Unsaved changes</span>}
            </span>
          </div>
          <div className="relative isolate">
            <div ref={overlayRef} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words rounded-lg border border-transparent p-5 text-[14px] leading-relaxed text-transparent">
              {highlight ? (
                <>
                  {text.slice(0, highlight.start)}
                  <mark className="rounded bg-warning/20 text-transparent">{text.slice(highlight.start, highlight.end)}</mark>
                  {text.slice(highlight.end)}
                </>
              ) : (
                text
              )}
            </div>
            <textarea
              aria-label={`${title} text`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onScroll={(e) => {
                if (overlayRef.current) overlayRef.current.scrollTop = e.currentTarget.scrollTop;
              }}
              spellCheck
              className="relative block min-h-[420px] w-full resize-y rounded-lg border border-border bg-transparent p-5 text-[14px] leading-relaxed text-text-primary focus:border-text-tertiary focus:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
            />
            <div aria-hidden className="absolute inset-0 -z-10 rounded-lg bg-surface-elevated" />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button disabled={!dirty} onClick={() => setText(doc.text)}>
              Discard changes
            </Button>
            <Button
              variant="primary"
              disabled={!dirty}
              onClick={() => {
                const v = savePolicyVersion(scope, text, CURRENT_USER_ID);
                toast(`Policy v${v.version} saved. ${formatNumber(test.total)} ${scope === "card" ? "transactions" : "expenses"} re-checked.`);
              }}
            >
              Save and apply
            </Button>
          </div>
        </Card>
        <Card className="min-w-0 flex-[2] basis-[320px] p-5">
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">How Atmos reads this</h2>
          <p className="mt-0.5 text-[12px] text-text-tertiary">
            {clauses.filter((c) => c.check).length} of {clauses.length} sentences mapped to checks
          </p>
          <ol className="mt-4 flex flex-col gap-2">
            {clauses.map((c) => (
              <ClauseRow key={`${c.id}-${c.sourceText}`} clause={c} onHover={setHover} />
            ))}
          </ol>
        </Card>
      </div>
      <Card className="p-0">
        <SectionHeader title="Test against the last 90 days" description={`${formatNumber(test.total)} ${scope === "card" ? "transactions" : "expenses"} evaluated with the text above${dirty ? ", including unsaved edits" : ""}`} />
        <div className="mt-4 px-5">
          <StatRow>
            <StatTile label={POLICY_LABEL.within} value={formatNumber(test.counts.within)} />
            <StatTile label={POLICY_LABEL["needs-info"]} value={formatNumber(test.counts["needs-info"])} />
            <StatTile label={POLICY_LABEL.outside} value={formatNumber(test.counts.outside)} />
            <StatTile label="Changed from current policy" value={formatNumber(test.changed.length)} />
          </StatRow>
        </div>
        <div className="mt-4">
          <DataTable ariaLabel="Changed results" columns={changedCols} data={test.changed} rowKey={(r) => r.id} pageSize={10} initialSortKey="date" emptyMessage="No results change with these edits." />
        </div>
      </Card>
      {controls}
      <Drawer open={historyOpen} onClose={() => setHistoryOpen(false)} title={`${title} history`} width={560}>
        <ol className="flex flex-col gap-6">
          {versions.map((v, i) => {
            const prev = versions[i + 1];
            return (
              <li key={v.id}>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[13px] font-medium">
                    v{v.version}
                    <span className="ml-2 font-normal text-text-secondary">
                      {actorName(v.editedBy)} · {formatTimestamp(v.editedAt)}
                    </span>
                  </p>
                  {v.version !== doc.version && (
                    <Button
                      size="sm"
                      onClick={() => {
                        const n = savePolicyVersion(scope, v.text, CURRENT_USER_ID);
                        toast(`Restored v${v.version} as v${n.version}.`);
                        setHistoryOpen(false);
                      }}
                    >
                      Restore this version
                    </Button>
                  )}
                </div>
                <div className="mt-2 overflow-hidden rounded-lg border border-border text-[12px] leading-relaxed">
                  {(prev ? lineDiff(prev.text, v.text) : v.text.split("\n").map((text) => ({ type: "same" as const, text }))).map((l, k) => (
                    <p key={k} className={cn("px-3 py-0.5", l.type === "added" && "bg-positive/10 text-text-primary", l.type === "removed" && "bg-negative/10 text-text-secondary line-through", l.type === "same" && "text-text-secondary")}>
                      {l.type === "added" ? "+ " : l.type === "removed" ? "− " : "  "}
                      {l.text}
                    </p>
                  ))}
                </div>
              </li>
            );
          })}
        </ol>
      </Drawer>
    </PageBody>
  );
}
