// Card, expense and member-admin repositories: the in-memory (seed)
// implementation's rules, and the Supabase implementation's calls (row
// mapping, RPC arguments, error codes) against a small fake client.

import { createRepositories } from "@/lib/repositories";
import { createSeedRepositories } from "@/lib/repositories/seed";
import { actionErrorCode } from "@/lib/repositories/supabase/shared";
import type { SpendSupabaseClient } from "@/lib/repositories/supabase";
import { CARDS, CARD_STATEMENTS, CARD_TRANSACTIONS } from "@/lib/seed/card";
import { EXPENSES, EXPENSE_POLICIES, RECEIPTS } from "@/lib/seed/expenses";
import { cardToRow, txnToRow } from "@/lib/db/card-mappers";
import { expenseToRow } from "@/lib/db/expense-mappers";
import { cardId, cardTxnId, expenseId, memberId, propertyId } from "@/lib/db/seed-sql";

describe("seed card repository", () => {
  const danaCard = CARDS.find((c) => c.cardholderId === "u-dana" && c.type === "physical")!;

  it("lists what the viewer may see", async () => {
    const amanda = createSeedRepositories();
    expect((await amanda.cards.listCards()).length).toBe(CARDS.length);
    expect((await amanda.cards.listTransactions()).length).toBe(CARD_TRANSACTIONS.length);
    expect(await amanda.cards.listStatements()).toEqual(CARD_STATEMENTS);
    expect((await amanda.cards.listCashback()).reduce((s, c) => s + c.amount, 0)).toBeCloseTo(CARD_STATEMENTS.reduce((s, c) => s + c.cashBack, 0), 2);
    const dana = createSeedRepositories({ actorId: "u-dana" });
    const cards = await dana.cards.listCards();
    expect(cards.every((c) => c.propertyCode === "NYC-MID" || c.cardholderId === "u-dana" || (c.propertyCode === "GROUP" && !!c.allocation))).toBe(true);
    expect(await dana.cards.listStatements()).toEqual([]);
  });

  it("freeze / unfreeze / close follow the database's rules", async () => {
    const dana = createSeedRepositories({ actorId: "u-dana", mfaVerified: true });
    expect(await dana.cards.setStatus(danaCard.id, "frozen")).toMatchObject({ ok: true, value: { status: "frozen" } });
    expect(await dana.cards.setStatus(danaCard.id, "active")).toMatchObject({ ok: false, code: "forbidden" });
    const amandaNoMfa = createSeedRepositories({ mfaVerified: false });
    expect(await amandaNoMfa.cards.setStatus(danaCard.id, "frozen")).toMatchObject({ ok: true });
    expect(await amandaNoMfa.cards.setStatus(danaCard.id, "active")).toMatchObject({ ok: false, code: "mfa_required" });
    const amanda = createSeedRepositories();
    expect(await amanda.cards.setStatus(danaCard.id, "closed")).toMatchObject({ ok: true, value: { status: "closed" } });
    expect(await amanda.cards.setStatus(danaCard.id, "active")).toMatchObject({ ok: false, code: "invalid" });
    expect(await amanda.cards.setStatus("nope", "frozen")).toMatchObject({ ok: false, code: "not_found" });
    // The shared seed is untouched.
    expect(CARDS.find((c) => c.id === danaCard.id)?.status).toBe(danaCard.status);
  });

  it("limits and requests", async () => {
    const amanda = createSeedRepositories();
    expect(await amanda.cards.setLimits(danaCard.id, { monthlyLimit: 1234 })).toMatchObject({ ok: true, value: { monthlyLimit: 1234 } });
    expect(await amanda.cards.setLimits(danaCard.id, { monthlyLimit: 0 })).toMatchObject({ ok: false, code: "invalid" });
    expect(await createSeedRepositories({ actorId: "u-dana" }).cards.setLimits(danaCard.id, { monthlyLimit: 5 })).toMatchObject({ ok: false, code: "forbidden" });
    const dana = createSeedRepositories({ actorId: "u-dana" });
    const base = { type: "physical" as const, monthlyLimit: 500, allowedCategories: ["Office supplies"], nickname: "n" };
    expect(await dana.cards.requestCard({ ...base, cardholderId: "u-dana", propertyCode: "NYC-MID" })).toMatchObject({ ok: true });
    expect(await dana.cards.requestCard({ ...base, cardholderId: "u-ortiz", propertyCode: "NYC-MID" })).toMatchObject({ ok: false, code: "forbidden" });
    expect(await dana.cards.requestCard({ ...base, cardholderId: "u-dana", propertyCode: "BOS-HBR" })).toMatchObject({ ok: false, code: "forbidden" });
  });
});

describe("seed expense repository", () => {
  const mid = EXPENSES.find((e) => e.approvalStatus === "submitted" && e.propertyCode === "NYC-MID")!;
  const bos = EXPENSES.find((e) => e.approvalStatus === "submitted" && e.propertyCode === "BOS-HBR")!;

  it("lists by scope", async () => {
    expect((await createSeedRepositories().expenses.listExpenses()).length).toBe(EXPENSES.length);
    expect((await createSeedRepositories({ actorId: "u-dana" }).expenses.listExpenses()).every((e) => e.propertyCode === "NYC-MID" || e.employeeId === "u-dana")).toBe(true);
    expect((await createSeedRepositories().expenses.listReceipts()).length).toBe(RECEIPTS.length);
    expect(await createSeedRepositories().expenses.listPolicies()).toEqual(EXPENSE_POLICIES);
  });

  it("decides within scope, once, with MFA", async () => {
    const dana = createSeedRepositories({ actorId: "u-dana" });
    expect(await dana.expenses.decide(bos.id, "approved")).toMatchObject({ ok: false, code: "not_found" });
    expect(await createSeedRepositories({ actorId: "u-dana", mfaVerified: false }).expenses.decide(mid.id, "approved")).toMatchObject({ ok: false, code: "mfa_required" });
    expect(await createSeedRepositories({ actorId: "u-jordan" }).expenses.decide(mid.id, "approved")).toMatchObject({ ok: false, code: "forbidden" });
    expect(await dana.expenses.decide(mid.id, "approved")).toMatchObject({ ok: true, value: { approvalStatus: "approved" } });
    expect(await dana.expenses.decide(mid.id, "rejected")).toMatchObject({ ok: false, code: "invalid" });
  });

  it("attaches receipts and matches inbox receipts", async () => {
    const repos = createSeedRepositories();
    const missing = EXPENSES.find((e) => e.policyStatus === "missing-receipt")!;
    expect(await repos.expenses.attachReceipt(missing.id, { storageKey: "k", fileName: "r.jpg", contentType: "image/jpeg" })).toMatchObject({ ok: true });
    expect((await repos.expenses.listExpenses()).find((e) => e.id === missing.id)).toMatchObject({ receipt: "attached", policyStatus: "within-policy" });
    expect(await repos.expenses.matchReceipt(RECEIPTS[0].id, null)).toMatchObject({ ok: true });
    expect((await repos.expenses.listReceipts())[0].matchedTransactionId).toBeNull();
    expect(await createSeedRepositories({ actorId: "u-dana" }).expenses.savePolicy(EXPENSE_POLICIES[0])).toMatchObject({ ok: false, code: "forbidden" });
  });
});

describe("seed member admin (invite flow)", () => {
  it("admins invite a pending member; their scope and limit are kept", async () => {
    const repos = createSeedRepositories();
    const res = await repos.members.invite({ email: " New.GM@Hotelify.com ", name: "New GM", role: "General Manager", title: "", scope: ["NYC-MID", "BOS-HBR"], approvalLimit: 25_000 });
    expect(res).toMatchObject({ ok: true, value: { user: { email: "new.gm@hotelify.com", status: "invited", scope: ["NYC-MID", "BOS-HBR"], approvalLimit: 25_000 } } });
    expect((await repos.org.listMembers()).some((u) => u.email === "new.gm@hotelify.com")).toBe(true);
    expect(await repos.members.invite({ email: "new.gm@hotelify.com", name: "x", role: "Viewer", title: "", scope: "all", approvalLimit: 0 })).toMatchObject({ ok: false, code: "conflict" });
  });

  it("refuses non-admins, admin grants by non-admins and empty scopes", async () => {
    expect(await createSeedRepositories({ actorId: "u-dana" }).members.invite({ email: "a@b.co", name: "A", role: "Viewer", title: "", scope: "all", approvalLimit: 0 })).toMatchObject({ ok: false, code: "forbidden" });
    expect(await createSeedRepositories().members.invite({ email: "a@b.co", name: "A", role: "Admin", title: "", scope: "all", approvalLimit: null })).toMatchObject({ ok: false, code: "forbidden" });
    expect(await createSeedRepositories().members.invite({ email: "a@b.co", name: "A", role: "Viewer", title: "", scope: [], approvalLimit: 0 })).toMatchObject({ ok: false, code: "invalid" });
  });

  it("access changes and deactivation: never yourself", async () => {
    const repos = createSeedRepositories();
    expect(await repos.members.updateAccess("u-amanda", { role: "CFO", title: "", scope: "all", approvalLimit: null })).toMatchObject({ ok: false, code: "forbidden" });
    expect(await repos.members.updateAccess("u-jordan", { role: "AP Manager", title: "AP Manager", scope: "all", approvalLimit: 50_000 })).toMatchObject({ ok: true });
    expect(await repos.members.setStatus("u-amanda", "deactivated")).toMatchObject({ ok: false, code: "forbidden" });
    expect(await repos.members.setStatus("u-nina", "deactivated")).toMatchObject({ ok: true, value: { status: "deactivated" } });
  });
});

// --- Supabase implementation against a fake PostgREST client ----------------------

type Row = Record<string, unknown>;

function fakeClient(tables: Record<string, Row[]>, rpc: (fn: string, args: Row) => { data?: unknown; error?: { code: string; message: string } | null }) {
  const calls: { fn: string; args: Row }[] = [];
  function builder(table: string) {
    let rows = [...(tables[table] ?? [])];
    let single: "one" | "maybe" | null = null;
    const b = {
      select: () => b,
      eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), b),
      in: (c: string, vs: unknown[]) => ((rows = rows.filter((r) => vs.includes(r[c]))), b),
      is: (c: string, v: unknown) => ((rows = rows.filter((r) => (r[c] ?? null) === v)), b),
      order: () => b,
      range: (f: number, t: number) => ((rows = rows.slice(f, t + 1)), b),
      single: () => ((single = "one"), b),
      maybeSingle: () => ((single = "maybe"), b),
      then: (resolve: (v: unknown) => void) => resolve(single ? { data: rows[0] ?? null, error: single === "one" && !rows[0] ? { code: "PGRST116", message: "no rows" } : null } : { data: rows, error: null }),
    };
    return b;
  }
  const client = {
    from: builder,
    rpc: async (fn: string, args: Row) => {
      calls.push({ fn, args });
      const r = rpc(fn, args);
      return { data: r.data ?? null, error: r.error ?? null };
    },
  } as unknown as SpendSupabaseClient;
  return { client, calls };
}

const COMPANY = "00000000-0000-4000-8000-0000000000c1";
const members = [
  { id: memberId("u-dana"), seed_key: "u-dana", role: "general_manager", name: "Dana Whitfield", company_id: COMPANY },
  { id: memberId("u-amanda"), seed_key: "u-amanda", role: "regional_controller", name: "Amanda Yeung", company_id: COMPANY },
];
const properties = [{ id: propertyId("NYC-MID"), code: "NYC-MID", company_id: COMPANY }];
const ids = { member: (k: string) => memberId(k), property: (c: string) => propertyId(c), card: (k: string) => cardId(k), cardTransaction: (k: string) => cardTxnId(k) };

describe("supabase card repository", () => {
  const card = CARDS.find((c) => c.cardholderId === "u-dana" && c.propertyCode === "NYC-MID")!;
  const txn = CARD_TRANSACTIONS.find((t) => t.cardId === card.id)!;
  const cardRow = { ...cardToRow(card, cardId(card.id), COMPANY, ids), created_at: "", updated_at: "" };
  const txnRow = { ...txnToRow(txn, cardTxnId(txn.id), COMPANY, ids), created_at: "" };

  it("maps rows to the UI's cards and charges", async () => {
    const { client } = fakeClient({ cards: [cardRow], card_transactions: [txnRow], members, properties, vendors: [] }, () => ({}));
    const repos = createRepositories("supabase", { supabase: { client, companyId: COMPANY } });
    expect(await repos.cards.listCards()).toEqual([card]);
    expect(await repos.cards.listTransactions()).toEqual([txn]);
  });

  it("freezes through spend.set_card_status and maps refusals", async () => {
    let refuse = false;
    const { client, calls } = fakeClient({ cards: [cardRow], members, properties, vendors: [] }, () => (refuse ? { error: { code: "42501", message: "mfa_required" } } : { data: "frozen" }));
    const repos = createRepositories("supabase", { supabase: { client, companyId: COMPANY } });
    expect(await repos.cards.setStatus(card.id, "frozen")).toMatchObject({ ok: true, value: { id: card.id } });
    expect(calls.at(-1)).toEqual({ fn: "set_card_status", args: { p_card: cardId(card.id), p_status: "frozen", p_reason: null } });
    refuse = true;
    expect(await repos.cards.setStatus(card.id, "active")).toMatchObject({ ok: false, code: "mfa_required" });
    expect(await repos.cards.setStatus("C-404", "frozen")).toMatchObject({ ok: false, code: "not_found" });
  });

  it("sends limits and requests in cents with row ids", async () => {
    const { client, calls } = fakeClient({ cards: [cardRow], members, properties, vendors: [] }, (fn) => ({ data: fn === "request_card" ? "req-1" : null }));
    const repos = createRepositories("supabase", { supabase: { client, companyId: COMPANY } });
    await repos.cards.setLimits(card.id, { monthlyLimit: 1234.56 });
    expect(calls.at(-1)).toEqual({ fn: "set_card_limit", args: { p_card: cardId(card.id), p_monthly_limit_cents: 123456, p_per_charge_cap_cents: null } });
    expect(await repos.cards.requestCard({ cardholderId: "u-dana", type: "virtual-recurring", monthlyLimit: 99.99, allowedCategories: ["Software"], propertyCode: "NYC-MID", nickname: "x", merchantLock: { merchantName: "Oracle", mcc: "5734" } })).toEqual({ ok: true, value: { requestId: "req-1" } });
    expect(calls.at(-1)?.args).toMatchObject({ p_company: COMPANY, p_cardholder: memberId("u-dana"), p_type: "virtual_recurring", p_property_code: "NYC-MID", p_monthly_limit_cents: 9999, p_details: { merchantLock: { merchantName: "Oracle", mcc: "5734" } } });
  });
});

describe("supabase expense and member repositories", () => {
  it("maps expenses and decides through spend.decide_expense", async () => {
    const e = EXPENSES.find((x) => x.employeeId === "u-dana" && x.source === "card") ?? EXPENSES.find((x) => x.source === "card" && members.some((m) => m.seed_key === x.employeeId));
    const exp = e ?? { ...EXPENSES.find((x) => x.source === "card")!, employeeId: "u-dana", employeeName: "Dana Whitfield", propertyCode: "NYC-MID" as const };
    const row = { ...expenseToRow(exp, expenseId(exp.id), COMPANY, { ...ids, property: (c: string) => (c === "NYC-MID" ? propertyId(c) : propertyId(c)) }), created_at: "", updated_at: "" };
    const { client, calls } = fakeClient(
      { expenses: [row], members, properties: [...properties, { id: propertyId(exp.propertyCode), code: exp.propertyCode, company_id: COMPANY }], vendors: [], card_transactions: [{ id: cardTxnId(exp.cardTransactionId!), seed_key: exp.cardTransactionId }], receipts: [], reimbursements: [] },
      () => ({ data: "approved" })
    );
    const repos = createRepositories("supabase", { supabase: { client, companyId: COMPANY } });
    expect(await repos.expenses.listExpenses()).toEqual([exp]);
    await repos.expenses.decide(exp.id, "approved");
    expect(calls.at(-1)).toEqual({ fn: "decide_expense", args: { p_expense: expenseId(exp.id), p_decision: "approved" } });
  });

  it("invites through spend.invite_member with db role, codes and cents; duplicates are conflicts", async () => {
    let dup = false;
    const { client, calls } = fakeClient({ members, properties, vendors: [] }, () => (dup ? { error: { code: "23505", message: "x@y.co is already a member" } } : { data: "new-member-id" }));
    const repos = createRepositories("supabase", { supabase: { client, companyId: COMPANY } });
    const res = await repos.members.invite({ email: "X@Y.co", name: " X ", role: "General Manager", title: "GM", scope: ["NYC-MID"], approvalLimit: 25_000 });
    expect(res).toMatchObject({ ok: true, value: { memberId: "new-member-id", user: { email: "x@y.co", status: "invited" } } });
    expect(calls.at(-1)).toEqual({ fn: "invite_member", args: { p_company: COMPANY, p_email: "x@y.co", p_name: "X", p_role: "general_manager", p_title: "GM", p_all_properties: false, p_property_codes: ["NYC-MID"], p_approval_limit_cents: 2_500_000 } });
    dup = true;
    expect(await repos.members.invite({ email: "x@y.co", name: "X", role: "Viewer", title: "", scope: "all", approvalLimit: 0 })).toMatchObject({ ok: false, code: "conflict" });
    dup = false;
    await repos.members.setStatus("u-dana", "deactivated");
    expect(calls.at(-1)).toEqual({ fn: "set_member_status", args: { p_member: memberId("u-dana"), p_status: "deactivated" } });
  });

  it("maps database errors to action codes", () => {
    expect(actionErrorCode({ code: "23505", message: "dup" })).toBe("conflict");
    expect(actionErrorCode({ code: "42501", message: "mfa_required" })).toBe("mfa_required");
    expect(actionErrorCode({ code: "P0002", message: "x" })).toBe("not_found");
  });
});
