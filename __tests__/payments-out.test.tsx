// Update 5 §1: Payments Out › By property, next 4 weeks.
import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { cleanup, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { PaymentsOutView } from "@/components/billpay/payments-out-view";
import { setPropertyScope } from "@/lib/stores/scope-store";
import { useCardBalance, useFlexPaySummary, useScheduledFlows } from "@/lib/stores/derived";
import { BILLS, VENDORS } from "@/lib/seed/bills";
import { VIRTUAL_ACCOUNTS } from "@/lib/seed/banking";
import { cashOutByOwner, cashOutFlows, weeklyCashOut, type Owner } from "@/lib/data/cash";
import { PROPERTIES } from "@/lib/data/properties";
import { addDays, startOfWeek } from "@/lib/dates";
import { TODAY } from "@/lib/seed/now";
import { toCents } from "@/lib/logic/money";

const OWNERS: Owner[] = [...PROPERTIES.map((p) => p.code), "GROUP"];
const cents = (xs: number[]) => xs.reduce((s, x) => s + toCents(x), 0);

function data() {
  const card = renderHook(() => useCardBalance()).result.current;
  const { loans } = renderHook(() => useFlexPaySummary()).result.current;
  const due = { amount: card.balance, dueDate: card.paysOn, shareByProperty: card.shareByProperty };
  const flows = cashOutFlows(BILLS, loans, due, VENDORS);
  return { card, loans, due, flows, rows: cashOutByOwner(flows, OWNERS, 4) };
}

describe("By property, next 4 weeks", () => {
  beforeEach(() => {
    cleanup();
    setPropertyScope(null);
    navState.pathname = "/billpay/payments-out";
    navState.search = "";
  });

  it("has a row for every property plus Group, sorted by cash out, with a totals row", () => {
    render(<PaymentsOutView />);
    const table = screen.getByRole("table", { name: "By property, next 4 weeks" });
    const rows = within(table).getAllByRole("row").filter((r) => r.hasAttribute("data-row-key"));
    expect(rows).toHaveLength(13);
    expect(rows.map((r) => r.getAttribute("data-row-key"))).toContain("GROUP");
    const { rows: byOwner } = data();
    const sorted = [...byOwner].sort((a, b) => b.total - a.total);
    expect(rows[0].getAttribute("data-row-key")).toBe(sorted[0].owner);
    expect(within(table).getByTestId("table-footer")).toHaveTextContent(/Total · 13 accounts/);
  });

  it("the totals equal the Cash on hand and Cash out next 4 weeks tiles, the weekly chart and the Overview chart", () => {
    const { rows, loans, due } = data();
    const operating = VIRTUAL_ACCOUNTS.filter((a) => a.purpose === "operating");
    const totalOperating = cents(OWNERS.map((o) => operating.find((a) => a.propertyCode === o)!.balance));
    const totalOut = cents(rows.map((r) => r.total));
    // Cash on hand is the Operating accounts.
    expect(totalOperating).toBe(cents(operating.map((a) => a.balance)));
    // Overview "Cash out, by week" and the Payments Out weekly chart: the same 4 weeks.
    const weeks = weeklyCashOut(BILLS, loans, due, null, 6).slice(0, 4);
    expect(totalOut).toBe(cents(weeks.map((w) => w.cashOut)));
    for (let i = 0; i < 4; i++) expect(cents(rows.map((r) => r.weeks[i].cashOut))).toBe(toCents(weeks[i].cashOut));

    render(<PaymentsOutView />);
    const footerOp = screen.getByTestId("total-operating");
    const footerOut = screen.getByTestId("total-out");
    const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    expect(footerOp.querySelector("[title]")!.getAttribute("title")).toBe(money(totalOperating));
    expect(footerOut.querySelector("[title]")!.getAttribute("title")).toBe(money(totalOut));
    // The tiles show the same totals, compact.
    const compact = (c: number) => (c >= 100_000_000 ? `$${(c / 100_000_000).toFixed(2)}M` : `$${(c / 100_000).toFixed(1)}K`);
    const tile = (label: string) => screen.getAllByText(label).find((el) => !el.closest("table"))!.parentElement!.parentElement!;
    expect(tile("Cash on hand")).toHaveTextContent(compact(totalOperating));
    expect(tile("Cash out next 4 weeks")).toHaveTextContent(compact(totalOut));
  });

  it("Upcoming's week agrees with the first week", () => {
    const { flows, rows } = data();
    const monday = startOfWeek(TODAY);
    const weekFlows = flows.filter((f) => f.date >= monday && f.date <= addDays(monday, 6));
    expect(cents(weekFlows.map((f) => f.amount))).toBe(cents(rows.map((r) => r.weeks[0].cashOut)));
    // Scheduled bank flows (Bank accounts, Upcoming) list the same ACH invoices.
    const scheduled = renderHook(() => useScheduledFlows()).result.current.filter((f) => f.kind === "bill" && f.date >= monday && f.date <= addDays(monday, 6));
    expect(cents(scheduled.map((f) => f.amount))).toBe(cents(weekFlows.filter((f) => f.kind === "ach").map((f) => f.amount)));
  });

  it("every property's Operating covers at least 1.2× its cash out", () => {
    const { rows } = data();
    for (const r of rows) {
      const op = VIRTUAL_ACCOUNTS.find((a) => a.purpose === "operating" && a.propertyCode === r.owner)!.balance;
      if (r.total > 0) expect(op / r.total).toBeGreaterThanOrEqual(1.2);
    }
    render(<PaymentsOutView />);
    for (const el of document.querySelectorAll("[data-coverage]")) expect(Number(el.getAttribute("data-coverage"))).toBeGreaterThanOrEqual(1.2);
  });

  it("expands a row to the four weeks and the next 5 payments", () => {
    render(<PaymentsOutView />);
    const table = screen.getByRole("table", { name: "By property, next 4 weeks" });
    fireEvent.click(within(table).getAllByTestId("expand-row")[0]);
    const expanded = screen.getByTestId("expanded-cash");
    expect(within(expanded).getAllByText(/^Week of /)).toHaveLength(4);
    expect(within(expanded).getByText(/^Next \d payments$/)).toBeInTheDocument();
    fireEvent.click(within(table).getAllByTestId("expand-row")[0]);
    expect(screen.queryByTestId("expanded-cash")).not.toBeInTheDocument();
  });

  it("respects the property scope", () => {
    setPropertyScope("NYC-MID");
    render(<PaymentsOutView />);
    const table = screen.getByRole("table", { name: "By property, next 4 weeks" });
    const rows = within(table).getAllByRole("row").filter((r) => r.hasAttribute("data-row-key"));
    expect(rows.map((r) => r.getAttribute("data-row-key"))).toEqual(["NYC-MID"]);
  });

  it("a row click scopes the payments ledger to that property", () => {
    render(<PaymentsOutView />);
    const table = screen.getByRole("table", { name: "By property, next 4 weeks" });
    const row = within(table).getAllByRole("row").find((r) => r.getAttribute("data-row-key") === "SEA-PKE")!;
    fireEvent.click(row);
    const rows = within(screen.getByRole("table", { name: "By property, next 4 weeks" })).getAllByRole("row").filter((r) => r.hasAttribute("data-row-key"));
    expect(rows.map((r) => r.getAttribute("data-row-key"))).toEqual(["SEA-PKE"]);
  });
});
