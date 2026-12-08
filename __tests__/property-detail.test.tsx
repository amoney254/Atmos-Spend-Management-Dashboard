import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { PropertyDetailView, PROPERTY_TABS } from "@/components/properties/property-detail-view";

describe("Property detail", () => {
  beforeEach(() => {
    cleanup();
    navState.pathname = "/properties/NYC-MID";
    navState.search = "";
  });

  it.each(PROPERTY_TABS.map((t) => [t]))("renders the %s tab for NYC-MID", (tab) => {
    navState.search = tab === "overview" ? "" : `tab=${tab}`;
    render(<PropertyDetailView code="NYC-MID" />);
    expect(screen.getByRole("heading", { level: 1, name: "Hotelify Midtown" })).toBeInTheDocument();
    expect(within(screen.getByRole("tablist", { name: "Property" })).getByRole("tab", { selected: true })).toHaveTextContent(new RegExp(`^${{ overview: "Overview", bills: "Invoices", card: "Card", expenses: "Expenses", cash: "Cash", flexpay: "FlexPay" }[tab]}`));
  });

  it("the Invoices tab shows B-1001 and hides the Property column", () => {
    navState.search = "tab=bills&q=INV-88213";
    render(<PropertyDetailView code="NYC-MID" />);
    expect(screen.getByText("Scoped to Hotelify Midtown")).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getByText("INV-88213")).toBeInTheDocument();
    expect(within(table).queryByRole("columnheader", { name: /^Property/ })).not.toBeInTheDocument();
  });

  it("the Overview capex card shows Otis OT-55102 paid from Reserve · NYC-MID", () => {
    render(<PropertyDetailView code="NYC-MID" />);
    const capex = screen.getByTestId("capex-card");
    expect(within(capex).getByText("Otis Elevator OT-55102")).toBeInTheDocument();
    expect(within(capex).getByText(/paid from Reserve · NYC-MID/)).toBeInTheDocument();
  });

  it("an unknown code shows Property not found", () => {
    render(<PropertyDetailView code="XXX-NOPE" />);
    expect(screen.getAllByText("Property not found").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Back to Properties" })).toHaveAttribute("href", "/properties");
  });
});
