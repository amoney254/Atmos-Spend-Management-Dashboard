import { navState } from "./test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { isLaunchHref, DEFERRED_ROUTES } from "@/lib/launch-scope";
import { MakePaymentView } from "@/components/payments/make-payment-view";
import { AutopayView } from "@/components/payments/autopay-view";
import { BillDetailView } from "@/components/billpay/detail/bill-detail-view";
import { AssistantPanel } from "@/components/assistant/assistant-panel";
import { ALL_PAGES } from "@/components/layout/nav-config";
import { manualPaymentsStore, statementFlexPayStore } from "@/lib/stores/payments-store";
import { setPropertyScope } from "@/lib/stores/scope-store";

describe("day-one entry boundaries", () => {
  beforeEach(() => { HTMLElement.prototype.scrollTo = vi.fn(); cleanup(); navState.pathname = "/payments/new"; navState.search = ""; setPropertyScope(null); });
  it.each(DEFERRED_ROUTES)("blocks %s including nested, query and trailing-slash URLs", (path) => {
    for (const suffix of ["", "/", "?tab=overview", "/saved-record?tab=flexpay"]) expect(isLaunchHref(path + suffix)).toBe(false);
    expect(isLaunchHref(path + "-other")).toBe(true);
  });
  it("retains core and infrastructure entry points", () => {
    for (const path of ["/expenses/E-1001", "/expenses/receipts", "/billpay/bills/B-1001", "/payments/new", "/card/cards/C-01", "/accounting/log", "/settings?tab=security", "/login/mfa", "/auth/callback"]) expect(isLaunchHref(path)).toBe(true);
    expect(ALL_PAGES.every((page) => isLaunchHref(page.href))).toBe(true);
  });
  it("legacy financing query cannot select financing or mutate its records", () => {
    navState.search = "flexpay=FP-1001";
    const oldLoans = statementFlexPayStore.getState();
    const oldPayments = manualPaymentsStore.getState();
    render(<MakePaymentView />);
    expect(screen.getByRole("radio", { name: /Card statement/ })).toBeChecked();
    expect(screen.queryByRole("radio", { name: /FlexPay/ })).toBeNull();
    expect(screen.queryByTestId("flexpay-available")).toBeNull();
    expect(screen.getByRole("radio", { name: /ACH/ })).toBeChecked();
    expect(statementFlexPayStore.getState()).toBe(oldLoans);
    expect(manualPaymentsStore.getState()).toBe(oldPayments);
  });
  it("bill pay retains standard rails and approval history without a financing upsell", () => {
    render(<BillDetailView billId="B-1001" />);
    expect(screen.getByRole("radio", { name: /^ACH$/ })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /^FlexPay$/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Activity/ })).toBeInTheDocument();
  });
  it("autopay only exposes card repayments", () => {
    render(<AutopayView />);
    expect(screen.getByRole("switch", { name: "Autopay for card statements" })).toBeInTheDocument();
    expect(screen.queryByText("FlexPay repayments")).toBeNull();
  });
  it("chat discloses local rules and answers without deferred navigation", async () => {
    render(<AssistantPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Ask ΛTMOS" }));
    expect(screen.getByText(/local rules, no AI service/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "What's my card balance?" }));
    await waitFor(() => expect(screen.getByRole("link", { name: /statement/i })).toBeInTheDocument());
    expect(screen.getAllByRole("link").every((link) => isLaunchHref(link.getAttribute("href")!))).toBe(true);
  });
});
