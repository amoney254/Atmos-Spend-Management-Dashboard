import { describe, expect, it, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { URGENCY, completionColor, gradientAt, paymentTimingColor, urgencyColor, urgencyFor } from "@/lib/chart-colors";
import { ApprovalDashes } from "@/components/primitives/approval-dashes";
import { CompletionBar } from "@/components/primitives/usage-bar";

const hue = (hsl: string) => Number(/hsl\(([\d.]+)/.exec(hsl)![1]);

describe("progress colors", () => {
  afterEach(cleanup);

  it("completion runs red when little is done to green when complete", () => {
    expect(completionColor(0)).toBe(gradientAt(0, "worse-to-better"));
    expect(completionColor(1)).toBe(gradientAt(1, "worse-to-better"));
    expect(hue(completionColor(0))).toBeLessThan(hue(completionColor(0.5)));
    expect(hue(completionColor(0.5))).toBeLessThan(hue(completionColor(1)));
    expect(hue(completionColor(1))).toBeGreaterThan(120);
  });

  it("urgency runs green not due, yellow this week, orange 1–30 days past, red 31+ past", () => {
    expect(urgencyColor("notDue")).toBe(gradientAt(0, "better-to-worse"));
    expect(urgencyColor("longOverdue")).toBe(gradientAt(1, "better-to-worse"));
    const hues = (["notDue", "dueThisWeek", "overdue", "longOverdue"] as const).map((u) => hue(urgencyColor(u)));
    expect(hues).toEqual([...hues].sort((a, b) => b - a));
    expect(hues[1]).toBeGreaterThan(40);
    expect(hues[1]).toBeLessThan(75);
    expect(hues[2]).toBeLessThan(40);
    expect(hues[3]).toBeLessThanOrEqual(12);
    expect([urgencyFor(20), urgencyFor(3), urgencyFor(-5), urgencyFor(-45)]).toEqual(["notDue", "dueThisWeek", "overdue", "longOverdue"]);
    expect(URGENCY.notDue).toBe(0);
  });

  it("payment timing warms toward the terms and turns red 31+ days late", () => {
    expect(paymentTimingColor(0, 30)).toBe(urgencyColor("notDue"));
    expect(paymentTimingColor(30, 30)).toBe(urgencyColor("dueThisWeek"));
    expect(paymentTimingColor(70, 30)).toBe(urgencyColor("longOverdue"));
    expect(hue(paymentTimingColor(45, 30))).toBeLessThan(hue(paymentTimingColor(30, 30)));
  });

  it("approval dashes color done segments by the chain's progress and keep pending ones grey", () => {
    const { container } = render(<ApprovalDashes done={2} total={4} />);
    const dashes = [...container.querySelectorAll("span > span")] as HTMLElement[];
    expect(dashes).toHaveLength(4);
    expect(dashes[0].style.backgroundColor).not.toBe("");
    expect(dashes[3]).toHaveClass("bg-track");
    cleanup();
    const full = render(<ApprovalDashes done={4} total={4} />);
    expect(full.container.firstElementChild).toHaveAttribute("data-progress", "1");
  });

  it("completion bars fill to the share done with the reversed gradient", () => {
    const { getByTestId, getByRole } = render(<CompletionBar done={3} total={4} ariaLabel="Receipts collected" />);
    expect(getByTestId("completion-fill").style.width).toBe("75%");
    const stops = [...getByTestId("completion-fill").style.backgroundImage.matchAll(/rgb\((\d+), (\d+), (\d+)\)/g)].map((m) => m.slice(1).map(Number));
    expect(stops[0][0]).toBeGreaterThan(stops[0][1]); // starts red
    expect(stops[stops.length - 1][1]).toBeGreaterThan(stops[stops.length - 1][0]); // ends green
    expect(getByRole("progressbar")).toHaveAttribute("aria-label", "Receipts collected: 3 of 4");
  });
});
