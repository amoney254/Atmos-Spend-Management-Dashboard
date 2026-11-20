"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Card } from "@/components/primitives/card";
import { Drawer } from "@/components/primitives/drawer";
import { Pill } from "@/components/primitives/pill";
import { UsageBar } from "@/components/primitives/usage-bar";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { useQueryParams } from "@/hooks/use-query-state";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDate, money } from "@/lib/format";
import { addDays } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { PROPERTIES } from "@/lib/data/properties";
import { BANK_ACCOUNT_PURPOSE_TEXT, BANK_NAME, PURPOSE_LABEL, virtualAccountLabel } from "@/lib/data/banking";
import { ROUTING_RULES } from "@/lib/logic/routing";
import { sum } from "@/lib/data/bills";
import { useBankAccounts, useVirtualAccountTxns, useVirtualAccounts } from "@/lib/stores/payments-store";
import { useScheduledFlows } from "@/lib/stores/derived";
import type { BankAccountPurpose, PropertyCode, VirtualAccount } from "@/lib/types";

const PURPOSES: BankAccountPurpose[] = ["operating", "payroll", "reserve"];

/** Link to a virtual account's drawer on Payments › Bank Accounts. */
export function virtualAccountHref(id: string): string {
  return `/payments/bank-accounts?account=${id}`;
}

function rulesFor(va: VirtualAccount): string[] {
  const text = (id: string) => ROUTING_RULES.find((r) => r.id === id)!.text;
  if (va.purpose === "payroll") return [text("payroll")];
  if (va.purpose === "reserve") return [text("capex"), text("flexpay")];
  if (va.propertyCode === "GROUP") return [text("allocated"), "Card statement autopay for shared virtual cards and reimbursement batches debit here."];
  return [text("default"), text("flexpay"), "Card statement autopay debits this property's share here."];
}

function Cell({ va, onOpen }: { va: VirtualAccount | undefined; onOpen: (id: string) => void }) {
  if (!va) return <span className="text-[max(11px,0.75rem)] text-text-tertiary">—</span>;
  return (
    <button type="button" onClick={() => onOpen(va.id)} aria-label={`${virtualAccountLabel(va)}, ${money(va.balance)}`} className="block w-full min-w-[9.375rem] rounded-md p-1 text-left hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
      <span className="block text-[0.8125rem] tabular-nums text-text-primary">{formatCurrency(va.balance)}</span>
      {va.limits.dailyOutgoing !== null ? (
        <UsageBar size="sm" used={va.usedToday} limit={va.limits.dailyOutgoing} ariaLabel={`${virtualAccountLabel(va)} outgoing today`} className="mt-1 max-w-[10rem]" />
      ) : (
        <span className="block text-[max(11px,0.6875rem)] text-text-tertiary">Payroll debits only</span>
      )}
    </button>
  );
}

export function BankAccountsView() {
  const banks = useBankAccounts();
  const accounts = useVirtualAccounts();
  const { get, set } = useQueryParams();
  const openId = get("account");
  const open = accounts.find((a) => a.id === openId) ?? null;
  const owners: (PropertyCode | "GROUP")[] = [...PROPERTIES.map((p) => p.code), "GROUP"];
  const find = (purpose: BankAccountPurpose, owner: PropertyCode | "GROUP") => accounts.find((a) => a.purpose === purpose && a.propertyCode === owner);

  return (
    <PageBody>
      <PageHeader title="Bank Accounts" subtitle={`${BANK_NAME} · ${banks.length} accounts · ${accounts.length} virtual accounts. Balances from the bank feed.`} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {banks.map((b) => (
          <Card key={b.id} className="p-5" data-testid="bank-account">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-[0.9375rem] font-medium text-text-primary">
                {b.name} <span className="tabular-nums text-text-tertiary">••{b.last4}</span>
              </h2>
              <Pill tone="positive">Connected</Pill>
            </div>
            <p className="mt-1 text-[max(11px,0.75rem)] text-text-secondary">{BANK_ACCOUNT_PURPOSE_TEXT[b.purpose]}</p>
            <p className="mt-4 text-[1.5rem] font-medium tabular-nums leading-none text-text-primary">{formatCurrency(b.balance)}</p>
            <p className="mt-1.5 text-[max(11px,0.75rem)] text-text-tertiary">{accounts.filter((a) => a.bankAccountId === b.id).length} virtual accounts</p>
          </Card>
        ))}
      </div>
      <Card className="p-0">
        <SectionHeader title="Virtual accounts" description="Balance and today's outgoing against the bank's daily limit. Select an account for details." />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-[0.8125rem]" aria-label="Virtual accounts">
            <thead>
              <tr className="border-b border-border text-left text-[max(11px,0.75rem)] font-normal text-text-tertiary">
                <th scope="col" className="px-5 py-2.5 font-medium">Property</th>
                {PURPOSES.map((p) => (
                  <th key={p} scope="col" className="px-3 py-2.5 font-medium">
                    {PURPOSE_LABEL[p]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {owners.map((o) => {
                const name = o === "GROUP" ? "Group · shared costs" : PROPERTIES.find((p) => p.code === o)!.name;
                return (
                  <tr key={o} className="border-b border-border align-top">
                    <th scope="row" className="px-5 py-3 text-left font-normal">
                      <span className="block text-text-primary">{name}</span>
                      <span className="block text-[max(11px,0.75rem)] text-text-tertiary">{o === "GROUP" ? "Operating only" : o}</span>
                    </th>
                    {PURPOSES.map((p) => (
                      <td key={p} className="px-3 py-2">
                        <Cell va={find(p, o)} onOpen={(id) => set({ account: id })} />
                      </td>
                    ))}
                  </tr>
                );
              })}
              <tr className="bg-surface-2 font-medium">
                <th scope="row" className="px-5 py-3 text-left">
                  Total
                </th>
                {PURPOSES.map((p) => (
                  <td key={p} className="px-4 py-3 tabular-nums">
                    {formatCurrency(sum(accounts.filter((a) => a.purpose === p).map((a) => a.balance)))}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
      <Drawer open={!!open} onClose={() => set({ account: null })} title={open ? virtualAccountLabel(open) : ""} subtitle={open ? `${BANK_NAME} · ${PURPOSE_LABEL[open.purpose]} ••${banks.find((b) => b.id === open.bankAccountId)?.last4}` : undefined} width={640}>
        {open && <VirtualAccountDetail va={open} />}
      </Drawer>
    </PageBody>
  );
}

function VirtualAccountDetail({ va }: { va: VirtualAccount }) {
  const txns = useVirtualAccountTxns();
  const flows = useScheduledFlows();
  const banks = useBankAccounts();
  const bank = banks.find((b) => b.id === va.bankAccountId)!;
  const recent = useMemo(() => txns.filter((t) => t.virtualAccountId === va.id).slice(0, 30), [txns, va.id]);
  const upcoming = flows.filter((f) => f.virtualAccountId === va.id && f.direction === "out" && f.date > TODAY && f.date <= addDays(TODAY, 28));
  const rows: [string, string][] = [
    ["Virtual account", `••${va.accountLast4}`],
    ["Routing", `••${bank.routingLast4}`],
    ["Balance", money(va.balance)],
    ["Available", money(va.availableBalance)],
    ["Status", va.status === "active" ? "Active" : "Frozen"],
  ];
  return (
    <div className="flex flex-col gap-6 text-[0.8125rem]">
      <dl className="grid grid-cols-2 gap-3">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="text-[max(11px,0.75rem)] text-text-tertiary">{k}</dt>
            <dd className="mt-0.5 tabular-nums text-text-primary">{v}</dd>
          </div>
        ))}
      </dl>
      <section>
        <h3 className="mb-2 text-[0.8125rem] font-medium">Bank limits</h3>
        {va.limits.dailyOutgoing === null ? (
          <p className="text-text-secondary">No vendor payments. Payroll debits only.</p>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-text-secondary">
              {money(va.limits.perPayment ?? 0)} per payment · {money(va.limits.dailyOutgoing)} per day
            </p>
            <UsageBar used={va.usedToday} limit={va.limits.dailyOutgoing} showLabel ariaLabel="Outgoing today" />
            <p className="text-[max(11px,0.75rem)] text-text-tertiary">Used today {money(va.usedToday)}</p>
          </div>
        )}
      </section>
      <section>
        <h3 className="mb-2 text-[0.8125rem] font-medium">Routing rules that use this account</h3>
        <ul className="flex list-disc flex-col gap-1 pl-4 text-text-secondary">
          {rulesFor(va).map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </section>
      <section>
        <h3 className="mb-2 text-[0.8125rem] font-medium">Scheduled debits, next 4 weeks</h3>
        {upcoming.length === 0 ? (
          <p className="text-text-secondary">None scheduled.</p>
        ) : (
          <ul className="flex flex-col">
            {upcoming.map((f, i) => (
              <li key={i} className="flex justify-between gap-3 border-t border-border py-2">
                <span className="text-text-primary">
                  {formatDate(f.date)} · {f.billId ? <Link href={`/billpay/bills/${f.billId}`} className="underline underline-offset-2">{f.description}</Link> : f.description}
                </span>
                <span className="tabular-nums text-text-primary">{money(f.amount)}</span>
              </li>
            ))}
            <li className="flex justify-between gap-3 border-t border-border py-2 font-medium">
              <span>Total</span>
              <span className="tabular-nums">{money(sum(upcoming.map((f) => f.amount)))}</span>
            </li>
          </ul>
        )}
      </section>
      <section>
        <h3 className="mb-2 text-[0.8125rem] font-medium">Last 30 transactions</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-[max(11px,0.75rem)]" aria-label="Virtual account transactions">
            <thead>
              <tr className="border-b border-border text-left text-[max(11px,0.75rem)] font-normal text-text-tertiary">
                <th scope="col" className="py-2 font-medium">Date</th>
                <th scope="col" className="py-2 font-medium">Description</th>
                <th scope="col" className="py-2 font-medium">Counterparty</th>
                <th scope="col" className="py-2 text-right font-medium">Amount</th>
                <th scope="col" className="py-2 text-right font-medium">Balance</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((t) => (
                <tr key={t.id} className="border-b border-border align-top">
                  <td className="whitespace-nowrap py-2 pr-2 tabular-nums">{formatDate(t.date)}</td>
                  <td className="py-2 pr-2">{t.billId ? <Link href={`/billpay/bills/${t.billId}`} className="underline underline-offset-2">{t.description}</Link> : t.description}{t.transferId && <span className="block text-[max(11px,0.6875rem)] text-text-tertiary">Transfer {t.transferId}</span>}</td>
                  <td className="py-2 pr-2 text-text-secondary">{t.counterparty}</td>
                  <td className={cn("whitespace-nowrap py-2 text-right tabular-nums", "text-text-primary")}>
                    {t.direction === "in" ? "+" : "−"}
                    {money(t.amount)}
                  </td>
                  <td className="whitespace-nowrap py-2 text-right tabular-nums text-text-secondary">{money(t.balanceAfter)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
