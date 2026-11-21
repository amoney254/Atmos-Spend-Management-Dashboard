// Update 4 QA: the rebuilt spend charts, at 1288×648 and 1920×1080 in Solid
// and Frosted, with layout assertions and before/after images.
//
//   npm run build && npx next start -p 3200
//   node scripts/update4-qa.mjs http://localhost:3200
//
// Output: design/screenshots/update-4/ (qa-log.json lists every check).
// Exits 1 if any assertion fails.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = process.argv[2] ?? "http://localhost:3200";
const OUT = path.resolve("design/screenshots/update-4");
mkdirSync(path.join(OUT, "after"), { recursive: true });
const SIZES = [[1288, 648], [1920, 1080]];
const log = [];
const failures = [];
const check = (name, ok, detail) => {
  log.push({ name, ok, detail });
  if (!ok) failures.push({ name, detail });
};

async function open(browser, { width, height, windowStyle, route }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  await ctx.addInitScript((s) => {
    try {
      localStorage.setItem("atmos.appearance", JSON.stringify({ wallpaper: "dynamic", window: s }));
    } catch {}
  }, windowStyle);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(2026, 9, 19, 13, 0, 0));
  await page.goto(BASE + route, { waitUntil: "load" });
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(2500);
  return { ctx, page };
}

const shot = async (loc, file) => {
  await loc.scrollIntoViewIfNeeded();
  await loc.page().waitForTimeout(300);
  await loc.screenshot({ path: path.join(OUT, file), type: "jpeg", quality: 88 });
};

/** Bar rules measured in the page: one clip per bar, no rounded segments, flat joins, no tracks. */
async function barRules(page, scopeSel) {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel);
    const bars = [...root.querySelectorAll("[data-bar]")];
    const issues = [];
    for (const b of bars) {
      if (b.querySelectorAll("clipPath rect").length !== 1) issues.push("clip count");
      const segs = [...b.querySelectorAll("rect[data-segment]")];
      if (segs.some((s) => s.hasAttribute("rx"))) issues.push("rounded segment");
      for (let i = 1; i < segs.length; i++) {
        const a = segs[i - 1];
        if (Math.abs(+segs[i].dataset.start - (+a.dataset.start + +a.dataset.length)) > 1e-6) issues.push("gap at join");
      }
      for (const s of segs) if (+s.dataset.length < 2 - 1e-6) issues.push("segment under 2px");
      const r = +b.querySelector("clipPath rect").getAttribute("rx");
      const box = b.querySelector("clipPath rect");
      const t = Math.min(+box.getAttribute("width"), +box.getAttribute("height"));
      const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
      if (r > Math.min(0.375 * rootPx, t / 2) + 1e-6) issues.push("radius too big");
    }
    const tracks = root.querySelectorAll(".bg-track, .glass-capsule, [class*='outline-dashed']").length;
    return { bars: bars.length, issues: [...new Set(issues)], tracks };
  }, scopeSel);
}

const browser = await chromium.launch();
for (const windowStyle of ["solid", "frosted"]) {
  for (const [w, h] of SIZES) {
    const tag = `${windowStyle}-${w}x${h}`;
    const { ctx, page } = await open(browser, { width: w, height: h, windowStyle, route: "/overview" });
    const box = page.locator("[data-testid=spend-container]");

    // Page 1 in Day, Week and Month, at rest and hovering a column.
    for (const view of ["day", "week", "month"]) {
      await page.getByRole("tab", { name: view[0].toUpperCase() + view.slice(1) }).click();
      await page.waitForTimeout(500);
      await shot(box, `all-spend-${view}-${tag}.jpg`);
      const rules = await barRules(page, "[data-testid=spend-container] .spend-page[aria-label='1 of 2']");
      check(`${tag} all spend ${view}: bar rules`, rules.bars > 0 && rules.issues.length === 0 && rules.tracks === 0, rules);
      const ticks = await page.locator("[data-testid=spend-container] [data-gridline]").count();
      check(`${tag} all spend ${view}: three gridlines`, ticks === 3, ticks);
      const hits = page.locator("[data-testid=spend-container] [data-hit]");
      const n = await hits.count();
      await hits.nth(n - 4).hover();
      await page.waitForTimeout(300);
      const legend = await page.getByTestId("spend-legend").textContent();
      const tip = await page.getByTestId("chart-tooltip").isVisible();
      const tipInside = await page.evaluate(() => {
        const t = document.querySelector("[data-testid=chart-tooltip]").getBoundingClientRect();
        const v = document.querySelector(".spend-viewport").getBoundingClientRect();
        return t.top >= v.top - 0.5 && t.bottom <= v.bottom + 0.5 && t.left >= v.left - 0.5 && t.right <= v.right + 0.5;
      });
      check(`${tag} all spend ${view}: hover legend and tooltip`, !legend.includes("%") && tip && tipInside, { legend, tip, tipInside });
      await shot(box, `all-spend-${view}-hover-${tag}.jpg`);
      await page.mouse.move(2, 2);
    }
    await page.getByRole("tab", { name: "Week" }).click();
    await page.waitForTimeout(300);

    // Page 2: first, second and last pages, then the drawer.
    const heights = await page.evaluate(() => [...document.querySelectorAll(".spend-page")].map((p) => ({ h: p.getBoundingClientRect().height, content: p.scrollHeight })));
    check(`${tag} both pages one height, content fits`, Math.abs(heights[0].h - heights[1].h) < 0.5 && heights.every((x) => x.content <= x.h + 1), heights);
    const before = (await box.boundingBox()).height;
    await page.getByRole("button", { name: /Next page: Top vendors/ }).click();
    await page.waitForTimeout(500);
    check(`${tag} container keeps its height across pages`, Math.abs((await box.boundingBox()).height - before) < 0.5, { before, after: (await box.boundingBox()).height });
    await shot(box, `top-vendors-p1-${tag}.jpg`);
    const v1 = await barRules(page, "[data-testid=spend-container] .spend-page[aria-label='2 of 2']");
    check(`${tag} top vendors: bar rules`, v1.bars === 5 && v1.issues.length === 0 && v1.tracks === 0, v1);
    const frac = () => page.$$eval("[data-testid=spend-container] [data-testid=vendor-row]", (rs) => rs.map((r) => +r.parentElement.querySelector("[data-hbar]").dataset.fraction));
    const f1 = await frac();
    await page.getByRole("button", { name: "Next five vendors" }).click();
    await page.waitForTimeout(400);
    await shot(box, `top-vendors-p2-${tag}.jpg`);
    const f2 = await frac();
    check(`${tag} top vendors: fixed scale across pages`, f1[0] === 1 && Math.max(...f2) <= f1[4] + 1e-9, { f1, f2 });
    const pager = page.getByTestId("vendor-pager");
    while (await page.getByRole("button", { name: "Next five vendors" }).isEnabled()) await page.getByRole("button", { name: "Next five vendors" }).click();
    await page.waitForTimeout(400);
    const label = await pager.textContent();
    check(`${tag} top vendors: last page shows the remainder`, /^\d+–(\d+) of \1$/.test(label.trim()), label);
    await shot(box, `top-vendors-last-${tag}.jpg`);
    await page.locator("[data-testid=vendor-row]").first().hover();
    await page.waitForTimeout(250);
    await shot(box, `top-vendors-hover-${tag}.jpg`);
    await page.getByRole("button", { name: "See all vendors" }).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, `vendors-drawer-${tag}.jpg`), type: "jpeg", quality: 85 });
    await page.getByRole("searchbox", { name: "Search vendors" }).fill("power");
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `vendors-drawer-search-${tag}.jpg`), type: "jpeg", quality: 85 });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);

    // The other charts the bar rules changed.
    const cash = page.locator("[data-card]", { has: page.getByText("Cash out, by week", { exact: true }) }).first();
    await shot(cash, `cash-out-by-week-${tag}.jpg`);
    const cr = await barRules(page, "#main");
    check(`${tag} overview: bar rules everywhere`, cr.issues.length === 0, cr);
    await shot(page.getByTestId("all-spend-tile"), `all-spend-this-month-${tag}.jpg`);
    await ctx.close();

    const an = await open(browser, { width: w, height: h, windowStyle, route: "/card/analytics" });
    const dept = an.page.locator("[data-card]", { has: an.page.getByText("Spend by department", { exact: true }) }).first();
    await shot(dept, `spend-by-department-${tag}.jpg`);
    const ar = await barRules(an.page, "#main");
    check(`${tag} analytics: bar rules`, ar.bars > 0 && ar.issues.length === 0 && ar.tracks === 0, ar);
    await an.ctx.close();
  }
}

// After images for the PR, matching design/screenshots/update-4/before/.
for (const [w, h] of SIZES) {
  const { ctx, page } = await open(browser, { width: w, height: h, windowStyle: "solid", route: "/overview" });
  const box = page.locator("[data-testid=spend-container]");
  await shot(box, `after/all-spend-${w}x${h}.jpg`);
  await page.getByRole("button", { name: /Next page: Top vendors/ }).click();
  await page.waitForTimeout(500);
  await shot(box, `after/top-vendors-${w}x${h}.jpg`);
  await ctx.close();
}
await browser.close();

writeFileSync(path.join(OUT, "qa-log.json"), JSON.stringify({ checks: log.length, failed: failures.length, log }, null, 2));
console.log(`${log.length} checks, ${failures.length} failed`);
for (const f of failures) console.log("FAIL", f.name, JSON.stringify(f.detail).slice(0, 400));
process.exit(failures.length ? 1 : 0);
