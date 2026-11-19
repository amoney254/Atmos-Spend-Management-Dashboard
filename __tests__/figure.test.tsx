import { describe, expect, it, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { formatLike, parseFigure, splitFigure } from "@/lib/figure";
import { Figure } from "@/components/primitives/figure";

describe("splitFigure", () => {
  it("splits money into symbol, integer and cents", () => {
    expect(splitFigure("$11,530.58")).toEqual({ sign: "", symbol: "$", integer: "11,530", cents: ".58", suffix: "", unit: "" });
  });

  it("keeps compact decimals at full size and draws the suffix as lowercase k", () => {
    expect(splitFigure("$184.2K")).toEqual({ sign: "", symbol: "$", integer: "184.2", cents: "", suffix: "k", unit: "" });
    expect(splitFigure("$3.42M")).toMatchObject({ integer: "3.42", suffix: "M", cents: "" });
  });

  it("handles negative values, whole dollars, units and percents", () => {
    expect(splitFigure("−$1,184.00")).toMatchObject({ sign: "−", symbol: "$", integer: "1,184", cents: ".00" });
    expect(splitFigure("$482,310")).toMatchObject({ symbol: "$", integer: "482,310", cents: "" });
    expect(splitFigure("33 days")).toEqual({ sign: "", symbol: "", integer: "33", cents: "", suffix: "", unit: "days" });
    expect(splitFigure("12.4%")).toMatchObject({ integer: "12.4", suffix: "%", cents: "" });
  });

  it("returns text that isn't a figure whole", () => {
    expect(parseFigure("Oct 31")).toBeNull();
    expect(splitFigure("Oct 31")).toMatchObject({ integer: "Oct 31", symbol: "", cents: "" });
  });

  it("formats in-between values the same way, so a count-up settles exactly", () => {
    const spec = parseFigure("$11,530.58")!;
    expect(formatLike(spec, 0)).toBe("$0.00");
    expect(formatLike(spec, 5432.1)).toBe("$5,432.10");
    expect(formatLike(spec, spec.value)).toBe("$11,530.58");
    expect(formatLike(parseFigure("$184.5K")!, 92.25)).toBe("$92.3k");
  });
});

describe("<Figure>", () => {
  afterEach(cleanup);

  it("exposes the final value to screen readers and hides the drawn parts", () => {
    const { container } = render(<Figure value="$11,530.58" size="tile" />);
    expect(screen.getByText("$11,530.58")).toHaveClass("sr-only");
    const drawn = container.querySelector("[aria-hidden]")!;
    expect(drawn.textContent).toBe("$11,530.58");
    expect(drawn.querySelector(".figure-symbol")).toHaveTextContent("$");
    expect(drawn.querySelector(".figure-cents")).toHaveTextContent(".58");
  });

  it("shows the final value at once under tests (no count-up)", () => {
    const { container } = render(<Figure value="$184.5K" size="hero" />);
    expect(container.querySelector("[data-countup]")).toHaveAttribute("data-countup", "done");
    expect(container.querySelector(".figure-suffix")).toHaveTextContent("k");
    expect(container.querySelector("[data-figure]")).toHaveClass("figure-hero");
  });

  it("steps down a size for long values", () => {
    const { container } = render(<Figure value="$1,234,567.89" size="tile" />);
    expect(container.querySelector("[data-figure]")).toHaveClass("figure-tile-longer");
  });
});
