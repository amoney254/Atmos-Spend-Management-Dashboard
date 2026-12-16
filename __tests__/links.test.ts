import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(name) ? [p] : [];
  });
}

/** Does /a/b/c resolve to app/a/b/c/page.tsx, allowing [param] folders? */
function routeExists(url: string): boolean {
  const parts = url.split(/[?#]/)[0].split("/").filter(Boolean);
  let dirs = [path.join(ROOT, "app")];
  for (const part of parts) {
    dirs = dirs.flatMap((d) => {
      if (!existsSync(d)) return [];
      const exact = path.join(d, part);
      const dynamic = readdirSync(d).filter((n) => /^\[.+\]$/.test(n)).map((n) => path.join(d, n));
      return [...(existsSync(exact) ? [exact] : []), ...dynamic];
    });
  }
  return dirs.some((d) => existsSync(path.join(d, "page.tsx")));
}

describe("in-app links", () => {
  it("every literal link in the app points at a real route", () => {
    const bad: string[] = [];
    for (const f of ["app", "components", "lib"].flatMap((d) => files(path.join(ROOT, d)))) {
      const text = readFileSync(f, "utf8");
      for (const m of text.matchAll(/(?:href=|push\(|href:\s*)[`"](\/[a-z][a-z0-9/_.-]*)/g)) {
        const url = m[1].replace(/\/$/, "");
        if (existsSync(path.join(ROOT, "public", url.slice(1))) && statSync(path.join(ROOT, "public", url.slice(1))).isFile()) continue;
        if (url.startsWith("/photos") || url.startsWith("/_next")) continue;
        if (!routeExists(url.endsWith("/") ? url.slice(0, -1) : url) && !routeExists(`${url}/x`)) bad.push(`${path.relative(ROOT, f)}: ${url}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
