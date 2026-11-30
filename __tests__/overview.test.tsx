import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { cleanup, render, renderHook, screen, within } from "@testing-library/react";
import { OverviewView } from "@/components/overview/overview-view";
import { useAllSpendThisMonth } from "@/components/overview/all-spend";
import { useCardBalance, useLedger, useLoans } from "@/lib/stores/derived";
import { useBills } from "@/lib/stores/billpay-store";
import { useNavBadges } from "@/lib/data/nav-badges";
import { usePropertyRows } from "@/components/properties/use-property-data";
import { cashOutSeries, daysUntil, weeklyPaidOut } from "@/lib/data/overview";
import { weeklyCashOut } from "@/lib/data/cash";
import { formatCurrency, money } from "@/lib/format";
import { setPropertyScope } from "@/lib/stores/scope-store";
import type { Bill, LedgerEntry } from "@/lib/types";

/** The Overview draws compact money with a lowercase k, like the hero. */
const compactK = (v: number) => formatCurrency(v, { compact: true }).replace(/K$/, "k");

function selectors() {
  return renderHook(() => ({ card: useCardBalance(), badges: useNavBadges(), rows: usePropertyRows(), ledger: useLedger(), bills: useBills(), loans: useLoans() })).result.current;
}

describe("Overview", () => {
  beforeEach(() => {
    cleanup();
    navState.pathname = "/overview";
    navState.search = "";
    setPropertyScope(null);
  });

  it("has a compact header: the page name, the group fact line and the data date, no greeting", () => {
    render(<OverviewView />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent(/^Overview$/);
    expect(h1.querySelector("[data-greeting]")).toBeNull();
    expect(screen.getByText("Monday, October 19")).toBeInTheDocument();
    expect(screen.getByText("Hotelify Group · 12 properties")).toBeInTheDocument();
  });

  it("shows figures equal to their selectors", () => {
    const s = selectors();
    render(<OverviewView />);
    const hero = screen.getByRole("region", { name: "Card balance" });
    expect(within(hero).getByText(compactK(s.card.balance))).toHaveClass("sr-only");
    const all = renderHook(() => useAllSpendThisMonth()).result.current;
    expect(within(screen.getByTestId("all-spend-tile")).getByText(formatCurrency(all.total))).toHaveClass("sr-only");
    expect(all.total).toBeCloseTo(all.card + all.invoices, 2);
    expect(screen.getByText(`${daysUntil(s.card.dueDate)} days`)).toHaveClass("sr-only");
    expect(daysUntil(s.card.dueDate)).toBe(33);
    const countdown = screen.getByText(`${daysUntil(s.card.dueDate)} days`).closest("[data-figure]");
    expect(countdown?.querySelector("[data-countup]")).toBeNull();
    expect(screen.getByText(money(s.card.balance))).toBeInTheDocument();
  });

  it("lists what is waiting on Amanda with counts from the nav badges", () => {
    const { badges } = selectors();
    render(<OverviewView />);
    const card = screen.getByRole("heading", { name: "Needs you" }).closest("[data-card]") as HTMLElement;
    const row = (name: string) => within(card).getByRole("link", { name: new RegExp(name) });
    expect(row("Invoices for approval")).toHaveAttribute("href", "/billpay/approvals");
    expect(row("Invoices for approval")).toHaveTextContent(String(badges.billsForApproval));
    expect(row("Vendors for approval")).toHaveTextContent(String(badges.vendorsForApproval));
    expect(row("Invoice drafts")).toHaveTextContent(String(badges.billDrafts));
    expect(badges.failedPayments).toBe(0);
    expect(within(card).queryByRole("link", { name: /Failed payments/ })).toBeNull();
    expect(row("Card transactions missing items")).toHaveAttribute("href", "/card/transactions?tab=missing");
  });

  it("draws 4 paid weeks, this week and 5 scheduled weeks from the selectors", () => {
    const s = selectors();
    const series = cashOutSeries(weeklyPaidOut(s.ledger, s.bills, null), weeklyCashOut(s.bills, s.loans, { amount: s.card.balance, dueDate: s.card.dueDate, shareByProperty: s.card.shareByProperty }, null));
    expect(series.map((b) => b.state)).toEqual(["past", "past", "past", "past", "current", "future", "future", "future", "future", "future"]);
    render(<OverviewView />);
    const container = screen.getByText("Cash out, by week").closest("[data-card]") as HTMLElement;
    const columns = container.querySelectorAll("[data-state]");
    expect([...columns].map((c) => c.getAttribute("data-state"))).toEqual(series.map((b) => b.state));
    // Update 4: the partial week is its real bar at 55% with a grey "This week" pill, no track.
    expect(container.querySelector("[data-current-pill]")).toHaveTextContent("This week");
    expect(container.querySelectorAll("[data-bar]")).toHaveLength(series.filter((b) => b.amount > 0).length);
    expect(container.querySelector(".bg-track, .glass-capsule")).toBeNull();
    // Values and geometry must agree on the first painted frame, including late columns.
    expect(container.querySelector(".bar-grow-v")).toBeNull();
  });

  it("respects the property scope", () => {
    setPropertyScope("NYC-MID");
    const s = selectors();
    render(<OverviewView />);
    const all = renderHook(() => useAllSpendThisMonth()).result.current;
    expect(all.current.every((r) => r.owner === "NYC-MID")).toBe(true);
    expect(within(screen.getByTestId("all-spend-tile")).getByText(formatCurrency(all.total))).toHaveClass("sr-only");
    const used = s.card.byProperty.find((p) => p.owner === "NYC-MID")!.used;
    expect(within(screen.getByRole("region", { name: "Card balance" })).getByText(compactK(used))).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Properties" })).getAllByRole("row")).toHaveLength(2);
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
