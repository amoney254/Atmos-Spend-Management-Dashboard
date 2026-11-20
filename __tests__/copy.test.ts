import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOTS = ["app", "components", "lib", "hooks"];
const BANNED = [/not mapped/i, /\bsuggest(ed)?\b/i, /\brecommend(ed)?\b/i, /you should/i, /\bchargebacks?\b/i, /\bdisputes?\b/i, /\bparity\b/i, /credit memo/i];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) return name === "__tests__" ? [] : files(p);
    return /\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

describe("copy rules", () => {
  const all = ROOTS.flatMap((r) => files(path.resolve(__dirname, "..", r)));

  it("scans the app source", () => {
    expect(all.length).toBeGreaterThan(50);
  });

  it("makes no suggestions and has no receivables features", () => {
    const hits: string[] = [];
    for (const f of all) {
      const lines = readFileSync(f, "utf8").split("\n");
      lines.forEach((line, i) => {
        for (const re of BANNED) if (re.test(line)) hits.push(`${path.relative(path.resolve(__dirname, ".."), f)}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(hits).toEqual([]);
  });

  it("never says \"loan\" in rendered strings", () => {
    const ui = all.filter((f) => /[\\/](app|components)[\\/]/.test(f));
    const hits: string[] = [];
    for (const f of ui) {
      readFileSync(f, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/^\s*import\b/.test(line)) return;
          for (const text of renderedStrings(line)) if (/\bloans?\b/i.test(text)) hits.push(`${path.relative(path.resolve(__dirname, ".."), f)}:${i + 1}: ${text}`);
        });
    }
    expect(hits).toEqual([]);
  });
});

describe("cash back copy", () => {
  const ui = ROOTS.filter((r) => r === "app" || r === "components").flatMap((r) => files(path.resolve(__dirname, "..", r)));
  const RATE = [/\d+(\.\d+)?%\s*(cash\s*back)/i, /cash\s*back[^.]{0,20}\d+(\.\d+)?%/i];

  it("never shows a cash back rate", () => {
    const hits: string[] = [];
    for (const f of ui) {
      readFileSync(f, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/^\s*import\b/.test(line)) return;
          const strings = renderedStrings(line);
          for (const text of [...strings, strings.join(" ")]) if (RATE.some((re) => re.test(text))) hits.push(`${path.relative(path.resolve(__dirname, ".."), f)}:${i + 1}: ${text}`);
        });
    }
    expect(hits).toEqual([]);
  });
});

/** String literals (with template expressions removed) and JSX text on a line. */
function renderedStrings(line: string): string[] {
  const out: string[] = [];
  const code = line.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, (m) => {
    out.push(m.slice(1, -1).replace(/\$\{[^}]*\}/g, " "));
    return '""';
  });
  for (const m of code.matchAll(/>([^<>{}]+)</g)) out.push(m[1]);
  const lead = code.match(/^\s*([A-Za-z][^<>{}=;()]*[a-z][^<>{}=;()]*)$/);
  if (lead && !/^\s*(const|let|return|export|function|if|else|for|type|case|default|import|\/\/|\*|\/\*)\b/.test(code)) out.push(lead[1]);
  return out;
}

describe("ΛTMOS is connected to Sage Intacct, banks and messaging only", () => {
  const ROOT = path.resolve(__dirname, "..");
  const SCOPE = [...["app", "components"].flatMap((r) => files(path.join(ROOT, r))), ...["lib/seed/connections.ts", "lib/seed/notifications.ts", "lib/seed/policies.ts", "lib/config/notification-events.ts", "lib/data/search-index.ts"].map((f) => path.join(ROOT, f)).filter((f) => { try { return statSync(f).isFile(); } catch { return false; } })];
  const SOURCES = [/\bPMS\b/, /Opera Cloud/, /\bMicros\b/, /\bADP\b/, /Microsoft 365 calendar/i, /on the books/i, /\bBEOs?\b/, /costed against/i, /\bpayroll provider\b/i, /\bPOS\b/];

  it("never names a PMS, POS, payroll provider or calendar as a data source", () => {
    const hits: string[] = [];
    for (const f of SCOPE) {
      readFileSync(f, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/^\s*(\/\/|\*|\/\*)/.test(line)) return; // comments aren't UI copy
          for (const re of SOURCES) if (re.test(line)) hits.push(`${path.relative(ROOT, f)}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(hits).toEqual([]);
  });
});
