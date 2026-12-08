import "./test-utils";
import { describe, expect, it, vi, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PAY_FLY_MS, PayButton } from "@/components/primitives/pay-button";

const setReduced = (on: boolean) => {
  window.matchMedia = ((q: string) => ({ matches: on && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
};

describe("PayButton", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("is solid ink with the plane left of the label", () => {
    setReduced(false);
    render(<PayButton>Make a payment</PayButton>);
    const b = screen.getByRole("button", { name: "Make a payment" });
    expect(b.className).toContain("bg-text-primary");
    expect(b.firstElementChild?.className).toContain("pay-plane");
    expect(b.querySelectorAll("svg")).toHaveLength(2);
  });

  it("flies the plane away once, then runs the action", () => {
    setReduced(false);
    vi.useFakeTimers();
    const onClick = vi.fn();
    render(<PayButton onClick={onClick}>Pay $10.00</PayButton>);
    const b = screen.getByRole("button", { name: "Pay $10.00" });
    fireEvent.click(b);
    expect(b.className).toContain("pay-flying");
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.click(b);
    act(() => void vi.advanceTimersByTime(PAY_FLY_MS));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("with reduced motion acts at once", () => {
    setReduced(true);
    const onClick = vi.fn();
    render(<PayButton onClick={onClick}>Pay</PayButton>);
    fireEvent.click(screen.getByRole("button", { name: "Pay" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
