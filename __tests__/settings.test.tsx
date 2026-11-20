import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, cleanup, within, fireEvent } from "@testing-library/react";
import { redirect } from "next/navigation";
import { NAV_SECTIONS } from "@/components/layout/nav-config";
import { SubNav } from "@/components/layout/sub-nav";
import { SettingsView } from "@/components/settings/settings-view";
import ConnectionsPage from "@/app/billpay/connections/page";

describe("Settings and connections", () => {
  beforeEach(() => {
    cleanup();
    navState.search = "";
  });

  it("BillPay has no PMS Connections item", () => {
    const billpay = NAV_SECTIONS.find((s) => s.id === "billpay")!;
    expect(billpay.items.map((i) => i.label)).toEqual(["Invoice Drafts", "Invoices for Approval", "Payments Out", "Recurring Invoices", "Vendors", "Vendors for Approval", "Approval Workflows", "Roles and Permissions", "BillPay Settings"]);
    navState.pathname = "/billpay/approvals";
    render(<SubNav />);
    fireEvent.click(screen.getByRole("button", { name: /More/ }));
    expect(screen.queryByRole("link", { name: /PMS Connections/ })).not.toBeInTheDocument();
  });

  it("/billpay/connections redirects to the Connections tab", () => {
    ConnectionsPage();
    expect(redirect).toHaveBeenCalledWith("/settings?tab=connections");
  });

  it("the Connections tab renders the 6 connections, all connected", () => {
    navState.pathname = "/settings";
    navState.search = "tab=connections";
    render(<SettingsView />);
    const cards = screen.getAllByTestId("connection-card");
    expect(cards).toHaveLength(6);
    const titles = cards.map((c) => within(c).getByRole("heading").textContent);
    expect(titles).toEqual(["Sage Intacct", "First Harbor Bank", "Email", "SMS", "Slack", "Microsoft Teams"]);
    expect(within(cards[5]).getByText("Connected")).toBeInTheDocument();
    expect(within(cards[5]).getByText("Connected by Priya Raman · Sep 3, 2026")).toBeInTheDocument();
    expect(within(cards[5]).getByText("6 min ago")).toBeInTheDocument();
    for (const c of cards) expect(within(c).getByText("Connected")).toBeInTheDocument();
    expect(within(cards[1]).getByText("3 accounts · 37 virtual accounts")).toBeInTheDocument();
  });

  it("opens a connection's sync history from the URL", () => {
    navState.pathname = "/settings";
    navState.search = "tab=connections&connection=sage";
    render(<SettingsView />);
    expect(screen.getByRole("button", { name: /Sync now/ })).toBeInTheDocument();
  });
});
