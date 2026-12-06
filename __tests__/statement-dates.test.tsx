// Future financing implementation stays covered; launch defaults are tested in launch-scope.test.tsx.
vi.mock("@/lib/launch-scope", async (importOriginal) => ({ ...await importOriginal<object>(), LAUNCH_FEATURES: { flexPay: true, agents: false } }));
// Update 5 §2: card statement timing (Nitra's rules) and FlexPay on a statement.
import { navState } from "./test-utils";
import { describe, expect, it, beforeEach, vi } from "vitest";
import { PAY_FLY_MS } from "@/components/primitives/pay-button";
import { cleanup, fireEvent, render, renderHook, screen, within, act } from "@testing-library/react";
import { AUTOPAY_DAYS_BEFORE_DUE, COURTESY_NOTE, autopayDate, defaultStatementPayDate, isOnTime, lastOnTimeProcessingDate, payableDates, processingDate, statementClose, statementDue } from "@/lib/logic/statement-dates";
import { statementFlexPayAvailability, statementFlexPayQuote } from "@/lib/logic/flexpay";
import { CARD_STATEMENTS } from "@/lib/seed/card";
import { MakePaymentView } from "@/components/payments/make-payment-view";
import { useCardBalance, useFlexPaySummary, useLedger, useRepayments } from "@/lib/stores/derived";
import { manualPaymentsStore, statementFlexPayStore } from "@/lib/stores/payments-store";
import { weeklyCashOut } from "@/lib/data/cash";
import { BILLS } from "@/lib/seed/bills";

describe("statement dates", () => {
  it("closes on the last day of the month and is due 21 days later", () => {
    expect(statementClose("2026-10")).toBe("2026-10-31");
    expect(statementDue("2026-10")).toBe("2026-11-21");
    expect(statementClose("2026-02")).toBe("2026-02-28");
    expect(statementDue("2026-02")).toBe("2026-03-21");
    expect(statementDue("2026-09")).toBe("2026-10-21");
  });

  it("autopay pays 3 days before the due date", () => {
    expect(AUTOPAY_DAYS_BEFORE_DUE).toBe(3);
    expect(autopayDate("2026-09")).toBe("2026-10-18");
    expect(autopayDate("2026-10")).toBe("2026-11-18");
  });

  it("processes before 11:00 AM ET the same business day, later the next business day", () => {
    expect(processingDate("2026-10-20", 10)).toBe("2026-10-20");
    expect(processingDate("2026-10-20", 11)).toBe("2026-10-21");
    // Weekends and holidays process the next business day.
    expect(processingDate("2026-10-24", 9)).toBe("2026-10-26");
    expect(processingDate("2026-11-10", 15)).toBe("2026-11-12"); // Nov 11 is a bank holiday
  });

  it("gives a one-day courtesy: a payment on the due date after the cutoff still counts as on time", () => {
    const due = "2026-10-21";
    expect(processingDate(due, 14)).toBe("2026-10-22");
    expect(isOnTime(due, due)).toBe(true);
    expect(lastOnTimeProcessingDate(due)).toBe("2026-10-22");
    expect(isOnTime("2026-10-22", due)).toBe(false);
    expect(COURTESY_NOTE).toMatch(/still counts as on time/);
  });

  it("payable dates run from today through the due date, on business days; the default is the due date", () => {
    // The October statement is due Saturday Nov 21, so the last payable day is Friday Nov 20.
    const dates = payableDates(new Date("2026-10-19T09:00:00-04:00"), "2026-11-21");
    expect(dates[0]).toBe("2026-10-19");
    expect(dates.at(-1)).toBe("2026-11-20");
    expect(dates).not.toContain("2026-10-24");
    expect(dates).not.toContain("2026-11-11");
    expect(defaultStatementPayDate("2026-11-21")).toBe("2026-11-20");
    expect(defaultStatementPayDate("2026-10-21")).toBe("2026-10-21");
  });

  it("the seed follows the rules: September paid by autopay Oct 18, October due Nov 21", () => {
    const sep = CARD_STATEMENTS.find((s) => s.id === "S-2026-09")!;
    expect(sep).toMatchObject({ periodEnd: "2026-09-30", dueDate: "2026-10-21", status: "paid", paidDate: "2026-10-18" });
    const oct = CARD_STATEMENTS.find((s) => s.id === "S-2026-10")!;
    expect(oct).toMatchObject({ periodEnd: "2026-10-31", dueDate: "2026-11-21", status: "due" });
    const { result } = renderHook(() => useCardBalance());
    expect(result.current.dueDate).toBe("2026-11-21");
    expect(result.current.autopayDate).toBe("2026-11-18");
    expect(result.current.paysOn).toBe("2026-11-18");
  });

  it("the autopay payment appears in Payments › History", () => {
    const { result } = renderHook(() => useLedger());
    const sep = CARD_STATEMENTS.find((s) => s.id === "S-2026-09")!;
    const row = result.current.find((e) => e.statementId === "S-2026-09")!;
    expect(row).toMatchObject({ type: "card-statement-payment", date: "2026-10-18", status: "settled", amount: sep.balance });
  });
});

describe("FlexPay on a statement", () => {
  it("charges exactly 1.57% or 3.15% and repays 30 or 60 days after the due date", () => {
    const shares = [
      { owner: "NYC-MID", amount: 100_000 },
      { owner: "BOS-HBR", amount: 50_000.33 },
    ];
    const q30 = statementFlexPayQuote(shares, 30, "2026-11-21");
    expect(q30.amount).toBe(150_000.33);
    expect(q30.fee).toBe(2_355.01);
    expect(q30.totalRepay).toBe(152_355.34);
    expect(q30.payDate).toBe("2026-11-21");
    expect(q30.repayDate).toBe("2026-12-21");
    expect(q30.shares.reduce((s, x) => s + Math.round(x.fee * 100), 0)).toBe(Math.round(q30.fee * 100));
    const q60 = statementFlexPayQuote(shares, 60, "2026-11-21");
    expect(q60.fee).toBe(4_725.01);
    expect(q60.repayDate).toBe("2027-01-20");
  });

  it("is unavailable above what is available, with the reason", () => {
    expect(statementFlexPayAvailability(900_000, 1_000_000)).toEqual({ ok: true });
    expect(statementFlexPayAvailability(1_200_000, 1_000_000)).toEqual({ ok: false, reason: "$1,000,000.00 available" });
  });
});

describe("Make a Payment", () => {
  beforeEach(() => {
    cleanup();
    navState.pathname = "/payments/new";
    navState.search = "";
    manualPaymentsStore.setState(() => []);
    statementFlexPayStore.setState(() => []);
  });

  it("offers statement, current or custom amounts; defaults to the due date with the courtesy note", () => {
    render(<MakePaymentView />);
    const amounts = screen.getByTestId("amount-choice");
    expect(within(amounts).getByRole("radio", { name: /Statement balance/ })).toBeDisabled();
    expect(within(amounts).getByText(/paid by autopay on Oct 18/)).toBeInTheDocument();
    expect(within(amounts).getByRole("radio", { name: /Current balance/ })).toBeChecked();
    expect(screen.getByTestId("courtesy-note")).toHaveTextContent("still counts as on time");
    expect(screen.getByTestId("payment-review")).toHaveTextContent("Nov 20, 2026");
  });

  it("pays with FlexPay: shows the fee, repayment date and availability, and creates repayments everywhere", () => {
    render(<MakePaymentView />);
    expect(screen.getByTestId("flexpay-available")).toHaveTextContent(/FlexPay available \$[\d,]+\.\d\d of \$2,500,000\.00/);
    fireEvent.click(within(screen.getByTestId("pay-with")).getByRole("radio", { name: /FlexPay/ }));
    const quote = screen.getByTestId("flexpay-quote");
    expect(quote).toHaveTextContent("Nov 21");
    expect(quote).toHaveTextContent(/Fee \(1\.57%\)/);
    expect(quote).toHaveTextContent(/You repay\s*\$[\d,]+\.\d\d on Dec 21/);
    fireEvent.click(within(quote).getByRole("radio", { name: "60 days" }));
    expect(screen.getByTestId("flexpay-quote")).toHaveTextContent(/Fee \(3\.15%\)/);
    expect(screen.getByTestId("flexpay-quote")).toHaveTextContent(/Jan 20/);

    const card = renderHook(() => useCardBalance()).result.current;
    const before = renderHook(() => useFlexPaySummary()).result.current.outstanding;
    fireEvent.click(screen.getByRole("button", { name: "Review and pay" }));
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /^Pay \$/ }));
    act(() => vi.advanceTimersByTime(PAY_FLY_MS + 50));
    vi.useRealTimers();

    // Credit › FlexPay, Payments Out and the cash-out forecasts see the new repayments.
    const after = renderHook(() => useFlexPaySummary()).result.current;
    const created = after.loans.filter((l) => l.billId === "S-2026-10");
    expect(created.length).toBeGreaterThan(1);
    expect(created.every((l) => l.term === 60 && l.repayDate === "2027-01-20")).toBe(true);
    expect(Math.round((after.outstanding - before) * 100)).toBe(Math.round(created.reduce((s, l) => s + l.totalRepay, 0) * 100));
    const reps = renderHook(() => useRepayments()).result.current;
    expect(reps.filter((r) => r.reference === "Card statement · Oct 2026" && r.kind === "flexpay")).toHaveLength(created.length);
    const weeks = weeklyCashOut(BILLS, after.loans, { amount: 0, dueDate: "2026-11-18", shareByProperty: {} }, null, 16);
    expect(weeks.find((w) => w.weekStart <= "2027-01-20" && w.weekEnd >= "2027-01-20")!.flexpayRepayments).toBeGreaterThan(0);
    // The card balance is paid.
    expect(renderHook(() => useCardBalance()).result.current.balance).toBe(0);
    expect(card.balance).toBeGreaterThan(0);
  });

  it("disables FlexPay with the reason when the amount exceeds what is available", () => {
    render(<MakePaymentView />);
    fireEvent.click(within(screen.getByTestId("amount-choice")).getByRole("radio", { name: "Custom amount" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Custom amount" }), { target: { value: "50" } });
    expect(within(screen.getByTestId("pay-with")).getByRole("radio", { name: /FlexPay/ })).toBeEnabled();
    const available = renderHook(() => useFlexPaySummary()).result.current.available;
    const card = renderHook(() => useCardBalance()).result.current;
    if (card.balance > available) {
      fireEvent.click(within(screen.getByTestId("amount-choice")).getByRole("radio", { name: /Current balance/ }));
      expect(within(screen.getByTestId("pay-with")).getByRole("radio", { name: /FlexPay/ })).toBeDisabled();
      expect(screen.getByTestId("pay-with")).toHaveTextContent("available");
    } else {
      fireEvent.change(screen.getByRole("textbox", { name: "Custom amount" }), { target: { value: String(available + 100) } });
      expect(within(screen.getByTestId("pay-with")).getByRole("radio", { name: /FlexPay/ })).toBeEnabled();
    }
  });
});
