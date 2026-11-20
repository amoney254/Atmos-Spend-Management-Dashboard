// Update 3 QA: the size matrix with layout assertions, screenshots, spend
// container paging, agent mode switching, and a short video.
//
//   npm run build && npx next start -p 3200
//   node scripts/update3-qa.mjs http://localhost:3200
//
// Output: design/screenshots/update-3/ (qa-log.json lists every check).
// Exits 1 if any assertion fails.
import { createRequire } from "node:module";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = process.argv[2] ?? "http://localhost:3200";
const OUT = path.resolve("design/screenshots/update-3");
mkdirSync(path.join(OUT, "video"), { recursive: true });

const SIZES = [[1280, 720], [1288, 648], [1440, 900], [1512, 860], [1728, 1000], [1920, 1080], [2560, 1440]];
const PAGES = [["/overview", "overview"], ["/card/transactions", "card-transactions"], ["/billpay/approvals", "invoices-for-approval"]];
const log = [];
const failures = [];
const check = (name, ok, detail) => {
  log.push({ name, ok, detail });
  if (!ok) failures.push({ name, detail });
};

async function open(browser, { width, height, windowStyle = "solid", video, route }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width >= 1920 ? 1 : 2, reducedMotion: video ? "no-preference" : "reduce", ...(video ? { recordVideo: { dir: path.join(OUT, "video"), size: { width: 1440, height: 900 } } } : {}) });
  await ctx.addInitScript((s) => {
    try {
      localStorage.setItem("atmos.appearance", JSON.stringify({ wallpaper: "dynamic", window: s }));
    } catch {}
  }, windowStyle);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(2026, 9, 19, 13, 0, 0));
  if (route) {
    await page.goto(BASE + route, { waitUntil: "load" });
    await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
    // Let the simulated loading finish and the figures settle.
    await page.waitForTimeout(2500);
  }
  return { ctx, page };
}

/** The four Overview assertions, measured in the page. */
async function overviewChecks(page) {
  return page.evaluate(() => {
    const win = document.querySelector("[data-app-window]").getBoundingClientRect();
    const tile = document.querySelector(".first-row-tile");
    const t = tile.getBoundingClientRect();
    const inside = (r, box) => r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5 && r.left >= box.left - 0.5 && r.right <= box.right + 0.5;
    const visible = { top: Math.max(win.top, t.top), bottom: Math.min(win.bottom, t.bottom), left: Math.max(win.left, t.left), right: Math.min(win.right, t.right) };
    const parts = { figure: tile.querySelector(".figure"), legend: tile.querySelector("ul"), bar: tile.querySelector("[role=meter], [role=progressbar]") ?? tile.querySelector("[aria-label*='limit']") };
    const heroInside = Object.fromEntries(Object.entries(parts).map(([k, el]) => [k, !!el && inside(el.getBoundingClientRect(), visible)]));
    const needs = document.querySelector("[data-testid=needs-you]").getBoundingClientRect();
    const needsVisible = needs.bottom <= win.bottom + 0.5;
    // Overflow: clipped boxes whose content is bigger than the box, excluding intentional
    // scroll and clip areas (the window, carousels, truncated text, photos, capsules).
    const overflowing = [];
    for (const el of document.querySelectorAll("#main *")) {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      if (!/(hidden|clip)/.test(cs.overflowX + cs.overflowY)) continue;
      if (el.closest(".spend-viewport, .photo-tile, .card-face, .sr-only, [data-fit-body] li, [inert]") || cs.textOverflow === "ellipsis" || el.classList.contains("truncate") || el.classList.contains("line-clamp-2")) continue;
      if (/rounded-full/.test(el.className) && el.clientHeight < 400 && el.querySelector(".capsule-fill, .seg-grow, span")) continue; // capsule and bar tracks clip their fills
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) overflowing.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 3).join(".")} ${el.scrollWidth}x${el.scrollHeight} > ${el.clientWidth}x${el.clientHeight}`);
    }
    // Smallest visible text.
    let minFont = 99;
    let minText = "";
    const walker = document.createTreeWalker(document.querySelector("[data-app-window]"), NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const n = walker.currentNode;
      if (!n.textContent.trim()) continue;
      const el = n.parentElement;
      if (!el || el.closest(".sr-only, [aria-hidden=true] .sr-only")) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < minFont) {
        minFont = fs;
        minText = n.textContent.trim().slice(0, 30);
      }
    }
    return { rootPx: parseFloat(getComputedStyle(document.documentElement).fontSize), heroInside, needsVisible, overflowing: overflowing.slice(0, 8), overflowCount: overflowing.length, minFont, minText };
  });
}

const browser = await chromium.launch();

for (const [w, h] of SIZES) {
  for (const windowStyle of ["solid", "frosted"]) {
    const { ctx, page } = await open(browser, { width: w, height: h, windowStyle, route: "/overview" });
    const r = await overviewChecks(page);
    const tag = `${w}x${h} ${windowStyle}`;
    check(`${tag}: card balance figure, legend and bar inside the window`, Object.values(r.heroInside).every(Boolean), r.heroInside);
    check(`${tag}: bottom of Needs you visible`, r.needsVisible, null);
    check(`${tag}: no element overflows its container`, r.overflowCount === 0, r.overflowing);
    check(`${tag}: no text under 11px`, r.minFont >= 11, { minFont: r.minFont, text: r.minText, rootPx: r.rootPx });
    if (windowStyle === "solid") {
      await page.screenshot({ path: path.join(OUT, `overview-${w}x${h}.jpg`), type: "jpeg", quality: 82 });
      for (const [route, slug] of PAGES.slice(1)) {
        await page.goto(BASE + route, { waitUntil: "load" });
        await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(2500);
        await page.screenshot({ path: path.join(OUT, `${slug}-${w}x${h}.jpg`), type: "jpeg", quality: 82 });
      }
    } else {
      await page.screenshot({ path: path.join(OUT, `overview-frosted-${w}x${h}.jpg`), type: "jpeg", quality: 82 });
    }
    await ctx.close();
  }
}

// Spend container paging: dots, arrow, pager, keyboard, swipe.
{
  const { ctx, page } = await open(browser, { width: 1440, height: 900, route: "/overview" });
  const box = page.locator("[data-testid=spend-container]");
  await box.scrollIntoViewIfNeeded();
  const pageNo = () => page.locator(".spend-track").getAttribute("data-page");
  await page.getByRole("button", { name: /Next page: Top vendors/ }).click();
  check("paging: arrow opens page 2", (await pageNo()) === "2", null);
  await page.getByRole("button", { name: /Show page 1 of 2/ }).click();
  check("paging: dot returns to page 1", (await pageNo()) === "1", null);
  await box.focus();
  await page.keyboard.press("ArrowRight");
  check("paging: → opens page 2", (await pageNo()) === "2", null);
  await page.keyboard.press("ArrowLeft");
  check("paging: ← returns to page 1", (await pageNo()) === "1", null);
  const b = await box.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + 100);
  await page.mouse.wheel(120, 0);
  await page.waitForTimeout(200);
  check("paging: horizontal swipe opens page 2", (await pageNo()) === "2", await pageNo());
  if ((await pageNo()) !== "2") await page.getByRole("button", { name: /Next page: Top vendors/ }).click();
  await page.waitForTimeout(400);
  const pager = page.getByTestId("vendor-pager");
  const prev = pager.getByRole("button", { name: "Previous two vendors" });
  const next = pager.getByRole("button", { name: "Next two vendors" });
  check("pager: previous disabled at 1–2", await prev.isDisabled(), await pager.textContent());
  await next.click();
  check("pager: next shows 3–4", /3–4 of/.test(await pager.textContent()), await pager.textContent());
  await page.waitForTimeout(400);
  await box.screenshot({ path: path.join(OUT, "spend-top-vendors.jpg"), type: "jpeg", quality: 85 });
  await page.getByRole("button", { name: /Previous page: All spend/ }).click();
  await page.waitForTimeout(400);
  await box.screenshot({ path: path.join(OUT, "spend-all-spend.jpg"), type: "jpeg", quality: 85 });
  await ctx.close();
}

// Agent settings switch between Autonomous and Fixed schedule.
{
  const { ctx, page } = await open(browser, { width: 1440, height: 900, route: "/agents" });
  const settings = page.getByTestId("followup-settings");
  check("agents: autonomous shows guardrails", await settings.getByTestId("guardrails").isVisible(), null);
  await settings.getByRole("tab", { name: "Fixed schedule" }).click();
  check("agents: fixed schedule shows the cadence", await settings.getByTestId("fixed-cadence").isVisible(), null);
  await settings.getByRole("tab", { name: "Autonomous" }).click();
  check("agents: back to autonomous", await settings.getByTestId("guardrails").isVisible(), null);
  await page.addStyleTag({ content: ".app-window{position:relative!important;inset:auto!important;margin:16px!important;overflow:visible!important}.app-topbar{position:relative!important}" });
  await page.screenshot({ path: path.join(OUT, "agents.jpg"), type: "jpeg", quality: 82, fullPage: true });
  await ctx.close();
}

// Video: resize 2560×1440 → 1288×648 on the Overview, page the spend container and the vendor ranks, open an agent timeline.
{
  const { ctx, page } = await open(browser, { width: 2560, height: 1440, video: true });
  await page.goto(BASE + "/overview", { waitUntil: "load" });
  await page.waitForTimeout(1800);
  const steps = 14;
  for (let i = 1; i <= steps; i++) {
    const w = Math.round(2560 - ((2560 - 1288) * i) / steps);
    const h = Math.round(1440 - ((1440 - 648) * i) / steps);
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(220);
  }
  await page.waitForTimeout(800);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(600);
  const box = page.locator("[data-testid=spend-container]");
  await page.locator("[data-app-window]").evaluate((el) => el.scrollTo({ top: el.scrollHeight * 0.45, behavior: "smooth" }));
  await page.waitForTimeout(900);
  await box.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /Next page: Top vendors/ }).click();
  await page.waitForTimeout(900);
  for (let i = 0; i < 2; i++) {
    await page.getByTestId("vendor-pager").getByRole("button", { name: "Next two vendors" }).click();
    await page.waitForTimeout(900);
  }
  await page.getByRole("button", { name: /Previous page: All spend/ }).click();
  await page.waitForTimeout(900);
  await page.goto(BASE + "/card/transactions?tab=missing&txn=T-5104", { waitUntil: "load" });
  await page.waitForTimeout(1500);
  await page.locator("[data-testid=agent-timeline]").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1800);
  const video = page.video();
  await ctx.close();
  renameSync(await video.path(), path.join(OUT, "video", "update-3-motion.webm"));
}

await browser.close();
writeFileSync(path.join(OUT, "qa-log.json"), JSON.stringify({ checks: log.length, failures }, null, 2) + "\n");
console.log(`${log.length} checks, ${failures.length} failed`);
for (const f of failures) console.log("FAIL", f.name, JSON.stringify(f.detail));
process.exit(failures.length ? 1 : 0);
