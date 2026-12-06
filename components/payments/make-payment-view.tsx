"use client";

import { LAUNCH_FEATURES } from "@/lib/launch-scope";

import { PayButton } from "@/components/primitives/pay-button";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Checkbox } from "@/components/primitives/checkbox";
import { Radio } from "@/components/primitives/radio";
import { Input } from "@/components/primitives/input";
import { DatePicker } from "@/components/primitives/date-picker";
import { Modal } from "@/components/primitives/modal";
import { UsageBar } from "@/components/primitives/usage-bar";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { cn } from "@/lib/utils";
import { formatDate, formatDateLong, money } from "@/lib/format";
import { SEED_NOW } from "@/lib/seed/now";
import { actionTimestamp } from "@/lib/seed/clock";
import { earliestPayDate } from "@/lib/logic/business-days";
import { COURTESY_NOTE, defaultStatementPayDate, processingDateAt } from "@/lib/logic/statement-dates";
import { statementFlexPayAvailability, statementFlexPayQuote } from "@/lib/logic/flexpay";
import { FLEXPAY_LIMIT, FLEXPAY_TERMS } from "@/lib/config/credit";
import { sum } from "@/lib/data/bills";
import { splitStatement } from "@/lib/data/repayments";
import { useCardBalance, useFlexPaySummary, useRepayments } from "@/lib/stores/derived";
import { useStatements } from "@/lib/stores/card-store";
import { recordManualPayment, recordStatementFlexPay, useManualPayments, useVirtualAccounts } from "@/lib/stores/payments-store";
import { SPLIT_OPERATING, accountLabel } from "@/lib/data/banking";
import { toast } from "@/lib/stores/toast-store";
import type { FlexPayTerm } from "@/lib/types";

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="flex gap-4 border-t border-border py-5 first:border-t-0 first:pt-0">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[max(11px,0.75rem)] font-normal tabular-nums">{n}</span>
      <div className="min-w-0 flex-1">
        <h2 className="mb-3 text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">{title}</h2>
        {children}
      </div>
    </section>
  );
}

function Row({ label, value, strong }: { label: string; value: React.ReactNode; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-4", strong && "mt-1 border-t border-border pt-2")}>
      <dt className={strong ? "font-normal text-text-primary" : "text-text-secondary"}>{label}</dt>
      <dd className={cn("text-right tabular-nums text-text-primary", strong && "font-normal")}>{value}</dd>
    </div>
  );
}

type AmountChoice = "statement" | "current" | "custom";

/**
 * Pays ΛTMOS: the card statement (by ACH, or with FlexPay), or FlexPay
 * repayments early. Statement dates follow lib/logic/statement-dates.ts.
 */
export function MakePaymentView() {
  const params = useSearchParams();
  const repayments = useRepayments();
  const accounts = useVirtualAccounts();
  const card = useCardBalance();
  const statements = useStatements();
  const manual = useManualPayments();
  const { available: flexAvailable, outstanding: flexOutstanding } = useFlexPaySummary();
  const preLoan = LAUNCH_FEATURES.flexPay ? params.get("flexpay") : null;
  const flex = repayments.filter((r) => r.kind === "flexpay");

  // The last closed statement and what is still owed on it.
  const closed = [...statements].filter((s) => s.periodEnd < card.closesOn).sort((a, b) => b.periodEnd.localeCompare(a.periodEnd))[0];
  const closedOwed = closed && closed.status !== "paid" ? closed.balance : 0;
  const monthLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });

  const [kind, setKind] = useState<"card" | "flexpay">(preLoan ? "flexpay" : "card");
  const [choice, setChoice] = useState<AmountChoice>(closedOwed > 0 ? "statement" : "current");
  const [custom, setCustom] = useState("");
  const [via, setVia] = useState<"ach" | "flexpay">("ach");
  const [term, setTerm] = useState<FlexPayTerm>(30);
  const [loans, setLoans] = useState<Set<string>>(new Set(preLoan ? [preLoan] : []));
  const lastPayable = defaultStatementPayDate(card.dueDate);
  const [date, setDate] = useState(lastPayable);
  const [flexDate, setFlexDate] = useState(earliestPayDate(SEED_NOW));
  const [confirming, setConfirming] = useState(false);

  const customValue = Math.round(Number(custom.replace(/[$,]/g, "")) * 100) / 100;
  const cardAmount = choice === "statement" ? closedOwed : choice === "current" ? card.balance : Number.isFinite(customValue) ? Math.min(customValue, card.balance) : 0;
  const selectedFlex = flex.filter((r) => r.loanId && loans.has(r.loanId));
  const amount = kind === "card" ? cardAmount : sum(selectedFlex.map((r) => r.amount));

  const shares = splitStatement(cardAmount, card.shareByProperty);
  const quote = cardAmount > 0 ? statementFlexPayQuote(shares, term, card.dueDate) : null;
  const flexGate = statementFlexPayAvailability(cardAmount, flexAvailable);
  const usingFlex = kind === "card" && via === "flexpay";
  const valid = amount > 0 && (!usingFlex || flexGate.ok) && (kind !== "card" || choice !== "custom" || (customValue > 0 && customValue <= card.balance));
  const payOn = kind === "card" ? (usingFlex ? card.dueDate : date) : flexDate;
  const alreadyPaid = sum(manual.filter((p) => p.kind === "card").map((p) => p.amount));

  // FlexPay early repayments come from the account routing chose for each bill.
  const fromIds = kind === "card" ? [SPLIT_OPERATING] : [...new Set(selectedFlex.map((r) => r.accountId))];
  const fromText = usingFlex ? "Paid by ΛTMOS with FlexPay" : fromIds.length === 0 ? "—" : fromIds.length === 1 ? accountLabel(fromIds[0], accounts) : `${fromIds.length} virtual accounts`;

  function submit() {
    if (!LAUNCH_FEATURES.flexPay && (kind !== "card" || via !== "ach")) return;
    if (kind === "card" && usingFlex && quote) {
      recordStatementFlexPay({ statementId: "S-2026-10", periodLabel: "Oct 2026", term, payDate: quote.payDate, repayDate: quote.repayDate, createdAt: actionTimestamp(), shares: quote.shares.map((s) => ({ ...s, owner: s.owner as never })) });
      recordManualPayment({ kind: "card", loanIds: [], amount, date: card.dueDate, accountId: "atmos", createdAt: actionTimestamp(), via: "flexpay" });
      toast(`ΛTMOS pays ${money(amount)} of the card balance on ${formatDate(card.dueDate)} with FlexPay ${term}. You repay ${money(quote.totalRepay)} on ${formatDate(quote.repayDate)}.`);
    } else if (kind === "card") {
      recordManualPayment({ kind, loanIds: [], amount, date, accountId: SPLIT_OPERATING, createdAt: actionTimestamp(), via: "ach" });
      toast(`Payment of ${money(amount)} scheduled for ${formatDate(date)} from each property's Operating account.`);
    } else {
      for (const id of fromIds) {
        const rows = selectedFlex.filter((r) => r.accountId === id);
        recordManualPayment({ kind, loanIds: rows.map((r) => r.loanId!), amount: sum(rows.map((r) => r.amount)), date: flexDate, accountId: id, createdAt: actionTimestamp() });
      }
      toast(`Payment of ${money(amount)} scheduled for ${formatDate(flexDate)} from ${fromText}.`);
    }
    setConfirming(false);
    setLoans(new Set());
    setCustom("");
  }

  return (
    <PageBody>
      <PageHeader title="Make a Payment" subtitle="Repay your card statement. Vendor invoices are managed in BillPay. Demo only; no money moves." />
      <Card className="max-w-[47.5rem] p-6" data-testid="make-payment">
        <Step n={1} title="What to pay">
          <div className="flex flex-col gap-3">
            <Radio name="pay-kind" value="card" checked={kind === "card"} onChange={() => setKind("card")} label={<span>Card statement <span className="tabular-nums text-text-secondary">· due {formatDate(card.dueDate)}</span></span>} />
            {LAUNCH_FEATURES.flexPay && <Radio name="pay-kind" value="flexpay" checked={kind === "flexpay"} onChange={() => setKind("flexpay")} disabled={flex.length === 0} label="FlexPay repayments, paid early" />}
            {kind === "flexpay" && (
              <ul className="ml-6 flex flex-col gap-2 rounded-lg bg-surface-2 p-3">
                {flex.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                    <Checkbox
                      label={`${r.reference} · ${r.sublabel}`}
                      checked={!!r.loanId && loans.has(r.loanId)}
                      onChange={(on) =>
                        setLoans((s) => {
                          const n = new Set(s);
                          if (on) n.add(r.loanId!);
                          else n.delete(r.loanId!);
                          return n;
                        })
                      }
                    />
                    <span className={cn("text-[max(11px,0.75rem)] tabular-nums", r.status === "overdue" ? "text-negative" : "text-text-secondary")}>
                      {money(r.amount)} · {r.status === "overdue" ? "overdue since" : "due"} {formatDate(r.dueDate)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Step>

        {kind === "card" ? (
          <>
            <Step n={2} title="Amount">
              <div className="flex flex-col gap-3" data-testid="amount-choice">
                <Radio
                  name="amount"
                  value="statement"
                  checked={choice === "statement"}
                  onChange={() => setChoice("statement")}
                  disabled={closedOwed <= 0}
                  label={
                    <span>
                      Statement balance <span className="tabular-nums text-text-secondary">· {money(closedOwed)}</span>
                      {closed && closed.status === "paid" && closed.paidDate && <span className="block text-[max(11px,0.75rem)] text-text-tertiary">The {monthLabel(closed.periodStart)} statement, {money(closed.balance)}, was paid by autopay on {formatDate(closed.paidDate)}.</span>}
                    </span>
                  }
                />
                <Radio
                  name="amount"
                  value="current"
                  checked={choice === "current"}
                  onChange={() => setChoice("current")}
                  disabled={card.balance <= 0}
                  label={
                    <span>
                      Current balance <span className="tabular-nums text-text-secondary">· {money(card.balance)}</span>
                      <span className="block text-[max(11px,0.75rem)] text-text-tertiary">
                        {monthLabel(card.closesOn)} charges so far{alreadyPaid > 0 ? `, less ${money(alreadyPaid)} already paid` : ""}. The statement closes {formatDate(card.closesOn)} and is due {formatDate(card.dueDate)}.
                      </span>
                    </span>
                  }
                />
                <Radio name="amount" value="custom" checked={choice === "custom"} onChange={() => setChoice("custom")} disabled={card.balance <= 0} label="Custom amount" />
                {choice === "custom" && (
                  <div className="ml-6 max-w-[13.75rem]">
                    <Input aria-label="Custom amount" inputMode="decimal" placeholder="$0.00" value={custom} onChange={(e) => setCustom(e.target.value)} />
                    {customValue > card.balance && <p className="mt-1 text-[max(11px,0.75rem)] text-negative">Up to the current balance, {money(card.balance)}.</p>}
                  </div>
                )}
              </div>
            </Step>

            <Step n={3} title="Pay with">
              <div className="flex flex-col gap-3" data-testid="pay-with">
                <Radio
                  name="pay-with"
                  value="ach"
                  checked={via === "ach"}
                  onChange={() => setVia("ach")}
                  label={
                    <span>
                      ACH
                      <span className="block text-[max(11px,0.75rem)] text-text-tertiary">Each property&apos;s share leaves its Operating virtual account.</span>
                    </span>
                  }
                />
                {LAUNCH_FEATURES.flexPay && <>
                <Radio
                  name="pay-with"
                  value="flexpay"
                  checked={via === "flexpay"}
                  onChange={() => setVia("flexpay")}
                  disabled={!flexGate.ok}
                  label={
                    <span>
                      FlexPay
                      <span className="block text-[max(11px,0.75rem)] text-text-tertiary">
                        {flexGate.ok ? `ΛTMOS pays the statement on the due date, ${formatDate(card.dueDate)}; you repay in 30 or 60 days from that date.` : `Unavailable for ${money(cardAmount)}: ${flexGate.reason}.`}
                      </span>
                    </span>
                  }
                />
                <div className="ml-6 max-w-[22.5rem]">
                  <UsageBar used={flexOutstanding} limit={FLEXPAY_LIMIT} size="sm" ariaLabel="FlexPay outstanding against the FlexPay limit" />
                  <p className="mt-1 text-[max(11px,0.75rem)] tabular-nums text-text-tertiary" data-testid="flexpay-available">
                    FlexPay available {money(flexAvailable)} of {money(FLEXPAY_LIMIT)}
                  </p>
                </div>
                </>}
                {usingFlex && quote && (
                  <div className="ml-6 flex flex-col gap-2 rounded-lg bg-surface-2 p-3" data-testid="flexpay-quote">
                    <div className="flex flex-wrap gap-4">
                      {FLEXPAY_TERMS.map((t) => (
                        <Radio key={t} name="term" value={String(t)} checked={term === t} onChange={() => setTerm(t)} label={`${t} days`} />
                      ))}
                    </div>
                    <dl className="flex flex-col gap-1 text-[0.8125rem]">
                      <Row label="ΛTMOS pays the statement" value={formatDate(quote.payDate)} />
                      <Row label={`Fee (${term === 30 ? "1.57%" : "3.15%"})`} value={money(quote.fee)} />
                      <Row label="You repay" value={`${money(quote.totalRepay)} on ${formatDate(quote.repayDate)}`} />
                    </dl>
                  </div>
                )}
              </div>
            </Step>

            <Step n={4} title="Date">
              {usingFlex ? (
                <p className="text-[0.8125rem] text-text-primary">ΛTMOS pays on the due date, {formatDateLong(card.dueDate)}.</p>
              ) : (
                <>
                  <div className="max-w-[16.25rem]">
                    <DatePicker label="Payment date" value={date} onChange={setDate} businessDaysOnly min={processingDateAt(SEED_NOW)} max={lastPayable} />
                  </div>
                  <p className="mt-2 max-w-[40rem] text-[max(11px,0.75rem)] text-text-tertiary" data-testid="courtesy-note">
                    {COURTESY_NOTE}
                  </p>
                </>
              )}
            </Step>
          </>
        ) : (
          <>
            <Step n={2} title="From account">
              <p className="text-[0.8125rem] text-text-primary">{fromText}</p>
              {fromIds.length > 1 && (
                <ul className="mt-1 flex flex-col gap-0.5 text-[max(11px,0.75rem)] text-text-secondary">
                  {fromIds.map((id) => (
                    <li key={id}>{accountLabel(id, accounts)}</li>
                  ))}
                </ul>
              )}
              <p className="mt-1 text-[max(11px,0.75rem)] text-text-tertiary">Set by routing rules</p>
            </Step>
            <Step n={3} title="Date">
              <div className="max-w-[16.25rem]">
                <DatePicker label="Payment date" value={flexDate} onChange={setFlexDate} businessDaysOnly min={earliestPayDate(SEED_NOW)} />
              </div>
              <p className="mt-2 text-[max(11px,0.75rem)] text-text-tertiary">Payments initiated after 3:00 PM ET go out the next business day.</p>
            </Step>
          </>
        )}

        <Step n={kind === "card" ? 5 : 4} title="Review">
          <dl className="flex flex-col gap-1.5 rounded-lg bg-surface-2 p-4 text-[0.8125rem]" data-testid="payment-review">
            <Row label="Paying" value={kind === "card" ? (choice === "statement" ? "Statement balance" : choice === "current" ? "Current balance" : "Custom amount") : `${selectedFlex.length} FlexPay ${selectedFlex.length === 1 ? "repayment" : "repayments"}`} />
            <Row label="With" value={kind === "card" ? (usingFlex ? `FlexPay ${term}` : "ACH") : "ACH"} />
            <Row label="From" value={fromText} />
            <Row label="On" value={formatDateLong(payOn)} />
            {usingFlex && quote && <Row label="Repayment" value={`${money(quote.totalRepay)} on ${formatDate(quote.repayDate)}`} />}
            <Row label="Total" value={money(amount)} strong />
          </dl>
          <div className="mt-4 flex justify-end">
            <Button variant="primary" disabled={!valid} onClick={() => setConfirming(true)}>
              Review and pay
            </Button>
          </div>
        </Step>
      </Card>
      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Confirm payment"
        footer={
          <>
            <Button onClick={() => setConfirming(false)}>Cancel</Button>
            <PayButton onClick={submit} data-autofocus>
              Pay {money(amount)}
            </PayButton>
          </>
        }
      >
        {usingFlex && quote
          ? `ΛTMOS pays ${money(amount)} of the card balance on ${formatDateLong(card.dueDate)} with FlexPay ${term}. Each property repays its share, ${money(quote.totalRepay)} in all including the ${money(quote.fee)} fee, on ${formatDateLong(quote.repayDate)} from its Operating account.`
          : `${money(amount)} leaves ${kind === "card" ? "each property's Operating virtual account" : fromText} on ${formatDateLong(payOn)} by ACH to ΛTMOS.`}
      </Modal>
    </PageBody>
  );
}
