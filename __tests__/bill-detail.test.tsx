import "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, within, cleanup, fireEvent } from "@testing-library/react";
import { navState } from "./test-utils";
import { BillDetailView } from "@/components/billpay/detail/bill-detail-view";
import { billsStore } from "@/lib/stores/billpay-store";

describe("bill detail", () => {
  beforeEach(() => {
    cleanup();
    billsStore.reset();
    navState.pathname = "/billpay/bills/B-1001";
  });

  it("switching Pay with to FlexPay 60 on B-1001 shows $528.58 and Dec 28, 2026", () => {
    render(<BillDetailView billId="B-1001" />);
    const payWith = screen.getByRole("group", { name: "Pay with" });
    fireEvent.click(within(payWith).getByLabelText(/FlexPay 60/));
    expect(within(payWith).getByLabelText(/FlexPay 60/)).toBeChecked();
    const card = payWith.closest("div.rounded-xl")!;
    expect(within(card as HTMLElement).getAllByText("$528.58").length).toBeGreaterThan(0);
    expect(within(card as HTMLElement).getByText(/Dec 28, 2026/)).toBeInTheDocument();
    expect(within(card as HTMLElement).getByText(/\$17,308\.98/)).toBeInTheDocument();
  });

  it("offers exactly ACH, FlexPay 30 and FlexPay 60 — no card option", () => {
    render(<BillDetailView billId="B-1001" />);
    const payWith = screen.getByRole("group", { name: "Pay with" });
    const radios = within(payWith).getAllByRole("radio");
    expect(radios).toHaveLength(3);
    expect(within(payWith).queryByText(/card/i)).toBeNull();
  });

  it("disables FlexPay with the reason when the bill is a possible duplicate", () => {
    render(<BillDetailView billId="B-1002" />);
    const payWith = screen.getByRole("group", { name: "Pay with" });
    expect(within(payWith).getByLabelText(/FlexPay 30/)).toBeDisabled();
    expect(within(payWith).getAllByText(/possible duplicate/).length).toBeGreaterThan(0);
  });

  it("shows the approval chain and approve action for Amanda", () => {
    render(<BillDetailView billId="B-1001" />);
    expect(screen.getByRole("button", { name: "Approve and schedule" })).toBeInTheDocument();
    expect(screen.getAllByText("Dana Whitfield").length).toBeGreaterThan(0);
  });
});
