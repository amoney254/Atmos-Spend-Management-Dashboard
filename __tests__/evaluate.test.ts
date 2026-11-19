import { describe, expect, it } from "vitest";
import { evaluate } from "@/lib/policy/evaluate";
import { buildPolicyContext, expenseItem, txnItem } from "@/lib/policy/context";
import { LocalPolicyInterpreter } from "@/lib/policy/interpreter";
import { CARD_POLICY_TEXT, EXPENSE_POLICY_TEXT } from "@/lib/seed/policies";
import { CARD_TRANSACTIONS } from "@/lib/seed/card";
import { EXPENSES } from "@/lib/seed/expenses";
import { ITEM_DETAILS } from "@/lib/seed/policy-context";

const interp = new LocalPolicyInterpreter();
const card = interp.interpret(CARD_POLICY_TEXT);
const expense = interp.interpret(EXPENSE_POLICY_TEXT);
const cardCtx = buildPolicyContext("card");
const expCtx = buildPolicyContext("expense");

const t = (id: string) => evaluate(txnItem(CARD_TRANSACTIONS.find((x) => x.id === id)!, ITEM_DETAILS[id]), card, cardCtx);
const e = (id: string) => evaluate(expenseItem(EXPENSES.find((x) => x.id === id)!), expense, expCtx);
const labels = (r: ReturnType<typeof t>) => r.evidence.map((x) => `${x.label} · ${x.source}`);

describe("evaluate: card policy", () => {
  it("T-5001 grocery before a group is within (clause 2)", () => {
    const r = t("T-5001");
    expect(r.status).toBe("within");
    expect(r.clauseIds[0]).toBe("s2");
    expect(labels(r)).toEqual(expect.arrayContaining(["Grocery store · MCC 5411 · Card network", "Meridian Pharma group, Oct 22–25 (6 days later) · Opera Cloud", "$412.18 is under the $500 limit · Atmos"]));
  });

  it("T-5002 alcohol without a bar package is outside (clause 3)", () => {
    const r = t("T-5002");
    expect(r).toMatchObject({ status: "outside", clauseIds: ["s3"] });
    expect(labels(r)).toEqual(["Liquor store · MCC 5921 · Card network", "No BEO with a bar package Oct 7–21 · Opera Cloud"]);
  });

  it("T-5003 airport ride with no calendar trip needs information (clause 4)", () => {
    const r = t("T-5003");
    expect(r).toMatchObject({ status: "needs-info", clauseIds: ["s4"], missing: ["A business trip on Dana Whitfield's calendar for Oct 13"] });
    expect(labels(r)).toEqual(expect.arrayContaining(["Drop-off at JFK Airport · Receipt", "No trip on Microsoft 365 calendar Oct 12–14 · Microsoft 365 calendar"]));
  });

  it("T-5004 meal over $75 per person is outside (clause 5)", () => {
    const r = t("T-5004");
    expect(r).toMatchObject({ status: "outside", clauseIds: ["s5"] });
    expect(labels(r)).toEqual(expect.arrayContaining(["$103.00 per person including tip · Receipt", "4 attendees listed · Receipt", "Limit $75 per person · Card policy"]));
  });

  it("T-5005 Sysco for a Culinary cardholder is within (clause 1)", () => {
    const r = t("T-5005");
    expect(r.status).toBe("within");
    expect(r.clauseIds[0]).toBe("s1");
    expect(labels(r)).toEqual(expect.arrayContaining(["Sysco is an approved distributor · Card policy", "Cardholder department: Culinary · ADP"]));
  });

  it("T-5006 gift card is outside (clause 7)", () => {
    expect(t("T-5006")).toMatchObject({ status: "outside", clauseIds: ["s7"] });
  });
});

describe("evaluate: expense policy", () => {
  it("E-7001 meal in New York is $7.00 over the $85 daily limit (clause 1)", () => {
    const r = e("E-7001");
    expect(r).toMatchObject({ status: "outside", clauseIds: ["s1"] });
    expect(labels(r)).toEqual(expect.arrayContaining(["Destination New York · daily limit $85 · Expense policy", "Trip BOS-HBR → NYC-MID Oct 6 · Microsoft 365 calendar", "$92.00 is $7.00 over the daily limit · Atmos"]));
  });

  it("E-7002 Houston hotel is $39.00 a night over the $250 limit (clause 2)", () => {
    const r = e("E-7002");
    expect(r).toMatchObject({ status: "outside", clauseIds: ["s2"] });
    expect(labels(r)).toEqual(expect.arrayContaining(["No Hotelify property within 25 miles of Houston · Atmos", "$289.00 a night is $39.00 over the $250 limit · Atmos"]));
  });

  it("E-7003 training with GM approval before purchase is within (clause 4)", () => {
    const r = e("E-7003");
    expect(r.status).toBe("within");
    expect(r.clauseIds[0]).toBe("s4");
    expect(labels(r)).toContain("Approved by GM Sam Patel on Sep 28 · Atmos");
  });

  it("mileage needs information until the rate is set", () => {
    const m = EXPENSES.find((x) => x.category === "Mileage")!;
    const r = evaluate(expenseItem(m), expense, expCtx);
    expect(r.status).toBe("needs-info");
    expect(r.missing).toContain("Mileage rate not set in policy settings");
  });
});
