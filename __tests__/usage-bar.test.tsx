import { describe, expect, it, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { UsageBar, usageFillStyle, usageTone } from "@/components/primitives/usage-bar";

describe("UsageBar", () => {
  afterEach(cleanup);

  it("fills to the used share in ink, orange above 80% of the limit", () => {
    expect(usageFillStyle(10, 100)).toMatchObject({ width: "10%", backgroundColor: "var(--color-text-primary)" });
    expect(usageFillStyle(50, 100)).toMatchObject({ width: "50%", backgroundColor: "var(--color-text-primary)" });
    expect(usageFillStyle(85, 100)).toMatchObject({ width: "85%", backgroundColor: "var(--color-accent)" });
    expect(usageFillStyle(100, 100)).toMatchObject({ width: "100%" });
    expect(usageFillStyle(50, 100).backgroundImage).toBeUndefined();
  });

  it("renders the over-limit state", () => {
    render(<UsageBar used={27_500} limit={25_000} showLabel ariaLabel="Card •••• 4821 monthly limit" />);
    expect(screen.getByText("Over limit by $2,500")).toHaveClass("text-negative");
    expect(screen.getByTestId("usage-fill")).toHaveClass("bg-negative");
    expect(screen.getByTestId("usage-fill").style.width).toBe("100%");
  });

  it("picks the percent color by threshold", () => {
    expect([usageTone(50), usageTone(70), usageTone(90), usageTone(91)]).toEqual(["secondary", "warning", "warning", "negative"]);
    render(<UsageBar used={12_480} limit={25_000} showLabel ariaLabel="Card •••• 4821 monthly limit" />);
    expect(screen.getByTestId("usage-percent")).toHaveClass("text-text-secondary");
    expect(screen.getByRole("meter")).toHaveAttribute("aria-label", "Card •••• 4821 monthly limit: $12,480 of $25,000 used");
    expect(screen.getByRole("meter")).toHaveAttribute("aria-valuenow", "12480");
  });
});
