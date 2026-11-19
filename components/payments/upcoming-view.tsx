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
import { useRepayments } from "@/lib/stores/derived";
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
  return (
    <PageBody>
      <PageHeader
        title="Upcoming"
        subtitle="What you owe Atmos: card statements and FlexPay repayments."
        right={
          <Link href="/payments/new" className="inline-flex h-9 items-center rounded-lg bg-text-primary px-4 text-sm font-medium text-white hover:bg-text-primary/90">
            Make a payment
          </Link>
        }
      />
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
