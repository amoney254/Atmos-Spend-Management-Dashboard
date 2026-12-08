import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ROOT_FONT_SIZE_CSS, rootFontPx } from "@/lib/logic/scale";
import { fittedRows, splitRows } from "@/lib/logic/fitted-rows";

describe("root scale", () => {
  it("is 16px at 1440×900 and stays within 85%–125%", () => {
    expect(rootFontPx(1440, 900)).toBe(16);
    expect(rootFontPx(1288, 648)).toBe(13.6); // the MacBook capture hits the floor
    expect(rootFontPx(1920, 1080)).toBeCloseTo(19.2, 5);
    expect(rootFontPx(2560, 1440)).toBe(20); // capped
    expect(rootFontPx(1280, 720)).toBe(13.6);
    for (const [w, h] of [[1024, 600], [1512, 860], [1728, 1000], [3840, 2160], [800, 2000]]) {
      const px = rootFontPx(w, h);
      expect(px).toBeGreaterThanOrEqual(13.6);
      expect(px).toBeLessThanOrEqual(20);
    }
  });

  it("uses whichever of width and height is tighter", () => {
    expect(rootFontPx(2560, 900)).toBe(16); // short and wide: height decides
    expect(rootFontPx(1440, 1600)).toBe(16); // tall and narrow: width decides
  });

  it("leaves phones at 16px", () => {
    expect(rootFontPx(390, 844)).toBe(16);
  });

  it("matches the stylesheet", () => {
    const css = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
    expect(css).toContain(`font-size: ${ROOT_FONT_SIZE_CSS};`);
  });
});

describe("fitted lists", () => {
  it("shows every row when they fit, otherwise leaves room for View all", () => {
    expect(fittedRows(14, 3.5, 4, 1.75)).toBe(4);
    expect(fittedRows(12, 3.5, 4, 1.75)).toBe(2); // 12 − 1.75 = 10.25 → 2 rows
    expect(fittedRows(1, 3.5, 4, 1.75)).toBe(0);
    expect(fittedRows(20, 3.5, 0, 1.75)).toBe(0);
  });

  it("splits one card between Needs you and ΛTMOS is on it", () => {
    const base = { primary: { total: 4, rowRem: 3.5 }, secondary: { total: 25, rowRem: 2.75, headerRem: 4.25 }, viewAllRem: 1.75 };
    // Tall: all four needs rows, then as many receipts as fit.
    expect(splitRows({ ...base, availableRem: 26 })).toEqual({ primary: 4, secondary: 2 });
    // Short: needs rows first, receipts can drop to zero.
    expect(splitRows({ ...base, availableRem: 18 })).toEqual({ primary: 2, secondary: 1 });
    expect(splitRows({ ...base, availableRem: 13 })).toEqual({ primary: 1, secondary: 0 });
    // Never more than exist.
    expect(splitRows({ ...base, availableRem: 80, secondary: { ...base.secondary, total: 2 } })).toEqual({ primary: 4, secondary: 2 });
  });
});
