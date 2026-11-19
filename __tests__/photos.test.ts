import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { PHOTOS } from "@/lib/photos";

const ROOT = path.resolve(__dirname, "..");
const SOURCE_DIRS = ["app", "components", "lib", "hooks"];
const USED = ["reeds-amber", "dune-grass", "horizon", "ember", "sunset-clouds", "reeds-dusk", "olive-light"];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|css)$/.test(name) ? [p] : [];
  });
}

describe("photos", () => {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, "design/photos.json"), "utf8")) as { photos: { id: string; src: string; job: string }[] };

  it("serves exactly the 7 used photos, each with one job", () => {
    expect(readdirSync(path.join(ROOT, "public/photos")).sort()).toEqual(USED.map((id) => `${id}.jpg`).sort());
    expect(Object.keys(PHOTOS).sort()).toEqual([...USED].sort());
    expect(manifest.photos.map((p) => p.id).sort()).toEqual([...USED].sort());
    const jobs = manifest.photos.reduce<Record<string, number>>((acc, p) => ({ ...acc, [p.job]: (acc[p.job] ?? 0) + 1 }), {});
    expect(jobs).toEqual({ backdrop: 4, "number-tile": 2, atmosphere: 1 });
  });

  it("references only those photos from the app, and never design/photos-held", () => {
    const all = SOURCE_DIRS.flatMap((d) => files(path.join(ROOT, d)));
    const refs = new Set<string>();
    for (const f of all) {
      const text = readFileSync(f, "utf8");
      expect(text, f).not.toMatch(/photos-held/);
      expect(text, f).not.toMatch(/\bflare\b/);
      for (const m of text.matchAll(/\/photos\/([a-z-]+)\.(?:jpg|jpeg|png|webp)/g)) refs.add(m[1]);
    }
    for (const id of refs) expect(USED).toContain(id);
  });

  it("never adds a CSS blur to a photo", () => {
    const css = readFileSync(path.join(ROOT, "app/globals.css"), "utf8");
    const rules = css.split("}").filter((r) => /photo-tile-img|backdrop-layer/.test(r));
    for (const r of rules) expect(r).not.toMatch(/(^|[^-])filter:\s*blur/);
  });
});
