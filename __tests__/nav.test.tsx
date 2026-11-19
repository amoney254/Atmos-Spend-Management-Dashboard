/// <reference types="vite/client" />
import "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, within, cleanup, fireEvent } from "@testing-library/react";
import { navState, routerMock } from "./test-utils";
import { ALL_PAGES, NAV_SECTIONS, matchNav } from "@/components/layout/nav-config";
import { Sidebar } from "@/components/layout/sidebar";
import { TopNav } from "@/components/layout/top-nav";

const pageModules = import.meta.glob("../app/**/page.tsx");

function moduleFor(href: string) {
  const key = `../app${href}/page.tsx`;
  const loader = pageModules[key];
  if (!loader) throw new Error(`No page module for ${href}`);
  return loader() as Promise<{ default: () => React.ReactElement }>;
}

describe("sidebar navigation", () => {
  beforeEach(() => cleanup());

  it("puts Properties above Team in the bottom block and makes it active on /properties/NYC-MID", () => {
    navState.pathname = "/properties/NYC-MID";
    render(<Sidebar mobileOpen={false} onClose={() => {}} />);
    const bottom = ["Properties", "Team", "Settings"].map((name) => screen.getByRole("link", { name }));
    expect(bottom[0].compareDocumentPosition(bottom[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bottom[1].compareDocumentPosition(bottom[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bottom[0]).toHaveAttribute("aria-current", "page");
    expect(bottom[0]).toHaveAttribute("href", "/properties");
    expect(matchNav("/properties").href).toBe("/properties");
  });

  it("lands on Card > Transactions: / redirects there, Card is expanded and Transactions is active", async () => {
    const { redirect } = await import("next/navigation");
    const Home = (await import("../app/page")).default;
    Home();
    expect(redirect).toHaveBeenCalledWith("/card/transactions");
    navState.pathname = "/card/transactions";
    render(<Sidebar mobileOpen={false} onClose={() => {}} />);
    expect(screen.getByRole("button", { name: /Card$/ })).toHaveAttribute("aria-expanded", "true");
    expect(within(document.getElementById("nav-card")!).getByRole("link", { current: "page" })).toHaveAttribute("href", "/card/transactions");
  });

  it("the wordmark links to Card > Transactions and sign out returns there", () => {
    render(<TopNav onOpenPalette={() => {}} mobileNavOpen={false} onToggleMobileNav={() => {}} />);
    expect(screen.getByRole("link", { name: "Hotelify home" })).toHaveAttribute("href", "/card/transactions");
    routerMock.push.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Amanda Yeung/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(routerMock.push).toHaveBeenCalledWith("/card/transactions");
  });

  it("lists the six sections in order, then Team and Settings", () => {
    expect(NAV_SECTIONS.map((s) => s.label)).toEqual(["Card", "Expenses", "BillPay", "Payments", "Accounting", "Credit"]);
    navState.pathname = "/card/transactions";
    render(<Sidebar mobileOpen={false} onClose={() => {}} />);
    expect(screen.getByRole("link", { name: "Team" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Settings" })).toBeInTheDocument();
  });

  it.each(ALL_PAGES.map((p) => [p.href, p.label]))("renders %s without throwing", async (href) => {
    navState.pathname = href;
    navState.search = "";
    const mod = await moduleFor(href);
    const Page = mod.default;
    expect(() => render(<Page />)).not.toThrow();
    expect(screen.getAllByRole("heading", { level: 1 }).length).toBeGreaterThan(0);
  });

  it.each(NAV_SECTIONS.map((s) => [s.id, s.items[s.items.length - 1].href]))("expands the active section %s", (id, href) => {
    navState.pathname = href;
    render(<Sidebar mobileOpen={false} onClose={() => {}} />);
    const section = NAV_SECTIONS.find((s) => s.id === id)!;
    const toggle = screen.getByRole("button", { name: new RegExp(`${section.label}$`) });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const list = document.getElementById(`nav-${id}`)!;
    const activeLink = within(list).getByRole("link", { current: "page" });
    expect(activeLink).toHaveAttribute("href", href);
    for (const other of NAV_SECTIONS.filter((s) => s.id !== id)) {
      expect(document.getElementById(`nav-${other.id}`)).toBeNull();
    }
  });

  it("maps detail routes to their parent sub-page", () => {
    expect(matchNav("/billpay/bills/B-1001").href).toBe("/billpay/approvals");
    expect(matchNav("/billpay/vendors/V-001").href).toBe("/billpay/vendors");
    expect(matchNav("/billpay/vendors/approvals").href).toBe("/billpay/vendors/approvals");
    expect(matchNav("/card/cards/C-01").href).toBe("/card/cards");
    expect(matchNav("/expenses/E-1001").href).toBe("/expenses");
    expect(matchNav("/credit/flexpay/FP-1001").href).toBe("/credit/flexpay");
  });
});
