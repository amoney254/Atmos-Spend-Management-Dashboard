import { vi } from "vitest";
// Future financing implementation stays covered; launch defaults are tested in launch-scope.test.tsx.
vi.mock("@/lib/launch-scope", async (importOriginal) => ({ ...await importOriginal<object>(), LAUNCH_FEATURES: { flexPay: true, agents: false } }));
import "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, within, cleanup, fireEvent } from "@testing-library/react";
import { navState } from "./test-utils";
import { BillDetailView } from "@/components/billpay/detail/bill-detail-view";
import { billsStore } from "@/lib/stores/billpay-store";

describe("invoice detail", () => {
  beforeEach(() => {
    cleanup();
    billsStore.reset();
    navState.pathname = "/billpay/bills/B-1001";
  });

  it("switching Pay with to FlexPay 60 on B-1001 shows $528.58 and Dec 28, 2026", () => {
    render(<BillDetailView billId="B-1001" />);
    const payWith = screen.getByRole("group", { name: "Pay with" });
    fireEvent.click(within(payWith).getByRole("radio", { name: "FlexPay" }));
    fireEvent.click(within(payWith).getByLabelText(/FlexPay 60/));
    expect(within(payWith).getByLabelText(/FlexPay 60/)).toBeChecked();
    const card = payWith.closest("[data-card]")!;
    expect(within(card as HTMLElement).getAllByText("$528.58").length).toBeGreaterThan(0);
    expect(within(card as HTMLElement).getByText(/Dec 28, 2026/)).toBeInTheDocument();
    expect(within(card as HTMLElement).getByText(/\$17,308\.98/)).toBeInTheDocument();
  });

  it("offers ACH, Wire, Check and FlexPay, each with its two options — no card option", () => {
    render(<BillDetailView billId="B-1001" />);
    const payWith = screen.getByRole("group", { name: "Pay with" });
    const groups = () => within(payWith).getAllByRole("radio").filter((r) => r.getAttribute("name")?.startsWith("pay-group"));
    expect(groups().map((r) => r.getAttribute("aria-label"))).toEqual(["ACH", "Wire", "Check", "FlexPay"]);
    expect(within(payWith).queryByText(/card/i)).toBeNull();
    const options = (group: string) => within(within(payWith).getByRole("radiogroup", { name: `${group} options` })).getAllByRole("radio").map((r) => r.getAttribute("aria-label"));
    expect(options("ACH")).toEqual(["Standard ACH", "Same-day ACH"]);
    fireEvent.click(within(payWith).getByRole("radio", { name: "Wire" }));
    expect(options("Wire")).toEqual(["Domestic wire", "International wire"]);
    expect(within(payWith).queryByRole("radiogroup", { name: "ACH options" })).toBeNull();
    fireEvent.click(within(payWith).getByRole("radio", { name: "Check" }));
    expect(options("Check")).toEqual(["e-Check", "Paper check"]);
    fireEvent.click(within(payWith).getByRole("radio", { name: "Paper check" }));
    expect(within(payWith).getByRole("radio", { name: "Paper check" })).toBeChecked();
    fireEvent.click(within(payWith).getByRole("radio", { name: "FlexPay" }));
    expect(options("FlexPay")).toEqual(["FlexPay 30", "FlexPay 60"]);
  });

  it("records the rail: same-day ACH arrives on the pay date and shows in the history", () => {
    render(<BillDetailView billId="B-1001" />);
    const payWith = screen.getByRole("group", { name: "Pay with" });
    fireEvent.click(within(payWith).getByRole("radio", { name: "Same-day ACH" }));
    const bill = billsStore.getState().find((b) => b.id === "B-1001")!;
    expect(bill.payment).toMatchObject({ method: "ach", rail: "ach-same-day", vendorArrivalDate: bill.payment.payDate });
    expect(bill.history[0].action).toBe("Changed pay method to Same-day ACH");
  });

  it("disables FlexPay with the reason when the invoice is a possible duplicate", () => {
    render(<BillDetailView billId="B-1002" />);
    const payWith = screen.getByRole("group", { name: "Pay with" });
    expect(within(payWith).getByRole("radio", { name: "FlexPay" })).toBeDisabled();
    expect(within(payWith).getAllByText(/possible duplicate/).length).toBeGreaterThan(0);
  });

  it("shows the approval chain and approve action for Amanda", () => {
    render(<BillDetailView billId="B-1001" />);
    expect(screen.getByRole("button", { name: "Approve and schedule" })).toBeInTheDocument();
    expect(screen.getAllByText("Dana Whitfield").length).toBeGreaterThan(0);
  });
});
