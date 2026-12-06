import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { cleanup, render, renderHook, screen } from "@testing-library/react";
import { OverviewView } from "@/components/overview/overview-view";
import { useCardBalance, useLedger, useLoans } from "@/lib/stores/derived";
import { useBills } from "@/lib/stores/billpay-store";
import { useNavBadges } from "@/lib/data/nav-badges";
import { usePropertyRows } from "@/components/properties/use-property-data";
import { weeklyPaidOut } from "@/lib/data/overview";
import { formatCurrency } from "@/lib/format";
import { setPropertyScope } from "@/lib/stores/scope-store";
import type { Bill, LedgerEntry } from "@/lib/types";

/** The Overview draws compact money with a lowercase k, like the hero. */
const compactK = (v: number) => formatCurrency(v, { compact: true }).replace(/K$/, "k");

function selectors() {
  return renderHook(() => ({ card: useCardBalance(), badges: useNavBadges(), rows: usePropertyRows(), ledger: useLedger(), bills: useBills(), loans: useLoans() })).result.current;
}

describe("Overview launch home", () => {
  beforeEach(() => { cleanup(); navState.pathname = "/overview"; navState.search = ""; setPropertyScope(null); });
  it("shows the real balance selector, attention and useful shortcuts without analytics", () => {
    const s = selectors();
    render(<OverviewView />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Overview");
    expect(screen.getByRole("region", { name: "Card Balance" })).toHaveTextContent(compactK(s.card.balance));
    expect(screen.getByTestId("needs-you")).toHaveTextContent("Attention needed");
    expect(screen.getByRole("link", { name: "Add missing receipts" })).toHaveAttribute("href", "/expenses?tab=missing");
    expect(screen.getByRole("link", { name: "Repay card" })).toHaveAttribute("href", "/payments/new");
    expect(screen.queryByTestId("all-spend-tile")).toBeNull();
    expect(screen.queryByText("Cash out, by week")).toBeNull();
    expect(screen.queryByText("Receipts being collected")).toBeNull();
    expect(screen.queryByRole("table", { name: "Properties" })).toBeNull();
  });
  it("keeps the property's balance context", () => {
    setPropertyScope("NYC-MID");
    const s = selectors();
    render(<OverviewView />);
    expect(screen.getByRole("region", { name: "Card Balance" })).toHaveTextContent(compactK(s.card.byProperty.find((p) => p.owner === "NYC-MID")!.used));
  });
});

describe("weeklyPaidOut", () => {
  const bill = { id: "B-1", propertyCode: "NYC-MID", allocation: null, total: 1000 } as unknown as Bill;
  const entry = (p: Partial<LedgerEntry>): LedgerEntry => ({ id: Math.random().toString(), type: "ach-bill-payment", date: "2026-10-14", amount: 1000, direction: "out", status: "settled", accountId: "A", counterparty: "V", reference: "", propertyLabel: "", traceNumber: null, ...p });

  it("sums cash out in each of the 4 weeks before the week of TODAY", () => {
    const weeks = weeklyPaidOut(
      [
        entry({ billId: "B-1", date: "2026-10-12" }),
        entry({ billId: "B-1", date: "2026-10-18", amount: 500 }),
        entry({ type: "card-statement-payment", date: "2026-09-21", amount: 200 }),
        entry({ type: "flexpay-disbursement", date: "2026-10-13" }),
        entry({ type: "reimbursement", date: "2026-10-13" }),
        entry({ status: "scheduled", date: "2026-10-13" }),
        entry({ status: "failed", date: "2026-10-13" }),
        entry({ date: "2026-10-19" }),
        entry({ date: "2026-09-20" }),
      ],
      [bill],
      null
    );
    expect(weeks.map((w) => w.weekStart)).toEqual(["2026-09-21", "2026-09-28", "2026-10-05", "2026-10-12"]);
    expect(weeks.map((w) => w.paid)).toEqual([200, 0, 0, 1500]);
    expect(weeks[3].count).toBe(2);
  });

  it("counts an invoice's share in scope and splits card payments by card share", () => {
    const weeks = weeklyPaidOut([entry({ billId: "B-1", date: "2026-10-12" }), entry({ type: "card-statement-payment", date: "2026-10-12", amount: 1000 })], [bill], "NYC-MID", { "NYC-MID": 0.25 });
    expect(weeks[3].paid).toBe(1250);
    expect(weeklyPaidOut([entry({ billId: "B-1", date: "2026-10-12" })], [bill], "MIA-RBY")[3].paid).toBe(0);
  });
});
