// Update 5 §3: USALI coding and invoice capture follow fixed, predetermined
// rules; they are not agents. Nothing in the app calls them agents any more.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import path from "node:path";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
}

describe("receipt follow-ups are the only agent", () => {
  const src = ["app", "components", "lib", "hooks"].filter((d) => existsSync(d)).flatMap(files);

  it("has no coding or capture agent code, settings, metrics or copy", () => {
    const banned = /USALI coding|Invoice capture|invoice capture agent|coding agent|capture agent|codingDecisions|captureDecisions|other-agents|modes\.coding|modes\.capture/i;
    const hits = src.filter((f) => banned.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
    expect(existsSync("lib/logic/other-agents.ts")).toBe(false);
  });

  it("the agent store knows only the receipt agent", async () => {
    const { agentsStore } = await import("@/lib/stores/agents-store");
    expect(Object.keys(agentsStore.getState().enabled)).toEqual(["receipts"]);
  });
});
