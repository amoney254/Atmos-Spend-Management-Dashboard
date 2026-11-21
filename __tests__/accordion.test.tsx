import { navState } from "./test-utils";
import { describe, expect, it, beforeEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Accordion } from "@/components/primitives/accordion";
import { NAV_SECTIONS } from "@/components/layout/nav-config";

describe("Accordion", () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    navState.pathname = "/overview";
  });

  it("is a button with aria-expanded controlling a region, closed by default", () => {
    render(
      <Accordion id="feed" title="Since last Monday" summary="24 events">
        <p>Body</p>
      </Accordion>
    );
    const button = screen.getByRole("button", { name: /Since last Monday/ });
    expect(button).toHaveAttribute("aria-expanded", "false");
    const region = document.getElementById(button.getAttribute("aria-controls")!)!;
    expect(region).toHaveAttribute("role", "region");
    expect(region.className).toContain("grid-rows-[0fr]");
    expect(screen.getByText("24 events")).toBeInTheDocument();
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(region.className).toContain("grid-rows-[1fr]");
  });

  it("remembers open state per page", () => {
    const { unmount } = render(
      <Accordion id="feed" title="Activity">
        <p>Body</p>
      </Accordion>
    );
    fireEvent.click(screen.getByRole("button", { name: /Activity/ }));
    unmount();
    render(
      <Accordion id="feed" title="Activity">
        <p>Body</p>
      </Accordion>
    );
    expect(screen.getByRole("button", { name: /Activity/ })).toHaveAttribute("aria-expanded", "true");
    cleanup();
    navState.pathname = "/card/statements";
    render(
      <Accordion id="feed" title="Activity">
        <p>Body</p>
      </Accordion>
    );
    expect(screen.getByRole("button", { name: /Activity/ })).toHaveAttribute("aria-expanded", "false");
  });

  it("still works when storage throws", () => {
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(
      <Accordion id="x" title="Details">
        <p>Body</p>
      </Accordion>
    );
    fireEvent.click(screen.getByRole("button", { name: /Details/ }));
    expect(screen.getByRole("button", { name: /Details/ })).toHaveAttribute("aria-expanded", "true");
    spy.mockRestore();
  });
});

describe("sub-nav order", () => {
  it("Card and BillPay put needs-action and working pages first", () => {
    expect(NAV_SECTIONS.find((s) => s.id === "card")!.items.map((i) => i.label).slice(0, 5)).toEqual(["Transactions", "Cards", "Statements", "Rewards", "Analytics"]);
    const billpay = NAV_SECTIONS.find((s) => s.id === "billpay")!;
    expect(billpay.items.map((i) => i.label).slice(0, 6)).toEqual(["Invoice Drafts", "Invoices for Approval", "Payments Out", "Recurring Invoices", "Vendors", "Vendors for Approval"]);
    expect(billpay.more).toEqual(["/billpay/workflows", "/billpay/roles", "/billpay/settings"]);
  });
});
