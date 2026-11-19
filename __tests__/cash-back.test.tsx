import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { AnalyticsView } from "@/components/card/analytics-view";
import { TransactionsView } from "@/components/card/transactions-view";

describe("cash back", () => {
  beforeEach(() => {
    cleanup();
    navState.search = "";
  });

  it("Analytics shows Cash back received with year to date, and no tier breakdown or rate", () => {
    navState.pathname = "/card/analytics";
    const { container } = render(<AnalyticsView />);
    expect(screen.getByText("Cash back received")).toBeInTheDocument();
    expect(screen.getByText(/^Year to date \$/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/by tier|effective cash back rate|\d%\s*·/i);
    expect(container.textContent).not.toMatch(/cash\s*back[^.]{0,20}\d+(\.\d+)?%/i);
  });

  it("Transactions has no Cash back column", () => {
    navState.pathname = "/card/transactions";
    render(<TransactionsView />);
    expect(screen.queryByRole("columnheader", { name: /cash back/i })).not.toBeInTheDocument();
  });
});
