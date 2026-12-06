/// <reference types="vite/client" />
import "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, within, cleanup, fireEvent } from "@testing-library/react";
import { navState, routerMock } from "./test-utils";
import { ALL_PAGES, HOME_HREF, NAV_SECTIONS, PILL_MORE_IDS, matchNav, splitSegments } from "@/components/layout/nav-config";
import { PillNav, TopNav } from "@/components/layout/top-nav";
import { SubNav } from "@/components/layout/sub-nav";
import { MenuSheet } from "@/components/layout/menu-sheet";

const pageModules = import.meta.glob("../app/**/page.tsx");

function moduleFor(href: string) {
  const key = `../app${href}/page.tsx`;
  const loader = pageModules[key];
  if (!loader) throw new Error(`No page module for ${href}`);
  return loader() as Promise<{ default: () => React.ReactElement }>;
}

function sections() {
  return within(screen.getByRole("navigation", { name: "Sections" }));
}

describe("top navigation", () => {
  beforeEach(() => {
    cleanup();
    navState.search = "";
  });

  it("lists launch sections in order, with Team and Settings in the account menu", () => {
    expect(NAV_SECTIONS.map((s) => s.label)).toEqual(["Overview", "Card", "Expenses", "BillPay", "Payments", "Accounting"]);
    navState.pathname = "/card/transactions";
    render(<TopNav onOpenPalette={() => {}} mobileNavOpen={false} onToggleMobileNav={() => {}} />);
    expect(sections().getAllByRole("link").map((l) => l.textContent)).toEqual(NAV_SECTIONS.filter((s) => !PILL_MORE_IDS.includes(s.id)).map((s) => s.label));
    fireEvent.click(screen.getByRole("button", { name: /Amanda Yeung/ }));
    const menu = within(screen.getByRole("menu"));
    expect(menu.getByRole("menuitem", { name: "Team" })).toHaveAttribute("href", "/team");
    expect(menu.getByRole("menuitem", { name: "Settings" })).toHaveAttribute("href", "/settings");
  });

  it.each(NAV_SECTIONS.filter((s) => !PILL_MORE_IDS.includes(s.id)).map((s) => [s.id, s.items[s.items.length - 1].href]))("sets aria-current on the active section %s", (id, href) => {
    navState.pathname = href;
    render(<PillNav />);
    const current = sections().getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page");
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent(NAV_SECTIONS.find((s) => s.id === id)!.label);
  });

  it("does not expose deferred property navigation", () => {
    navState.pathname = "/properties/NYC-MID";
    render(<PillNav />);
    expect(sections().queryByRole("link", { name: "Properties" })).toBeNull();
    expect(matchNav("/properties/NYC-MID")).toEqual({ sectionId: null, href: null });
  });

  it("lands on the Overview: / redirects there and Overview is active", async () => {
    const { redirect } = await import("next/navigation");
    const Home = (await import("../app/page")).default;
    Home();
    expect(HOME_HREF).toBe("/overview");
    expect(redirect).toHaveBeenCalledWith("/overview");
    navState.pathname = "/overview";
    render(<PillNav />);
    expect(sections().getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  });

  it("the wordmark links to the Overview and sign out returns there", () => {
    navState.pathname = "/card/transactions";
    render(<TopNav onOpenPalette={() => {}} mobileNavOpen={false} onToggleMobileNav={() => {}} />);
    expect(screen.getByRole("link", { name: "Hotelify home" })).toHaveAttribute("href", "/overview");
    routerMock.push.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Amanda Yeung/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(routerMock.push).toHaveBeenCalledWith("/overview");
  });

  it("shows an orange needs-action dot on BillPay only", () => {
    navState.pathname = "/overview";
    render(<PillNav />);
    expect(within(sections().getByRole("link", { name: /BillPay/ })).getByLabelText(/need action/)).toBeInTheDocument();
    expect(within(sections().getByRole("link", { name: "Card" })).queryByLabelText(/need action/)).toBeNull();
  });
});

describe("section sub-pages", () => {
  beforeEach(() => cleanup());

  it("puts Approval Workflows, Roles and Permissions and BillPay Settings under BillPay's More", () => {
    const billpay = NAV_SECTIONS.find((s) => s.id === "billpay")!;
    const { visible, more } = splitSegments(billpay);
    expect(more.map((i) => i.label)).toEqual(["Vendors for Approval", "Approval Workflows", "Roles and Permissions", "BillPay Settings"]);
    expect(visible).toHaveLength(5);
    navState.pathname = "/billpay/approvals";
    render(<SubNav />);
    fireEvent.click(screen.getByRole("button", { name: /More/ }));
    const menu = within(screen.getByRole("menu"));
    expect(menu.getAllByRole("menuitem").map((l) => [l.textContent?.replace(/\d+$/, ""), l.getAttribute("href")])).toEqual([
      ["Vendors for Approval", "/billpay/vendors/approvals"],
      ["Approval Workflows", "/billpay/workflows"],
      ["Roles and Permissions", "/billpay/roles"],
      ["BillPay Settings", "/billpay/settings"],
    ]);
  });

  it("shows no more than six segments in any section", () => {
    for (const s of NAV_SECTIONS) expect(splitSegments(s).visible.length).toBeLessThanOrEqual(6);
  });

  it.each(NAV_SECTIONS.filter((s) => s.items.length > 1).map((s) => [s.id, s.items[1].href]))("marks the active sub-page of %s", (id, href) => {
    navState.pathname = href;
    render(<SubNav />);
    const section = NAV_SECTIONS.find((s) => s.id === id)!;
    const nav = within(screen.getByRole("navigation", { name: `${section.label} pages` }));
    const active = nav.getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page");
    expect(active).toHaveLength(1);
    expect(active[0]).toHaveAttribute("href", href);
  });

  it("marks More as current on a page that lives under it", () => {
    navState.pathname = "/billpay/roles";
    render(<SubNav />);
    expect(screen.getByRole("button", { name: /Roles and Permissions/ })).toHaveAttribute("aria-current", "page");
  });

  it("shows no sub-page row for single-page sections", () => {
    navState.pathname = "/overview";
    const { container } = render(<SubNav />);
    expect(container).toBeEmptyDOMElement();
  });

  it("the Menu sheet lists every section and sub-page", () => {
    navState.pathname = "/billpay/drafts";
    render(<MenuSheet open onClose={() => {}} />);
    const sheet = within(screen.getByRole("dialog", { name: "Sections" }));
    for (const p of ALL_PAGES) expect(sheet.getAllByRole("link", { name: new RegExp(`^${p.label}`) }).length).toBeGreaterThan(0);
    expect(sheet.getByRole("link", { name: /^Invoice Drafts/ })).toHaveAttribute("aria-current", "page");
  });
});

describe("routes", () => {
  beforeEach(() => cleanup());

  it.each(ALL_PAGES.map((p) => [p.href, p.label]))("renders %s without throwing", async (href) => {
    navState.pathname = href;
    navState.search = "";
    const mod = await moduleFor(href);
    const Page = mod.default;
    expect(() => render(<Page />)).not.toThrow();
    expect(screen.getAllByRole("heading", { level: 1 }).length).toBeGreaterThan(0);
  });

  it("maps detail routes to their parent sub-page", () => {
    expect(matchNav("/billpay/bills/B-1001").href).toBe("/billpay/approvals");
    expect(matchNav("/billpay/vendors/V-001").href).toBe("/billpay/vendors");
    expect(matchNav("/billpay/vendors/approvals").href).toBe("/billpay/vendors/approvals");
    expect(matchNav("/card/cards/C-01").href).toBe("/card/cards");
    expect(matchNav("/expenses/E-1001").href).toBe("/expenses");
    expect(matchNav("/credit/flexpay/FP-1001").href).toBeNull();
    expect(matchNav("/team")).toEqual({ sectionId: null, href: "/team" });
  });
});
