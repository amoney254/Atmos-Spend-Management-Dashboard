import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NO_CARD_FILTERS, deptParam, filterCardSpend, parseCardSpendFilters, toggleDept } from "@/lib/data/card-filters";
import { initialTeamsState } from "@/lib/data/teams";
import { CARD_TRANSACTIONS } from "@/lib/seed/card";
import { setPropertyScope } from "@/lib/stores/scope-store";
import { teamsStore } from "@/lib/stores/teams-store";
import { TransactionsView } from "@/components/card/transactions-view";
import { AnalyticsView } from "@/components/card/analytics-view";

const params = (qs: string) => {
  const p = new URLSearchParams(qs);
  return (k: string) => p.get(k);
};

describe("card spend filters: logic", () => {
  const membership = initialTeamsState().membership;

  it("parses and writes the URL", () => {
    expect(parseCardSpendFilters(params("dept=rooms,fnb,bogus&category=Office+supplies&team=kitchen&holder=u-sam"))).toEqual({ depts: ["rooms", "fnb"], category: "Office supplies", team: "kitchen", holder: "u-sam" });
    expect(parseCardSpendFilters(params(""))).toEqual(NO_CARD_FILTERS);
    // Written in chip order regardless of click order.
    expect(deptParam(["rooms", "fnb"])).toBe("fnb,rooms");
    expect(deptParam([])).toBeNull();
    expect(toggleDept(["fnb"], "fnb")).toEqual([]);
    expect(toggleDept(["fnb"], "pom")).toEqual(["fnb", "pom"]);
  });

  it("department chips are OR'd, other filters AND'd", () => {
    const both = filterCardSpend(CARD_TRANSACTIONS, { ...NO_CARD_FILTERS, depts: ["fnb", "rooms"] }, membership);
    expect(both.length).toBe(CARD_TRANSACTIONS.filter((t) => t.department === "fnb" || t.department === "rooms").length);
    const kitchenFnb = filterCardSpend(CARD_TRANSACTIONS, { ...NO_CARD_FILTERS, depts: ["fnb"], team: "kitchen" }, membership);
    expect(kitchenFnb.length).toBeGreaterThan(0);
    expect(kitchenFnb.every((t) => t.department === "fnb" && membership[t.cardholderId] === "kitchen")).toBe(true);
    expect(filterCardSpend(CARD_TRANSACTIONS, NO_CARD_FILTERS, membership)).toBe(CARD_TRANSACTIONS);
  });
});

describe("card spend filters: Transactions and Analytics", () => {
  beforeEach(() => {
    cleanup();
    teamsStore.reset();
    setPropertyScope(null);
  });

  it("USALI chips toggle into the URL as a removable chip and narrow the rows", () => {
    navState.pathname = "/card/transactions";
    navState.search = "range=90d";
    render(<TransactionsView />);
    const group = screen.getByRole("group", { name: "USALI department" });
    expect(within(group).getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(group).getByRole("button", { name: "POM" }));
    expect(navState.search).toContain("dept=pom");
    fireEvent.click(within(group).getByRole("button", { name: "Rooms" }));
    expect(new URLSearchParams(navState.search).get("dept")).toBe("rooms,pom");
    expect(screen.getByText("USALI: POM")).toBeInTheDocument();
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.textContent).toMatch(/POM|Rooms/);
    fireEvent.click(screen.getByRole("button", { name: "Remove filter USALI: POM" }));
    expect(new URLSearchParams(navState.search).get("dept")).toBe("rooms");
  });

  it("filters to nothing shows the olive-light empty state", () => {
    navState.pathname = "/card/transactions";
    navState.search = "dept=capex&team=housekeeping";
    render(<TransactionsView />);
    expect(screen.getByText("No card spend matches these filters")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(navState.search).not.toContain("dept=");
  });

  it("Analytics totals follow the filters, combined with the property scope", () => {
    navState.pathname = "/card/analytics";
    navState.search = "dept=fnb";
    setPropertyScope("NYC-MID");
    render(<AnalyticsView />);
    expect(screen.getByText("USALI: F&B")).toBeInTheDocument();
    const deptCard = screen.getByText("Spend by department").closest("[data-card]") as HTMLElement;
    expect(deptCard).toHaveTextContent("1 departments");
  });
});
