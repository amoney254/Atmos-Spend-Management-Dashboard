// Update 2 screenshots and video. Run against a production server:
//
//   npm run build && npx next start -p 3200
//   node scripts/update2-qa.mjs http://localhost:3200
//
// Output: design/screenshots/update-2/. Uses the pre-installed Playwright.
import { createRequire } from "node:module";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = process.argv[2] ?? "http://localhost:3200";
const OUT = path.resolve("design/screenshots/update-2");
mkdirSync(path.join(OUT, "video"), { recursive: true });
const log = [];

// The window scrolls inside a fixed frame; for full-page captures let it grow with its content.
const UNFIX = ".app-window{position:relative!important;inset:auto!important;margin:16px!important;overflow:visible!important;min-height:calc(100vh - 32px)} @media (max-width:639px){.app-window{margin:0!important}}";

async function open(browser, { route, width = 1440, height = 900, scale = 2, wallpaper = "dynamic", windowStyle = "solid", hour = 9, video } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, ...(video ? { recordVideo: { dir: path.join(OUT, "video"), size: { width, height } } } : {}) });
  await ctx.addInitScript(([w, s]) => {
    try {
      localStorage.setItem("atmos.appearance", JSON.stringify({ wallpaper: w, window: s }));
    } catch {}
  }, [wallpaper, windowStyle]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(2026, 9, 19, hour, 0, 0));
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  if (route) {
    await page.goto(BASE + route, { waitUntil: "load", timeout: 60_000 });
    await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
    await page.waitForTimeout(1500);
  }
  return { ctx, page, errors };
}

async function full(browser, route, file, opts = {}) {
  const { ctx, page, errors } = await open(browser, { route, ...opts });
  if (opts.before) await opts.before(page);
  await page.addStyleTag({ content: UNFIX });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, file), fullPage: true, type: "jpeg", quality: 80 });
  log.push({ file, route, errors: errors.slice(0, 3) });
  await ctx.close();
}

async function frame(browser, route, file, opts = {}) {
  const { ctx, page, errors } = await open(browser, { route, ...opts });
  if (opts.before) await opts.before(page);
  await page.screenshot({ path: path.join(OUT, file), type: "jpeg", quality: 82 });
  log.push({ file, route, ...opts, before: undefined, errors: errors.slice(0, 3) });
  await ctx.close();
}

async function element(browser, route, selector, file, opts = {}) {
  const { ctx, page, errors } = await open(browser, { route, ...opts });
  const el = page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(900);
  if (opts.hover) {
    await page.locator(opts.hover).hover();
    await page.waitForTimeout(500);
  }
  const box = await el.boundingBox();
  await page.screenshot({ path: path.join(OUT, file), clip: { x: box.x - 16, y: box.y - (opts.hover ? 120 : 16), width: box.width + 32, height: box.height + (opts.hover ? 136 : 32) }, type: "jpeg", quality: 85 });
  log.push({ file, route, errors: errors.slice(0, 3) });
  await ctx.close();
}

const browser = await chromium.launch();

// Overview: spend over time by day, week and month (month with a tooltip over a season band).
for (const v of ["day", "week", "month"]) {
  await element(browser, `/overview?spend=${v}`, "[data-testid=spend-over-time]", `overview-spend-${v}.jpg`, v === "month" ? { hover: "[data-testid=spend-over-time] [data-state]:nth-child(9)" } : {});
}
await full(browser, "/overview", "overview-full.jpg");

// Card › Cards: people, departments, properties.
await full(browser, "/card/cards", "card-cards-people.jpg");
await full(browser, "/card/cards?view=departments", "card-cards-departments.jpg");
await full(browser, "/card/cards?view=properties", "card-cards-properties.jpg");

// Rewards, and the tier request before and after attaching the receipt.
await full(browser, "/card/rewards", "card-rewards.jpg");
await frame(browser, "/card/rewards?tier=everything-else&request=T-5104", "card-rewards-tier-request.jpg");
await frame(browser, "/card/rewards?tier=everything-else&request=T-5104", "card-rewards-tier-request-receipt.jpg", {
  before: async (page) => {
    await page.getByRole("button", { name: /Attach receipt/ }).click();
    await page.getByLabel("What was it?").selectOption("Guest amenities");
    await page.getByLabel("Note for Atmos").fill("Travel-size toothpaste for the front desk.");
    await page.waitForTimeout(300);
  },
});

// Agents, the receipt timeline in a card transaction, Settings.
await full(browser, "/agents", "agents.jpg", { before: async (p) => (await p.getByRole("button", { name: /Activity/ }).first().click(), p.waitForTimeout(500)) });
await frame(browser, "/card/transactions?tab=missing&txn=T-5104", "card-transaction-agent-timeline.jpg", {
  before: async (page) => {
    await page.waitForTimeout(600);
    await page.locator("[data-testid=agent-timeline]").scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
  },
});
await full(browser, "/settings?tab=appearance", "settings-appearance.jpg");
await full(browser, "/settings?tab=departments", "settings-departments.jpg");
await full(browser, "/card/transactions", "card-transactions-filters.jpg", { route: "/card/transactions?dept=fnb,rooms&team=kitchen" });

// The Overview in Solid and Frosted on Dynamic, Night and Graphite at three sizes.
for (const [w, h, scale] of [[1440, 900, 2], [1920, 1080, 1], [2560, 1440, 1]]) {
  for (const wallpaper of ["dynamic", "night", "graphite"]) {
    for (const windowStyle of ["solid", "frosted"]) {
      await frame(browser, "/overview", `overview-${windowStyle}-${wallpaper}-${w}x${h}.jpg`, { width: w, height: h, scale, wallpaper, windowStyle, hour: 18 });
    }
  }
}

// Video: pay-button hover loop, accordion open and close, wallpaper switch, frosted toggle.
{
  const { ctx, page } = await open(browser, { scale: 1, video: true, hour: 13 });
  await page.goto(BASE + "/payments", { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  const pay = page.locator("[data-pay-button]").first();
  await pay.hover();
  await page.waitForTimeout(3400);
  await page.mouse.move(700, 600, { steps: 8 });
  await page.waitForTimeout(500);
  await page.goto(BASE + "/overview", { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  const acc = page.getByRole("button", { name: /Since last Monday/ });
  await acc.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await acc.click();
  await page.waitForTimeout(1300);
  await acc.click();
  await page.waitForTimeout(900);
  await page.goto(BASE + "/settings?tab=appearance", { waitUntil: "networkidle" });
  await page.waitForTimeout(1000);
  for (const id of ["night", "stone", "lilac", "graphite", "dawn", "dynamic"]) {
    const opt = page.locator(`[data-wallpaper-option=${id}]`);
    await opt.scrollIntoViewIfNeeded();
    await opt.click();
    await page.waitForTimeout(900);
  }
  await page.locator("[data-app-window]").evaluate((el) => el.scrollTo({ top: 0, behavior: "smooth" }));
  await page.waitForTimeout(600);
  await page.getByRole("tab", { name: "Frosted" }).click();
  await page.waitForTimeout(1300);
  await page.getByRole("tab", { name: "Solid" }).click();
  await page.waitForTimeout(900);
  await page.getByRole("tab", { name: "Frosted" }).click();
  await page.waitForTimeout(1300);
  const video = page.video();
  await ctx.close();
  renameSync(await video.path(), path.join(OUT, "video", "update-2-motion.webm"));
}

await browser.close();
writeFileSync(path.join(OUT, "qa-log.json"), JSON.stringify(log, null, 2) + "\n");
const problems = log.filter((l) => l.errors?.length);
console.log(`${log.length} captures, ${problems.length} with console errors`);
for (const p of problems) console.log(p.file, p.errors.join(" | "));
