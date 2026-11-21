import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { barRadius, compactMoney, gridlines, niceStep, stackSpans } from "@/lib/logic/bar-geometry";
import { StackedBar } from "@/components/charts/bars";
import { SegmentBar } from "@/components/charts/grammar";

function bar(props: Partial<Parameters<typeof StackedBar>[0]> = {}) {
  const { container } = render(
    <svg>
      <StackedBar x={0} y={0} width={20} height={100} segments={[{ value: 60, color: "ink" }, { value: 40, color: "orange" }]} {...props} />
    </svg>
  );
  return container;
}

describe("bar geometry (Update 4)", () => {
  it("rounds only the bar's outer shape: one clip rect with a radius, plain segment rects", () => {
    const c = bar();
    const clip = c.querySelectorAll("clipPath rect");
    expect(clip).toHaveLength(1);
    expect(clip[0].getAttribute("rx")).toBe("6");
    const segs = c.querySelectorAll("rect[data-segment]");
    expect(segs).toHaveLength(2);
    segs.forEach((s) => {
      expect(s.hasAttribute("rx")).toBe(false);
      expect(s.hasAttribute("ry")).toBe(false);
    });
  });

  it("joins card onto invoices with a flat edge and no gap", () => {
    const c = bar();
    const [inv, card] = [...c.querySelectorAll("rect[data-segment]")];
    expect(Number(card.getAttribute("data-start"))).toBe(Number(inv.getAttribute("data-start")) + Number(inv.getAttribute("data-length")));
    // Invoices from the baseline (60px), card above it (40px), filling the bar exactly.
    expect(Number(inv.getAttribute("data-length"))).toBe(60);
    expect(Number(card.getAttribute("data-length"))).toBe(40);
    const spans = stackSpans([182_400, 3_100, 9_000], 173);
    for (let i = 1; i < spans.length; i++) expect(spans[i].start).toBe(spans[i - 1].start + spans[i - 1].length);
    expect(spans.at(-1)!.start + spans.at(-1)!.length).toBeCloseTo(173, 9);
  });

  it("clamps the radius for short or thin bars, so they never become pills or circles", () => {
    expect(barRadius(28, 200, 6)).toBe(6);
    expect(barRadius(28, 4, 6)).toBe(2);
    expect(barRadius(8, 200, 6)).toBe(4);
    expect(barRadius(0, 10, 6)).toBe(0);
    const c = bar({ height: 5 });
    expect(c.querySelector("clipPath rect")!.getAttribute("rx")).toBe("2.5");
  });

  it("draws non-zero segments at least 2px long and nothing for zero", () => {
    const spans = stackSpans([100_000, 50], 120);
    expect(spans).toHaveLength(2);
    expect(spans[1].length).toBe(2);
    expect(spans[0].length + spans[1].length).toBeCloseTo(120, 9);
    expect(stackSpans([0, 500], 80)).toEqual([{ index: 1, start: 0, length: 80 }]);
    expect(stackSpans([0, 0], 80)).toEqual([]);
    expect(stackSpans([10, 5], 0)).toEqual([]);
    expect(bar({ segments: [{ value: 0, color: "a" }, { value: 0, color: "b" }] }).querySelector("[data-bar]")).toBeNull();
    const zero = bar({ segments: [{ value: 0, color: "a" }, { value: 9, color: "b" }] });
    expect(zero.querySelectorAll("rect[data-segment]")).toHaveLength(1);
  });

  it("puts gridlines on round values from the nice-number function", () => {
    expect(gridlines(95_000)).toEqual([0, 50_000, 100_000]);
    expect(gridlines(180_000)).toEqual([0, 100_000, 200_000]);
    expect(gridlines(620_000)).toEqual([0, 400_000, 800_000]);
    expect(gridlines(1_860_000)).toEqual([0, 1_000_000, 2_000_000]);
    for (const max of [1, 7, 830, 12_345, 2_750_000]) {
      const g = gridlines(max);
      expect(g).toHaveLength(3);
      expect(g[2]).toBeGreaterThanOrEqual(max);
      expect(g[1]).toBe(niceStep(max / 2));
      const f = g[1] / 10 ** Math.floor(Math.log10(g[1]));
      expect([1, 2, 2.5, 3, 4, 5]).toContain(f);
    }
  });

  it("formats compact currency without cents", () => {
    expect(compactMoney(1_080_000)).toBe("$1.08M");
    expect(compactMoney(244_000)).toBe("$244k");
    expect(compactMoney(158_309.49)).toBe("$158.3k");
    expect(compactMoney(50_000)).toBe("$50k");
    expect(compactMoney(0)).toBe("$0");
    expect(compactMoney(2_000_000)).toBe("$2M");
  });

  it("draws the segment bar as one shape with no gaps or track", () => {
    const { container } = render(<SegmentBar ariaLabel="split" segments={[{ key: "i", label: "Invoices", value: 80, color: "ink", amount: "$80" }, { key: "c", label: "Card", value: 20, color: "orange", amount: "$20" }]} />);
    expect(container.querySelectorAll("[data-bar]")).toHaveLength(1);
    expect(container.querySelectorAll("rect[data-segment]")).toHaveLength(2);
    expect(container.querySelector(".bg-track, .gap-1")).toBeNull();
    const empty = render(<SegmentBar ariaLabel="none" segments={[{ key: "i", label: "Invoices", value: 0, color: "ink", amount: "$0" }]} />);
    expect(empty.container.querySelector("[data-bar], .bg-track")).toBeNull();
  });
});
