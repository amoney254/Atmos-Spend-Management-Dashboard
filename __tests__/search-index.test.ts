import { describe, expect, it } from "vitest";
import { buildSearchIndex } from "@/lib/data/search-index";
import { BILLS, VENDORS } from "@/lib/seed/bills";
import { CARDS } from "@/lib/seed/card";
import { VIRTUAL_ACCOUNTS } from "@/lib/seed/banking";
import { loansFromBills } from "@/lib/data/flexpay";

const index = buildSearchIndex({ bills: BILLS, vendors: VENDORS, cards: CARDS, loans: loansFromBills(BILLS), accounts: VIRTUAL_ACCOUNTS });

describe("command palette index", () => {
  it("finds virtual accounts by property and purpose", () => {
    expect(index.find((r) => r.label === "NYC-MID Reserve")).toMatchObject({ group: "Virtual accounts", href: "/payments/bank-accounts?account=VA-RS-NYC-MID" });
  });

  it("finds virtual cards by merchant", () => {
    expect(index.filter((r) => r.group === "Virtual cards" && r.label.startsWith("Lighthouse"))).toHaveLength(1);
  });

  it("names FlexPay results by invoice, never 'loan'", () => {
    const fp = index.filter((r) => r.group === "FlexPay");
    expect(fp.length).toBeGreaterThan(0);
    for (const r of fp) {
      expect(r.label).toMatch(/^FlexPay · /);
      expect(`${r.label} ${r.sublabel} ${r.group}`).not.toMatch(/\bloan/i);
    }
  });

  it("lists every Settings tab", () => {
    expect(index.filter((r) => r.id.startsWith("settings-")).map((r) => r.href)).toEqual(["/settings?tab=company", "/settings?tab=members", "/settings?tab=properties", "/settings?tab=connections", "/settings?tab=notifications", "/settings?tab=security"]);
  });
});
