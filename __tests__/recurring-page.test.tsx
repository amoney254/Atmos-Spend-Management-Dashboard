import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { RecurringView } from "@/components/expenses/recurring-view";
import { ReimbursementsView } from "@/components/expenses/reimbursements-view";
import { CardsView } from "@/components/card/cards-view";
import { RECURRING_ITEMS } from "@/lib/seed/recurring";
import { REIMBURSEMENT_BATCHES } from "@/lib/seed/expenses";
import { recurringStore, resetRecurringStores, useDismissedRecurring } from "@/lib/stores/recurring-store";
import { cardsStore } from "@/lib/stores/card-store";
import { renderHook } from "@testing-library/react";

const tabCount = (name: RegExp) => within(screen.getByRole("tab", { name })).getByText(/^\d+$/).textContent;
const bodyRows = () => within(screen.getByRole("table", { name: "Recurring items" })).getAllByRole("row").filter((r) => r.closest("tbody"));
const COSTCO = "RI-C-06-COSTCO-BUSINESS-MEMBERSHIP";

describe("Expenses › Recurring", () => {
  beforeEach(() => {
    cleanup();
    resetRecurringStores();
    cardsStore.reset();
    navState.pathname = "/expenses/recurring";
    navState.search = "";
  });

  it("shows the header, the BillPay pointer and the KPI row", () => {
    render(<RecurringView />);
    expect(screen.getByRole("heading", { level: 1, name: "Recurring" })).toBeInTheDocument();
    expect(screen.getByText("Subscriptions, recurring card charges and stipends.", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "BillPay › Recurring Invoices" })).toHaveAttribute("href", "/billpay/recurring");
    for (const label of ["Recurring spend this month", "Annual run rate", "Price changes, 90 days", "Missed charges"]) expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByText("+$2,880.00 a year")).toBeInTheDocument();
  });

  it("counts each tab", () => {
    render(<RecurringView />);
    expect(tabCount(/^All/)).toBe(String(RECURRING_ITEMS.length));
    expect(tabCount(/^Virtual cards/)).toBe("21");
    expect(tabCount(/^Physical cards/)).toBe("5");
    expect(tabCount(/^Stipends/)).toBe("1");
    expect(tabCount(/^Price changes/)).toBe("1");
    expect(tabCount(/^Detected/)).toBe("3");
  });

  it("Virtual cards tab lists only virtual card items", () => {
    render(<RecurringView />);
    fireEvent.click(screen.getByRole("tab", { name: /^Virtual cards/ }));
    const rows = bodyRows();
    expect(rows).toHaveLength(21);
    for (const r of rows) expect(r).toHaveTextContent(/Virtual card •••• \d{4}/);
    expect(within(screen.getByRole("table", { name: "Recurring items" })).queryByText("Soundtrack Your Brand")).not.toBeInTheDocument();
  });

  it("marks the missed Zoom charge and the Opera Cloud price change", () => {
    render(<RecurringView />);
    expect(screen.getByText("Missed · expected Oct 8")).toBeInTheDocument();
    const opera = bodyRows().find((r) => r.textContent?.includes("•••• ") && r.textContent.includes("Price changed"))!;
    expect(opera).toHaveTextContent("Oracle Hospitality");
  });

  it("\"Not recurring\" removes a detected item and stops detecting it", () => {
    navState.search = `item=${COSTCO}`;
    render(<RecurringView />);
    const drawer = screen.getByTestId("recurring-detail");
    expect(within(drawer).getByText("Detected")).toBeInTheDocument();
    fireEvent.click(within(drawer).getByRole("button", { name: "Not recurring" }));
    expect(recurringStore.getState().some((i) => i.id === COSTCO)).toBe(false);
    expect(renderHook(useDismissedRecurring).result.current).toContain("C-06::Costco Business membership");
    expect(tabCount(/^Detected/)).toBe("2");
    expect(tabCount(/^Physical cards/)).toBe("4");
    expect(within(screen.getByRole("table", { name: "Recurring items" })).queryByText("Costco Business membership")).not.toBeInTheDocument();
  });

  it("\"Confirm as recurring\" records who confirmed it", () => {
    navState.search = `item=${COSTCO}`;
    render(<RecurringView />);
    fireEvent.click(within(screen.getByTestId("recurring-detail")).getByRole("button", { name: "Confirm as recurring" }));
    expect(screen.getByText("Confirmed by Amanda Yeung, Oct 19")).toBeInTheDocument();
    expect(tabCount(/^Detected/)).toBe("2");
  });

  it("stipend payments appear in Reimbursements too", () => {
    const oct = REIMBURSEMENT_BATCHES.find((b) => b.achDate === "2026-10-02")!;
    expect(oct.stipends).toHaveLength(13);
    render(<ReimbursementsView />);
    const expand = screen.getByRole("button", { name: `Expand batch ${oct.id}` });
    fireEvent.click(expand);
    const lines = screen.getAllByTestId("stipend-line");
    expect(lines).toHaveLength(13);
    expect(lines[0]).toHaveTextContent("Phone stipend");
    expect(lines.some((l) => l.textContent?.includes("Chef J. Ortiz"))).toBe(true);
  });

  it("virtual card rows link to their recurring item", () => {
    navState.pathname = "/card/cards";
    navState.search = "tab=virtual";
    render(<CardsView />);
    const links = screen.getAllByTestId("recurring-link");
    expect(links.length).toBe(21);
    expect(links.find((l) => l.getAttribute("href")?.endsWith("RI-VC-ZOOM"))).toHaveTextContent("Recurring · monthly");
  });
});
