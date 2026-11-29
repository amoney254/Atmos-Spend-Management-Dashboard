// Every seeded card, charge, statement, expense, receipt and reimbursement
// batch survives the trip to database rows (cents) and back unchanged.

import { CARDS, CARD_STATEMENTS, CARD_TRANSACTIONS } from "@/lib/seed/card";
import { EXPENSES, EXPENSE_POLICIES, RECEIPTS, REIMBURSEMENT_BATCHES } from "@/lib/seed/expenses";
import { USERS } from "@/lib/seed/users";
import { TODAY } from "@/lib/seed/now";
import type { CardRow, CardTransactionRow, ExpenseRow, ReceiptMatchRow, ReceiptRow, ReimbursementRow, StatementRow } from "@/lib/db/types";
import { bpsToRate, cardFromRow, cardToRow, latestTransactions, rateToBps, statementFromRow, statementToRows, txnFromRow, txnToRow } from "@/lib/db/card-mappers";
import { batchesFromRows, batchesToRows, expenseFromRow, expenseToRow, latestMatches, policyFromRow, policyToRow, receiptFromRow, receiptToRow } from "@/lib/db/expense-mappers";
import { etParts, fromEtWallClock, toEtIso } from "@/lib/db/et-time";
import { cardId, cardTxnId, expenseId, memberId, ON_FILE_PEOPLE, propertyId, receiptId, statementId } from "@/lib/db/seed-sql";
import { SUPPLIES_FNB_CASH_BACK_RATE, BASE_CASH_BACK_RATE } from "@/lib/config/rewards";
import type { PropertyCode } from "@/lib/types";

const COMPANY = "00000000-0000-4000-8000-0000000000c1";
const people = [...USERS.map((u) => ({ id: u.id, name: u.name })), ...ON_FILE_PEOPLE];
const memberKey = new Map(people.map((p) => [memberId(p.id), p.id]));
const memberName = new Map(people.map((p) => [memberId(p.id), p.name]));
const codes = [...new Set(CARDS.map((c) => c.propertyCode).filter((c) => c !== "GROUP"))] as PropertyCode[];
const propertyCode = new Map(codes.map((c) => [propertyId(c), c]));
const txnKey = new Map(CARD_TRANSACTIONS.map((t) => [cardTxnId(t.id), t.id]));
const expenseKey = new Map(EXPENSES.map((e) => [expenseId(e.id), e.id]));
const byName = new Map(people.map((p) => [p.name, p.id]));

const ids = {
  member: (k: string) => (memberKey.has(memberId(k)) ? memberId(k) : null),
  property: (c: string) => propertyId(c),
  card: (k: string) => cardId(k),
  cardTransaction: (k: string) => cardTxnId(k),
  expense: (k: string) => expenseId(k),
  memberByName: (n: string) => (byName.has(n) ? memberId(byName.get(n)!) : null),
};
const ui = {
  member: (id: string) => memberKey.get(id) ?? id,
  memberName: (id: string) => memberName.get(id) ?? "",
  property: (id: string) => propertyCode.get(id),
  cardTransaction: (id: string) => txnKey.get(id) ?? id,
  expense: (id: string) => expenseKey.get(id) ?? id,
};
const stamp = { created_at: "2026-10-19T13:00:00Z", updated_at: "2026-10-19T13:00:00Z" };

describe("Eastern time helpers", () => {
  it("round-trips wall-clock times across DST", () => {
    expect(fromEtWallClock("2026-10-19", "21:55")).toBe("2026-10-19T21:55:00-04:00");
    expect(fromEtWallClock("2026-01-15", "08:05")).toBe("2026-01-15T08:05:00-05:00");
    expect(etParts("2026-10-20T01:55:00+00:00")).toMatchObject({ date: "2026-10-19", time: "21:55", offset: "-04:00" });
    expect(toEtIso("2026-10-20T01:19:00Z")).toBe("2026-10-19T21:19:00-04:00");
  });
});

describe("cash back rates", () => {
  it("are stored as basis points per transaction", () => {
    expect(rateToBps(SUPPLIES_FNB_CASH_BACK_RATE)).toBe(200);
    expect(rateToBps(BASE_CASH_BACK_RATE)).toBe(100);
    expect(rateToBps(0.022)).toBe(220); // AK's hotel operating rate, when the UI switches
    expect(bpsToRate(200)).toBe(0.02);
    expect(new Set(CARD_TRANSACTIONS.map((t) => rateToBps(t.cashBackRate)))).toEqual(new Set([200, 100, 0]));
  });
});

describe("card mappers", () => {
  it("round-trips every seed card", () => {
    for (const card of CARDS) {
      const row = { ...cardToRow(card, cardId(card.id), COMPANY, ids), ...stamp } as CardRow;
      expect(row.last4).toMatch(/^\d{4}$/);
      expect(cardFromRow(row, ui)).toEqual(card);
    }
  });

  it("round-trips every seed card transaction", () => {
    const cards = new Map(CARDS.map((c) => [c.id, c]));
    for (const t of CARD_TRANSACTIONS) {
      const row = { ...txnToRow(t, cardTxnId(t.id), COMPANY, ids), created_at: stamp.created_at } as CardTransactionRow;
      expect(Number.isInteger(row.amount_cents) && Number.isInteger(row.cashback_cents)).toBe(true);
      expect(txnFromRow(row, cards.get(t.cardId)!, ui)).toEqual(t);
    }
  });

  it("keeps only the latest row of a superseded chain", () => {
    const rows = [{ id: "a", supersedes_id: null }, { id: "b", supersedes_id: "a" }, { id: "c", supersedes_id: null }];
    expect(latestTransactions(rows).map((r) => r.id)).toEqual(["b", "c"]);
  });

  it("round-trips statements; paid status comes from a settled statement payment", () => {
    for (const s of CARD_STATEMENTS) {
      const r = statementToRows(s, statementId(s.id), "pay", COMPANY);
      expect(!!r.payment).toBe(s.status === "paid");
      const row = { ...r.statement, closed_at: stamp.created_at } as StatementRow;
      expect(statementFromRow(row, r.paymentEvent?.occurred_at ?? null, TODAY)).toEqual(s);
    }
    const open = statementToRows(CARD_STATEMENTS.at(-1)!, "s", "p", COMPANY).statement as StatementRow;
    expect(statementFromRow(open, null, "2026-12-01").status).toBe("overdue");
  });
});

describe("expense mappers", () => {
  it("round-trips policies", () => {
    for (const p of EXPENSE_POLICIES) expect(policyFromRow(policyToRow(p, COMPANY))).toEqual(p);
  });

  it("round-trips every expense and reimbursement batch", () => {
    const reimbursements = batchesToRows(REIMBURSEMENT_BATCHES, EXPENSES, COMPANY, ids).map((r, i) => ({ ...r, id: `r${i}`, created_at: stamp.created_at }) as ReimbursementRow);
    const byExpense = new Map(reimbursements.filter((r) => r.expense_id).map((r) => [r.expense_id!, r]));
    for (const e of EXPENSES) {
      const row = { ...expenseToRow(e, expenseId(e.id), COMPANY, ids), ...stamp } as ExpenseRow;
      expect(expenseFromRow(row, ui, { hasReceiptRow: false, reimbursement: byExpense.get(row.id), today: TODAY })).toEqual(e);
    }
    expect(batchesFromRows(reimbursements, ui, TODAY)).toEqual(REIMBURSEMENT_BATCHES);
  });

  it("an attached receipt row marks the expense attached", () => {
    const e = EXPENSES.find((x) => x.receipt === "missing")!;
    const row = { ...expenseToRow(e, expenseId(e.id), COMPANY, ids), ...stamp } as ExpenseRow;
    expect(expenseFromRow(row, ui, { hasReceiptRow: true, today: TODAY }).receipt).toBe("attached");
  });

  it("round-trips inbox receipts; the newest match wins", () => {
    for (const r of RECEIPTS) {
      const row = receiptToRow(r, receiptId(r.id), COMPANY, ids, null) as ReceiptRow;
      expect(receiptFromRow(row, undefined, ui)).toEqual(r);
    }
    const row = receiptToRow(RECEIPTS[0], receiptId(RECEIPTS[0].id), COMPANY, ids, null) as ReceiptRow;
    const m = (id: string, txn: string | null, at: string): ReceiptMatchRow => ({ id, company_id: COMPANY, receipt_id: row.id, card_transaction_id: txn, matched_by: null, at });
    const latest = latestMatches([m("1", cardTxnId(CARD_TRANSACTIONS[5].id), "2026-10-19T10:00:00Z"), m("2", null, "2026-10-19T11:00:00Z")]);
    expect(receiptFromRow(row, latest.get(row.id), ui).matchedTransactionId).toBeNull();
  });
});
