import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { BACKDROPS, PHOTOS } from "@/lib/photos";
import { WALLPAPERS } from "@/lib/appearance";

const ROOT = path.resolve(__dirname, "..");
const SOURCE_DIRS = ["app", "components", "lib", "hooks"];
const BACKDROP_IDS = ["reeds-amber", "dune-grass", "horizon", "ember"];
const SERVED = [...BACKDROP_IDS, "sunset-clouds", "reeds-dusk", "olive-light", "flare", "sorbet", "meadow"];

/** Every number-tile photo and the one page it belongs to (the last three wait for their files). */
const PLACEMENTS: Record<string, string> = {
  "sunset-clouds": "components/overview/overview-view.tsx",
  "reeds-dusk": "components/payments/upcoming-view.tsx",
  flare: "components/card/transactions-view.tsx",
  sorbet: "components/agents/agents-view.tsx",
  meadow: "components/card/rewards-view.tsx",
  "fur-umber": "components/expenses/expenses-view.tsx",
  "avocado-glow": "components/credit/credit-overview-view.tsx",
};

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|css)$/.test(name) ? [p] : [];
  });
}

describe("photos", () => {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, "design/photos.json"), "utf8")) as { photos: { id: string; job: string }[] };
  const all = SOURCE_DIRS.flatMap((d) => files(path.join(ROOT, d)));

  it("serves the 10 photos, each with one job", () => {
    expect(readdirSync(path.join(ROOT, "public/photos")).sort()).toEqual(SERVED.map((id) => `${id}.jpg`).sort());
    expect(Object.keys(PHOTOS).sort()).toEqual([...SERVED].sort());
    const jobs = manifest.photos.reduce<Record<string, number>>((acc, p) => ({ ...acc, [p.job]: (acc[p.job] ?? 0) + 1 }), {});
    expect(jobs).toEqual({ backdrop: 4, "number-tile": 5, atmosphere: 1 });
  });

  it("uses each number-tile photo at most once, on its own page", () => {
    const uses: Record<string, string[]> = {};
    for (const f of all) {
      const text = readFileSync(f, "utf8");
      for (const m of text.matchAll(/photo="([a-z-]+)"/g)) (uses[m[1]] ??= []).push(path.relative(ROOT, f));
    }
    for (const [id, where] of Object.entries(uses)) {
      expect(PLACEMENTS[id], `${id} is not a number-tile photo`).toBeDefined();
      expect(where, id).toEqual([PLACEMENTS[id]]);
    }
    expect(Object.keys(uses).sort()).toEqual(Object.keys(PLACEMENTS).sort());
  });

  it("backdrops are only wallpapers, and only backdrops are wallpapers", () => {
    for (const f of all.filter((x) => !x.endsWith("lib/photos.ts"))) {
      const text = readFileSync(f, "utf8");
      for (const id of BACKDROP_IDS) expect(text, f).not.toMatch(new RegExp(`photo="${id}"|PHOTOS\\["${id}"\\]`));
    }
    expect(Object.values(BACKDROPS).map((p) => p.id).sort()).toEqual([...BACKDROP_IDS].sort());
    expect(WALLPAPERS.filter((w) => w.kind === "photo").map((w) => BACKDROPS[w.id as keyof typeof BACKDROPS].id).sort()).toEqual([...BACKDROP_IDS].sort());
  });

  it("references only served photos by path", () => {
    for (const f of all) {
      const text = readFileSync(f, "utf8");
      expect(text, f).not.toMatch(/photos-held/);
      for (const m of text.matchAll(/\/photos\/([a-z-]+)\.(?:jpg|jpeg|png|webp)/g)) expect(SERVED).toContain(m[1]);
    }
  });

  it("never adds a CSS blur to a photo", () => {
    const css = readFileSync(path.join(ROOT, "app/globals.css"), "utf8");
    const rules = css.split("}").filter((r) => /photo-tile-img|backdrop-layer/.test(r));
    for (const r of rules) expect(r).not.toMatch(/(^|[^-])filter:\s*blur/);
  });
});
