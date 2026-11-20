"use client";

import Link from "next/link";
import { Card } from "@/components/primitives/card";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { StatRow, StatTile } from "@/components/shared/stat-tile";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { addDays } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { formatCurrency, formatDate, money } from "@/lib/format";
import { sum } from "@/lib/data/bills";
import { useRepayments, useScheduledFlows } from "@/lib/stores/derived";
import { startOfWeek } from "@/lib/dates";
import { formatWeekday } from "@/lib/format";
import { buttonClass } from "@/components/primitives/button";
import { CardTitle } from "@/components/primitives/card";
import { PhotoLegend, PhotoTile } from "@/components/primitives/photo-tile";
import { CapsuleColumns, INK, LAVENDER, SegmentBar } from "@/components/charts/grammar";

const CASH_OUT_KINDS = ["bill", "flexpay-repayment", "card-autopay"];
const compactK = (v: number) => formatCurrency(v, { compact: true }).replace(/K$/, "k");
import { useAutopay } from "@/lib/stores/payments-store";
import { RepaymentsTable } from "./repayments-table";

export function UpcomingView() {
  const loading = useSimulatedLoading();
  const rows = useRepayments();
  const autopay = useAutopay();
  const in30 = rows.filter((r) => r.dueDate <= addDays(TODAY, 30));
  const cardLines = rows.filter((r) => r.kind === "card");
  const card = cardLines.length ? { amount: sum(cardLines.map((r) => r.amount)), dueDate: cardLines[0].dueDate, reference: cardLines[0].reference } : undefined;
  const flexRows = rows.filter((r) => r.kind === "flexpay");
  const flex30 = in30.filter((r) => r.kind === "flexpay");
  // Mon–Fri of this week: ACH bills, FlexPay repayments and card autopay leaving the virtual accounts.
  const flows = useScheduledFlows();
  const monday = startOfWeek(TODAY);
  const week = Array.from({ length: 5 }, (_, i) => {
    const date = addDays(monday, i);
    const out = flows.filter((f) => f.direction === "out" && CASH_OUT_KINDS.includes(f.kind) && f.date === date);
    return { date, amount: sum(out.map((f) => f.amount)), count: out.length, ach: sum(out.filter((f) => f.kind === "bill").map((f) => f.amount)) };
  });
  const weekTotal = sum(week.map((d) => d.amount));
  const weekCount = week.reduce((n, d) => n + d.count, 0);
  const weekAch = sum(week.map((d) => d.ach));
  const card30 = sum(in30.filter((r) => r.kind === "card").map((r) => r.amount));
  const flexDue30 = sum(flex30.map((r) => r.amount));
  return (
    <PageBody>
      <PageHeader
        title="Upcoming"
        subtitle="What you owe Atmos: card statements and FlexPay repayments."
        right={
          <Link href="/payments/new" className={buttonClass({ variant: "primary" })}>
            Make a payment
          </Link>
        }
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <PhotoTile
          photo="reeds-dusk"
          label="Going out this week"
          href="/billpay/payments-out"
          hrefLabel="Open Payments Out"
          value={compactK(weekTotal)}
          className="lg:col-span-7"
          sizes="(min-width: 1024px) 58vw, 100vw"
          aside={
            <CapsuleColumns
              glass
              className="w-[200px] shrink-0 sm:w-[240px]"
              height={120}
              columnWidth={26}
              todayLabel="Today"
              ariaLabel={`Going out each day this week: ${week.map((d) => `${formatWeekday(d.date)} ${money(d.amount)}`).join(", ")}`}
              data={week.map((d) => ({
                key: d.date,
                label: formatWeekday(d.date),
                value: d.amount,
                state: d.date === TODAY ? ("current" as const) : d.date < TODAY ? ("past" as const) : ("future" as const),
                tooltip: { title: formatDate(d.date), amount: money(d.amount), fact: `${d.count} ${d.count === 1 ? "payment" : "payments"}` },
              }))}
              showValues={false}
            />
          }
        >
          <PhotoLegend items={[{ label: `${weekCount} payments`, color: "#fff" }, { label: `${compactK(weekAch)} ACH invoices`, color: "rgba(255,255,255,.6)" }]} />
        </PhotoTile>
        <Card className="lg:col-span-5">
          <CardTitle>Owed to Atmos, next 30 days</CardTitle>
          <p className="mt-1 text-[13px] text-text-tertiary">{money(card30 + flexDue30)} · {in30.length} lines</p>
          <SegmentBar
            className="mt-5"
            ariaLabel="Owed to Atmos in the next 30 days by kind"
            segments={[
              { key: "card", label: "Card statement", value: card30, amount: money(card30), color: INK },
              { key: "flexpay", label: "FlexPay repayments", value: flexDue30, amount: money(flexDue30), color: LAVENDER },
            ]}
          />
        </Card>
      </div>
      <StatRow>
        <StatTile label="Due next 30 days" value={formatCurrency(sum(in30.map((r) => r.amount)), { compact: true })} caption={`${in30.filter((r) => r.kind === "flexpay").length + (cardLines.length ? 1 : 0)} payments`} />
        <StatTile label="Card statement due" value={formatCurrency(card?.amount ?? 0, { compact: true })} caption={card ? `Due ${formatDate(card.dueDate)}` : "Nothing due"} />
        <StatTile label="FlexPay repayments due" value={formatCurrency(sum(flex30.map((r) => r.amount)), { compact: true })} caption={`${flex30.length} in the next 30 days`} />
        <StatTile label="Autopay" value={autopay.cardStatements && autopay.flexpay ? "On" : autopay.cardStatements || autopay.flexpay ? "Partly on" : "Off"} caption={`Card ${autopay.cardStatements ? "on" : "off"} · FlexPay ${autopay.flexpay ? "on" : "off"}`} />
      </StatRow>
      {card && (
        <Card className="p-0">
          <SectionHeader title={card.reference} description={`${money(card.amount)} · due ${formatDate(card.dueDate)} · ${cardLines.length} lines, one per property`} />
          <div className="mt-4">
            <RepaymentsTable rows={cardLines} loading={loading} ariaLabel="Card statement by property" />
          </div>
        </Card>
      )}
      <Card className="p-0">
        <SectionHeader title="FlexPay repayments" description={`${flexRows.length} repayments`} />
        <div className="mt-4">
          <RepaymentsTable rows={flexRows} loading={loading} ariaLabel="FlexPay repayments" />
        </div>
      </Card>
    </PageBody>
  );
}
