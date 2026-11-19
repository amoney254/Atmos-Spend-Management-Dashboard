import { describe, expect, it, beforeEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { TrendSparkline } from "@/components/primitives/trend-sparkline";

const rising = [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 150];

describe("TrendSparkline", () => {
  beforeEach(() => cleanup());

  it("betterWhen lower marks an above-trend final point as worse (red)", () => {
    const { getByTestId } = render(<TrendSparkline data={rising} betterWhen="lower" />);
    expect(getByTestId("sparkline-last")).toHaveAttribute("data-tone", "worse");
  });

  it("the default keeps higher-is-better", () => {
    const { getByTestId } = render(<TrendSparkline data={rising} />);
    expect(getByTestId("sparkline-last")).toHaveAttribute("data-tone", "better");
  });

  it("draws the projected final segment dashed", () => {
    const { container } = render(<TrendSparkline data={rising} projectedLast />);
    const dashed = container.querySelectorAll("line[data-projected]");
    expect(dashed).toHaveLength(1);
    expect(dashed[0].getAttribute("stroke-dasharray")).toBeTruthy();
  });

  it("pace mode draws the reference line and colors red when October runs above it", () => {
    const sep = [10, 20, 30, 40, 50];
    const { getByTestId, queryByTestId } = render(<TrendSparkline data={[12, 25, 38, 52, 66]} reference={sep} mode="pace" betterWhen="lower" />);
    expect(getByTestId("sparkline-reference")).toBeInTheDocument();
    expect(queryByTestId("sparkline-trend")).not.toBeInTheDocument();
    expect(getByTestId("sparkline-last")).toHaveAttribute("data-tone", "worse");
    cleanup();
    const below = render(<TrendSparkline data={[8, 15, 22, 30, 40]} reference={sep} mode="pace" betterWhen="lower" />);
    expect(below.getByTestId("sparkline-last")).toHaveAttribute("data-tone", "better");
  });
});
