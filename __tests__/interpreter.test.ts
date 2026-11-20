import { describe, expect, it } from "vitest";
import { LocalPolicyInterpreter, parseSentence, splitSentences } from "@/lib/policy/interpreter";
import { CARD_POLICY_TEXT, EXPENSE_POLICY_TEXT } from "@/lib/seed/policies";

const interp = new LocalPolicyInterpreter({ merchants: ["Sysco", "US Foods", "Restaurant Depot"], categories: ["Training", "Meals"] });

describe("LocalPolicyInterpreter", () => {
  it("maps every seeded sentence", () => {
    const card = interp.interpret(CARD_POLICY_TEXT);
    const expense = interp.interpret(EXPENSE_POLICY_TEXT);
    expect(card).toHaveLength(7);
    expect(expense).toHaveLength(6);
    for (const c of [...card, ...expense]) expect(c.mappingStatus).toBe("mapped");
    expect(card[4].check?.limits.perPerson).toBe(75);
    expect(card[0].check?.summary).toBe("Kitchen and F&B staff · approved distributors · no per-purchase limit");
  });

  it("numbered lines count as one sentence each, with ranges into the text", () => {
    const spans = splitSentences(CARD_POLICY_TEXT);
    expect(spans).toHaveLength(7);
    expect(CARD_POLICY_TEXT.slice(spans[3].start, spans[3].end)).toMatch(/^General managers can use rideshare.*same city\.$/);
  });

  it("returns not-mapped for a sentence it can't read, and never guesses", () => {
    const [c] = interp.interpret("Employees are encouraged to be thoughtful.");
    expect(c.mappingStatus).toBe("not-mapped");
    expect(c.check).toBeNull();
  });

  it("keeps a seeded structure when only the numbers change", () => {
    const [c] = interp.interpret("Meals with vendors or guests need the names of everyone attending and must stay under $110 per person, including tip.");
    expect(c.check?.limits.perPerson).toBe(110);
    expect(c.check?.requirements.attendeeNames).toBe(true);
    expect(c.check?.summary).toContain("$110 per person");
  });

  it("parses amounts, per-person and within-N-days from new sentences", () => {
    const k = { merchants: [], categories: [] };
    expect(parseSentence("Team dinners must stay under $60 per person.", k)?.limits.perPerson).toBe(60);
    expect(parseSentence("Office supply orders are allowed up to $300 each.", k)?.limits.perPurchase).toBe(300);
    expect(parseSentence("Every purchase over $40 needs a receipt within 14 days.", k)?.requirements).toEqual({ receiptAbove: 40, receiptWithinDays: 14 });
    expect(parseSentence("Expense reports must be submitted within 10 days.", k)?.requirements.submitWithinDays).toBe(10);
    expect(parseSentence("No gift cards.", k)?.effect).toBe("block");
  });
});
