// Visual QA: screenshots every route in ALL_PAGES, key pages at three widths,
// the Overview at each daypart, a reduced-motion pass and a short interaction
// video. Run against a production server:
//
//   npm run build && npx next start -p 3200
//   node scripts/visual-qa.mjs http://localhost:3200
//
// Output goes to design/screenshots/. Uses the pre-installed Playwright.
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = process.argv[2] ?? "http://localhost:3200";
const OUT = path.resolve("design/screenshots");
const SEED_DAY = [2026, 9, 19]; // the viewer's clock only picks the backdrop; data stays on SEED_NOW

// Routes come from nav-config.ts so the list never drifts from ALL_PAGES.
const navSource = readFileSync("components/layout/nav-config.ts", "utf8");
const routes = [...new Set([...navSource.matchAll(/href: "(\/[^"]*)"/g)].map((m) => m[1]))];

const slug = (r) => r.replace(/^\//, "").replace(/[/?=&]/g, "-") || "root";
const log = [];

// The app window scrolls inside a fixed frame; full-page captures let it grow with its content.
const UNFIX = ".app-window{position:relative!important;inset:auto!important;margin:16px!important;overflow:visible!important} @media (max-width:639px){.app-window{margin:0!important}}";

async function settle(page) {
  // Scroll the window through so every count-up and chart entrance runs, then return to the top.
  await page.evaluate(async () => {
    const el = document.querySelector("[data-app-window]") ?? document.scrollingElement;
    for (let y = 0; y < el.scrollHeight; y += 500) {
      el.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 90));
    }
    el.scrollTo(0, 0);
  });
  await page.waitForTimeout(1400);
}

async function shoot(browser, { route, width, height, file, hour = 9, fullPage = true, reducedMotion }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, reducedMotion });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(...SEED_DAY, hour, 0, 0));
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(BASE + route, { waitUntil: "networkidle" });
  await settle(page);
  const overflow = await page.evaluate(() => {
    const el = document.querySelector("[data-app-window]");
    return Math.max(document.documentElement.scrollWidth - window.innerWidth, el ? el.scrollWidth - el.clientWidth : 0);
  });
  if (fullPage) await page.addStyleTag({ content: UNFIX });
  await page.screenshot({ path: file, fullPage, type: "jpeg", quality: 80 });
  log.push({ route, width, file: path.relative(OUT, file), overflowPx: overflow, errors: errors.slice(0, 3) });
  await ctx.close();
}

const browser = await chromium.launch();
// Keep update-2/ (scripts/update2-qa.mjs); refresh everything else.
for (const dir of ["1440", "1280", "390", "dayparts", "reduced-motion", "video"]) rmSync(path.join(OUT, dir), { recursive: true, force: true });
for (const dir of ["1440", "1280", "390", "dayparts", "reduced-motion", "video", "update-2"]) mkdirSync(path.join(OUT, dir), { recursive: true });

// Every route at 1440×900.
for (const route of routes) await shoot(browser, { route, width: 1440, height: 900, file: path.join(OUT, "1440", `${slug(route)}.jpg`) });

// A card detail page (not in ALL_PAGES) at 1440×900.
await shoot(browser, { route: "/card/cards/C-01", width: 1440, height: 900, file: path.join(OUT, "1440", "card-cards-C-01.jpg") });

// Key pages at 1280×800, and those plus Card › Cards and a card detail at 390×844.
for (const route of ["/overview", "/billpay/approvals", "/card/transactions"]) {
  await shoot(browser, { route, width: 1280, height: 800, file: path.join(OUT, "1280", `${slug(route)}.jpg`) });
}
for (const route of ["/overview", "/billpay/approvals", "/card/transactions", "/card/cards", "/card/cards/C-01"]) {
  await shoot(browser, { route, width: 390, height: 844, file: path.join(OUT, "390", `${slug(route)}.jpg`) });
}

// The Overview at each daypart (faked clock): morning, day, dusk, night.
for (const [name, hour] of [["morning", 8], ["day", 13], ["dusk", 18], ["night", 22]]) {
  await shoot(browser, { route: "/overview", width: 1440, height: 900, hour, fullPage: false, file: path.join(OUT, "dayparts", `overview-${name}.jpg`) });
}

// Reduced motion: final values at once, no movement.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(...SEED_DAY, 9, 0, 0));
  await page.goto(BASE + "/overview", { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  const check = await page.evaluate(() => ({
    countups: [...document.querySelectorAll("[data-countup]")].map((n) => n.getAttribute("data-countup")),
    capsuleAnimation: getComputedStyle(document.querySelector(".capsule-fill") ?? document.body).animationName,
    routeAnimation: getComputedStyle(document.querySelector(".route-enter") ?? document.body).animationName,
  }));
  await page.screenshot({ path: path.join(OUT, "reduced-motion", "overview.jpg"), type: "jpeg", quality: 80 });
  log.push({ route: "/overview", reducedMotion: check });
  await ctx.close();
}

// A short interaction video: load, hover the photo tile, a capsule and a table row, switch sections.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: path.join(OUT, "video"), size: { width: 1440, height: 900 } } });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(...SEED_DAY, 9, 0, 0));
  await page.goto(BASE + "/overview", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2200);
  await page.hover("section[aria-label='Card balance']");
  await page.waitForTimeout(1500);
  await page.mouse.move(700, 700, { steps: 12 });
  const capsule = page.locator("[data-state='current']").first();
  await capsule.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await capsule.hover();
  await page.waitForTimeout(1300);
  await page.locator("[data-state='past']").nth(2).hover();
  await page.waitForTimeout(1000);
  const row = page.locator("table[aria-label='Properties'] tbody tr").nth(1);
  await row.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await row.hover();
  await page.waitForTimeout(1200);
  await page.locator("[data-app-window]").evaluate((el) => el.scrollTo({ top: 0, behavior: "smooth" }));
  await page.waitForTimeout(900);
  for (const name of ["Card", "BillPay", "Payments", "Overview"]) {
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name }).click();
    await page.waitForTimeout(1700);
  }
  // Tilt a card face: it leans toward the pointer while its colors drift the other way.
  await page.goto(BASE + "/card/cards/C-01", { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  const face = await page.locator(".card-face").first().boundingBox();
  if (face) {
    const points = [[0.15, 0.2], [0.85, 0.2], [0.85, 0.85], [0.15, 0.85], [0.5, 0.5]];
    for (const [x, y] of points) {
      await page.mouse.move(face.x + face.width * x, face.y + face.height * y, { steps: 24 });
      await page.waitForTimeout(350);
    }
    await page.mouse.move(face.x + face.width + 200, face.y, { steps: 10 });
    await page.waitForTimeout(800);
  }
  const video = page.video();
  await ctx.close();
  renameSync(await video.path(), path.join(OUT, "video", "overview-motion.webm"));
}

await browser.close();
writeFileSync(path.join(OUT, "qa-log.json"), JSON.stringify(log, null, 2) + "\n");
const problems = log.filter((l) => l.overflowPx > 0 || l.errors?.length);
console.log(`${log.length} captures, ${problems.length} with overflow or console errors`);
for (const p of problems) console.log(p.route, p.width, `overflow ${p.overflowPx}px`, p.errors?.join(" | ") ?? "");
