// Text contrast on every wallpaper, Solid and Frosted. For each text element
// in the first viewport of a page, it hides the text, screenshots the box,
// and compares the text color with the 5th-percentile-worst background pixel.
// Body text needs 4.5:1, large text (24px+, or 18.66px+ bold) 3:1.
//
//   npx next start -p 3200   (or a dev server)
//   node scripts/contrast-check.mjs http://localhost:3200 [/overview,/card/rewards]
//
// Writes design/screenshots/update-2/contrast.json and exits 1 on any failure.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = process.argv[2] ?? "http://localhost:3200";
const ROUTES = (process.argv[3] ?? "/overview,/settings?tab=appearance,/billpay/approvals").split(",");
const ALL_WALLPAPERS = ["dynamic", "morning", "day", "dusk", "night", "stone", "sand", "sage", "mist", "lilac", "graphite", "dawn", "tide"];
const WALLPAPERS = process.argv[4] ? process.argv[4].split(",") : ALL_WALLPAPERS;
const HOURS = { dynamic: [8, 13, 18, 22] };
const OUT = path.resolve(process.env.CONTRAST_OUT ?? "design/screenshots/update-2");
const WINDOWS = (process.env.CONTRAST_WINDOWS ?? "solid,frosted").split(",");
mkdirSync(OUT, { recursive: true });

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (r, g, b) => 0.2126 * lin(r / 255) + 0.7152 * lin(g / 255) + 0.0722 * lin(b / 255);
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

const browser = await chromium.launch();
const results = [];
for (const wallpaper of WALLPAPERS) {
  for (const hour of HOURS[wallpaper] ?? [13]) {
    for (const windowStyle of WINDOWS) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
      await ctx.addInitScript(([w, s]) => localStorage.setItem("atmos.appearance", JSON.stringify({ wallpaper: w, window: s })), [wallpaper, windowStyle]);
      const page = await ctx.newPage();
      await page.clock.setFixedTime(new Date(2026, 9, 19, hour, 0, 0));
      for (const route of ROUTES) {
        await page.goto(BASE + route, { waitUntil: "networkidle" });
        await page.waitForTimeout(900);
        // Text elements with their own text, visible in the first viewport, not on photo tiles.
        const items = await page.evaluate(() => {
          const out = [];
          const walker = document.createTreeWalker(document.querySelector("[data-app-window]"), NodeFilter.SHOW_TEXT);
          const seen = new Set();
          const frame = document.querySelector("[data-app-window]").getBoundingClientRect();
          while (walker.nextNode()) {
            const t = walker.currentNode;
            if (!t.textContent.trim()) continue;
            const el = t.parentElement;
            if (!el || seen.has(el) || el.closest(".photo-tile, .sr-only, [aria-hidden=true], svg, .card-face, button[role=radio]")) continue;
            seen.add(el);
            // The text's own line box, so rounded containers' corners don't count as background.
            const range = document.createRange();
            range.selectNodeContents(t);
            const r = range.getBoundingClientRect();
            const cs = getComputedStyle(el);
            if (r.width < 4 || r.height < 6 || r.bottom > frame.bottom || r.top < frame.top || cs.visibility === "hidden" || +cs.opacity === 0) continue;
            const id = `cc-${out.length}`;
            el.setAttribute("data-cc", id);
            out.push({ id, text: t.textContent.trim().slice(0, 40), color: cs.color, size: parseFloat(cs.fontSize), weight: +cs.fontWeight, box: { x: r.x, y: r.y, width: r.width, height: r.height } });
            if (out.length >= 80) break;
          }
          return out;
        });
        await page.addStyleTag({ content: "[data-cc]{color:transparent!important;text-shadow:none!important;caret-color:transparent!important} [data-cc] *{color:transparent!important}" });
        await page.waitForTimeout(100);
        for (const it of items) {
          const m = it.color.match(/[\d.]+/g).map(Number);
          const [r, g, b, a = 1] = m;
          const buf = await page.screenshot({ clip: it.box, type: "png" });
          const { data, width, height } = await decode(buf);
          const lums = [];
          for (let i = 0; i < width * height; i++) {
            const R = data[i * 4], G = data[i * 4 + 1], B = data[i * 4 + 2];
            // Text drawn with alpha mixes into the background it sits on.
            const tl = lum(r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a));
            lums.push(ratio(tl, lum(R, G, B)));
          }
          lums.sort((x, y) => x - y);
          const worst = lums[Math.floor(lums.length * 0.05)] ?? 21;
          const large = it.size >= 24 || (it.size >= 18.66 && it.weight >= 700);
          const need = large ? 3 : 4.5;
          results.push({ wallpaper: wallpaper === "dynamic" ? `dynamic@${hour}h` : wallpaper, window: windowStyle, route, text: it.text, size: it.size, contrast: Math.round(worst * 100) / 100, need, pass: worst >= need });
        }
      }
      await ctx.close();
    }
  }
}
await browser.close();

async function decode(buf) {
  const { PNG } = await import("pngjs").catch(() => ({ PNG: null }));
  if (PNG) return PNG.sync.read(buf);
  // Fallback: decode with the browser-free zlib path via Playwright's bundled image tools is not available; require pngjs.
  throw new Error("Install pngjs (npm i -D pngjs) to run the contrast check.");
}

const failures = results.filter((r) => !r.pass);
writeFileSync(path.join(OUT, "contrast.json"), JSON.stringify({ checked: results.length, failures }, null, 2) + "\n");
const worstBy = {};
for (const r of results) {
  const k = `${r.wallpaper} · ${r.window}`;
  if (!worstBy[k] || r.contrast / r.need < worstBy[k].contrast / worstBy[k].need) worstBy[k] = r;
}
for (const [k, r] of Object.entries(worstBy)) console.log(`${k.padEnd(28)} worst ${String(r.contrast).padStart(5)} (needs ${r.need}) "${r.text}" ${r.route}`);
console.log(`${results.length} text checks, ${failures.length} below threshold`);
process.exit(failures.length ? 1 : 0);
