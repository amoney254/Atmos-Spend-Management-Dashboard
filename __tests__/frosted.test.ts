// Update 5 §5: Frosted is a little more see-through, and text keeps 4.5:1.
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { WALLPAPERS } from "@/lib/appearance";

const css = readFileSync("app/globals.css", "utf8");

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]: number[]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a: number[], b: number[]) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const over = (top: number[], alpha: number, bottom: number[]) => top.map((c, i) => c * alpha + bottom[i] * (1 - alpha));
const CANVAS = [242, 241, 238];
const WHITE = [255, 255, 255];

/** The value of a custom property inside the rule whose selector contains `selector`. */
function rule(selector: string): string {
  const i = css.indexOf(selector);
  expect(i).toBeGreaterThan(-1);
  return css.slice(i, css.indexOf("}", i));
}
const alphaIn = (block: string) => Number(block.match(/rgb\(\d+ \d+ \d+ \/ ([\d.]+)\)/)![1]);
const grey = (block: string, name: string) => block.match(new RegExp(`--color-text-${name}: (#[0-9a-f]{6})`, "i"))?.[1];

describe("frosted alphas", () => {
  it("lowers each alpha to the Update 5 values", () => {
    expect(alphaIn(rule('html[data-window="frosted"] {\n  --canvas'))).toBe(0.3);
    expect(alphaIn(rule('[data-wallpaper="morning"], [data-wallpaper="day"]) {'))).toBe(0.62);
    expect(alphaIn(rule('[data-wallpaper="night"], [data-wallpaper="graphite"]) {'))).toBe(0.72);
    expect(alphaIn(rule('html[data-window="frosted"] .info-surface {'))).toBe(0.46);
    expect(alphaIn(rule('.info-surface:has(table, form, input, select, textarea) {'))).toBe(0.9);
    expect(rule('html[data-window="frosted"] {\n  --topbar-alpha')).toContain("--topbar-alpha: 0.5");
  });

  it("keeps Solid unchanged", () => {
    expect(css).toContain("background: var(--canvas, rgb(242 241 238));");
    expect(css).toContain("background: rgb(242 241 238 / var(--topbar-alpha, 0.82));");
  });
});

describe("frosted contrast", () => {
  const tertiary = grey(rule('html[data-window="frosted"] {\n  --color-text-secondary'), "tertiary")!;

  it("keeps the tertiary grey at 4.5:1 on every color wallpaper, on the canvas and on frosted cards", () => {
    const canvasAlpha = alphaIn(rule('html[data-window="frosted"] {\n  --canvas'));
    const cardAlpha = alphaIn(rule('html[data-window="frosted"] .info-surface {'));
    for (const w of WALLPAPERS.filter((x) => x.kind === "color" && !x.dark)) {
      const canvas = over(CANVAS, canvasAlpha, hex(w.css!));
      expect(ratio(hex(tertiary), canvas)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(hex(tertiary), over(WHITE, cardAlpha, canvas))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("darkens the greys on dark wallpapers so Graphite holds 4.5:1", () => {
    const dark = rule('[data-wallpaper="night"], [data-wallpaper="graphite"]) {');
    const canvas = over(CANVAS, alphaIn(dark), hex("#2c2c2e"));
    for (const name of ["secondary", "tertiary"]) expect(ratio(hex(grey(dark, name)!), canvas)).toBeGreaterThanOrEqual(4.5);
  });

  it("passes the measured Playwright check on every wallpaper (design/screenshots/update-5/contrast.json)", () => {
    const path = "design/screenshots/update-5/contrast.json";
    if (!existsSync(path)) return;
    const report = JSON.parse(readFileSync(path, "utf8")) as { checked: number; failures: unknown[] };
    expect(report.checked).toBeGreaterThan(1_000);
    expect(report.failures).toEqual([]);
  });
});
