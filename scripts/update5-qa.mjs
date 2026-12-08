// Update 5 QA: Payments Out (by property, collapsed and expanded), Make a
// Payment (ACH and FlexPay), Agents, Overview, Card › Statements and Rewards,
// at 1288×648 and 1920×1080 in Solid and Frosted, with checks.
//
//   npm run build && npx next start -p 3200
//   node scripts/update5-qa.mjs http://localhost:3200
//
// Output: design/screenshots/update-5/ (qa-log.json lists every check).
// Exits 1 if any check fails.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = process.argv[2] ?? "http://localhost:3200";
const OUT = path.resolve("design/screenshots/update-5");
mkdirSync(OUT, { recursive: true });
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
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.setFixedTime(new Date(2026, 9, 19, 13, 0, 0));
  await page.goto(BASE + route, { waitUntil: "load" });
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(2500);
  return { ctx, page, errors };
}

/** Scrolls a section to just under the sticky top bar and shoots the viewport (element shots of content inside the scrolling app window clip oddly). */
const shot = async (loc, file) => {
  await loc.evaluate((el) => {
    const win = document.querySelector("[data-app-window]");
    const bar = document.querySelector(".app-topbar")?.getBoundingClientRect().height ?? 0;
    if (win) win.scrollTop += el.getBoundingClientRect().top - win.getBoundingClientRect().top - bar - 12;
  });
  await loc.page().waitForTimeout(400);
  await loc.page().screenshot({ path: path.join(OUT, file), type: "jpeg", quality: 85 });
};
const viewport = async (page, file) => page.screenshot({ path: path.join(OUT, file), type: "jpeg", quality: 85 });

/** Text that would scroll sideways out of its frame. */
async function overflow(page, sel) {
  return page.evaluate((s) => {
    const root = document.querySelector(s);
    if (!root) return ["missing " + s];
    const box = root.getBoundingClientRect();
    return [...root.querySelectorAll("*")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.right > box.right + 1 && !el.closest(".overflow-x-auto");
    }).slice(0, 5).map((el) => el.className.toString().slice(0, 60));
  }, sel);
}

const browser = await chromium.launch();
for (const windowStyle of ["solid", "frosted"]) {
  for (const [w, h] of SIZES) {
    const tag = `${windowStyle}-${w}x${h}`;

    // Overview: the first screen, and the Statement due tile counting down to Nov 21.
    {
      const { ctx, page, errors } = await open(browser, { width: w, height: h, windowStyle, route: "/overview" });
      await viewport(page, `overview-${tag}.jpg`);
      const due = await page.getByText("Statement due", { exact: true }).locator("xpath=ancestor::*[@data-card][1]").textContent();
      check(`${tag} overview: statement due Nov 21`, /due Nov 21/.test(due), due.slice(0, 160));
      check(`${tag} overview: no page errors`, errors.length === 0, errors);
      await ctx.close();
    }

    // Payments Out: tiles and the by-property table, collapsed and expanded.
    {
      const { ctx, page, errors } = await open(browser, { width: w, height: h, windowStyle, route: "/billpay/payments-out" });
      await viewport(page, `payments-out-${tag}.jpg`);
      const table = page.getByTestId("by-property-cash");
      await shot(table, `payments-out-by-property-${tag}.jpg`);
      const tiles = await page.evaluate(() => {
        const read = (label) => [...document.querySelectorAll("*")].find((el) => el.childElementCount === 0 && el.textContent === label && !el.closest("table"))?.parentElement?.parentElement?.textContent ?? "";
        return { cash: read("Cash on hand"), out: read("Cash out next 4 weeks") };
      });
      const totals = await page.evaluate(() => ({ op: document.querySelector("[data-testid=total-operating] [title]")?.textContent, out: document.querySelector("[data-testid=total-out] [title]")?.textContent }));
      const norm = (s) => (s ?? "").replace(/K\b/g, "k");
      check(`${tag} payments out: totals equal the tiles`, norm(tiles.cash).includes(norm(totals.op)) && norm(tiles.out).includes(norm(totals.out)), { tiles, totals });
      const cov = await page.$$eval("[data-coverage]", (els) => els.map((e) => +e.getAttribute("data-coverage")));
      check(`${tag} payments out: every row covered ≥1.2×`, cov.length === 13 && cov.every((c) => c >= 1.2), cov);
      check(`${tag} payments out: table stays in its card`, (await overflow(page, "[data-testid=by-property-cash]")).length === 0, await overflow(page, "[data-testid=by-property-cash]"));
      await page.getByTestId("expand-row").first().click();
      await page.waitForTimeout(400);
      const expanded = page.getByTestId("expanded-cash");
      check(`${tag} payments out: a row expands to 4 weeks and next payments`, (await expanded.getByText(/^Week of /).count()) === 4, null);
      await shot(page.locator("[data-expanded-row]").locator("xpath=preceding-sibling::tr[1]"), `payments-out-by-property-expanded-${tag}.jpg`);
      check(`${tag} payments out: no page errors`, errors.length === 0, errors);
      await ctx.close();
    }

    // Make a Payment: ACH, then FlexPay.
    {
      const { ctx, page, errors } = await open(browser, { width: w, height: h, windowStyle, route: "/payments/new" });
      const form = page.getByTestId("make-payment");
      await shot(page.getByTestId("amount-choice"), `make-payment-ach-${tag}.jpg`);
      check(`${tag} make a payment: courtesy note under the date`, (await page.getByTestId("courtesy-note").textContent()).includes("still counts as on time"), null);
      check(`${tag} make a payment: September paid by autopay Oct 18`, (await page.getByTestId("amount-choice").textContent()).includes("paid by autopay on Oct 18"), null);
      const flex = page.getByTestId("pay-with").getByRole("radio", { name: /FlexPay/ });
      if (await flex.isEnabled()) {
        await flex.check();
        await page.waitForTimeout(300);
        const quote = await page.getByTestId("flexpay-quote").textContent();
        check(`${tag} make a payment: FlexPay shows fee, repayment date and amount`, /Fee \(1\.57%\)/.test(quote) && /You repay/.test(quote) && /Dec 21/.test(quote), quote);
      } else check(`${tag} make a payment: FlexPay disabled with the reason`, /available/.test(await page.getByTestId("pay-with").textContent()), null);
      await shot(page.getByTestId("pay-with"), `make-payment-flexpay-${tag}.jpg`);
      void form;
      check(`${tag} make a payment: no page errors`, errors.length === 0, errors);
      await ctx.close();
    }

    // Agents: receipts only, with each hotel's bounds.
    {
      const { ctx, page, errors } = await open(browser, { width: w, height: h, windowStyle, route: "/agents" });
      await viewport(page, `agents-${tag}.jpg`);
      const text = await page.locator("main").textContent();
      check(`${tag} agents: receipt follow-ups only`, !/USALI coding|Invoice capture/.test(text) && (await page.getByTestId("agent-receipts").count()) === 1, null);
      await shot(page.getByTestId("hotel-bounds"), `agents-bounds-${tag}.jpg`);
      check(`${tag} agents: bounds table stays in its card`, (await overflow(page, "[data-testid=agent-receipts]")).length === 0, await overflow(page, "[data-testid=agent-receipts]"));
      check(`${tag} agents: no page errors`, errors.length === 0, errors);
      await ctx.close();
    }

    // Card › Statements and Rewards.
    for (const [route, name] of [["/card/statements", "statements"], ["/card/rewards", "rewards"]]) {
      const { ctx, page, errors } = await open(browser, { width: w, height: h, windowStyle, route });
      await viewport(page, `${name}-${tag}.jpg`);
      if (name === "statements") check(`${tag} statements: Sep due Oct 21, Oct due Nov 21`, /Oct 21/.test(await page.locator("main").textContent()) && /Nov 21/.test(await page.locator("main").textContent()), null);
      check(`${tag} ${name}: no page errors`, errors.length === 0, errors);
      await ctx.close();
    }
  }
}
await browser.close();

writeFileSync(path.join(OUT, "qa-log.json"), JSON.stringify({ checks: log.length, failed: failures.length, log }, null, 2));
console.log(`${log.length} checks, ${failures.length} failed`);
for (const f of failures) console.log("FAIL", f.name, JSON.stringify(f.detail).slice(0, 400));
process.exit(failures.length ? 1 : 0);
