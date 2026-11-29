// @vitest-environment node
//
// Phase 2 database rules, against the real migrations + demo seed in PGlite:
// member admin (invite / access / deactivate) with audit entries, card
// actions (freeze, limits, requests) with card events, card and expense
// visibility by property, expense decisions, receipts, receipt matching and
// the receipts storage bucket policies.

import type { PGlite } from "@electric-sql/pglite";
import { CARDS, CARD_TRANSACTIONS } from "@/lib/seed/card";
import { EXPENSES } from "@/lib/seed/expenses";
import { asUser, authUserId, count, createTestDb } from "./db-helpers";
import { cardId, DEMO_COMPANY_ID, expenseId, memberId, receiptId, cardTxnId } from "@/lib/db/seed-sql";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
}, 120_000);

afterAll(async () => {
  await db?.close();
});

const amanda = { sub: authUserId("u-amanda"), email: "amanda.yeung@hotelify.com" };
const amanda2 = { ...amanda, aal: "aal2" as const };
const priya2 = { sub: authUserId("u-priya"), aal: "aal2" as const };
const dana = { sub: authUserId("u-dana"), email: "dana.whitfield@hotelify.com" };
const dana2 = { ...dana, aal: "aal2" as const };
const jordan = { sub: authUserId("u-jordan") };
const nina = { sub: authUserId("u-nina") };
const C = DEMO_COMPANY_ID;

const one = async <T>(claims: object | null, sql: string, params: unknown[] = []) => asUser(db, claims, async (tx) => (await tx.query<T>(sql, params)).rows[0]);
const lastAudit = async (action: string, entity: string) =>
  (await db.query<{ actor_member_id: string; detail: Record<string, unknown> }>("select actor_member_id, detail from spend.audit_log where action = $1 and entity_id = $2 order by id desc limit 1", [action, entity])).rows[0];

describe("member admin", () => {
  const invite = (claims: object, email: string, role = "ap_clerk", all = false, codes: string[] = ["NYC-MID"], limit: number | null = 0) =>
    one<{ id: string }>(claims, "select spend.invite_member($1, $2, 'New Person', $3::spend.member_role, 'Title', $4, $5::text[], $6) as id", [C, email, role, all, codes, limit]);

  it("an admin-level member invites: pending row, scope and a member.invited audit entry", async () => {
    const { id } = await invite(amanda2, "  New.Clerk2@Hotelify.com ", "ap_clerk", false, ["NYC-MID", "BOS-HBR"]);
    const row = (await db.query<{ email: string; status: string; user_id: string | null; app_access: boolean }>("select email, status, user_id, app_access from spend.members where id = $1", [id])).rows[0];
    expect(row).toEqual({ email: "new.clerk2@hotelify.com", status: "invited", user_id: null, app_access: true });
    const codes = (await db.query<{ code: string }>("select p.code from spend.member_properties mp join spend.properties p on p.id = mp.property_id where mp.member_id = $1 order by 1", [id])).rows.map((r) => r.code);
    expect(codes).toEqual(["BOS-HBR", "NYC-MID"]);
    const audit = await lastAudit("member.invited", id);
    expect(audit.actor_member_id).toBe(memberId("u-amanda"));
    expect(audit.detail).toMatchObject({ email: "new.clerk2@hotelify.com", role: "ap_clerk", property_codes: ["NYC-MID", "BOS-HBR"] });
  });

  it("refuses non-admins, admin grants by non-admins, duplicates, bad input and unknown properties", async () => {
    await expect(invite(dana, "x1@hotelify.com")).rejects.toThrow(/only admins/);
    await expect(invite(jordan, "x2@hotelify.com")).rejects.toThrow(/only admins/);
    await expect(invite(amanda2, "x3@hotelify.com", "admin", true, [])).rejects.toThrow(/only an admin/);
    await expect(invite(amanda2, "dana.whitfield@hotelify.com")).rejects.toThrow(/already a member/);
    await expect(invite(amanda2, "not-an-email")).rejects.toThrow(/valid email/);
    await expect(invite(amanda2, "x4@hotelify.com", "ap_clerk", false, [])).rejects.toThrow(/at least one property/);
    await expect(invite(amanda2, "x5@hotelify.com", "ap_clerk", false, ["XXX-YYY"])).rejects.toThrow(/unknown property/);
    await expect(invite({ sub: "00000000-0000-4000-8000-0000000000ff" }, "x6@hotelify.com")).rejects.toThrow(/not a member/);
  });

  it("members can't be written directly any more (only through the audited functions)", async () => {
    await expect(asUser(db, amanda, (tx) => tx.query(`insert into spend.members (company_id, name, email, role) values ('${C}', 'Sneaky', 'sneaky@hotelify.com', 'cfo')`))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, amanda, (tx) => tx.query("update spend.members set role = 'admin' where id = $1", [memberId("u-amanda")]))).rejects.toThrow(/permission denied/);
  });

  it("inviting an on-file cardholder turns their row into an invite", async () => {
    const holder = (await db.query<{ id: string; email: string }>("select id, email from spend.members where app_access = false order by email limit 1")).rows[0];
    const { id } = await invite(amanda2, holder.email, "department_head");
    expect(id).toBe(holder.id);
    expect((await db.query("select 1 from spend.members where id = $1 and status = 'invited' and app_access", [id])).rows).toHaveLength(1);
  });

  it("the invited person's first sign-in links them", async () => {
    await invite(amanda2, "first.signin@hotelify.com");
    const sub = "00000000-0000-4000-8000-0000000000f1";
    await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, 'first.signin@hotelify.com', now())", [sub]);
    expect((await one<{ n: number }>({ sub, email: "first.signin@hotelify.com" }, "select spend.claim_invites() as n")).n).toBe(1);
    const [m] = (await asUser(db, { sub }, (tx) => tx.query<{ role: string; property_codes: string[] }>("select role, property_codes from spend.my_memberships()"))).rows;
    expect(m).toMatchObject({ role: "ap_clerk", property_codes: ["NYC-MID"] });
  });

  it("access changes are audited; nobody changes their own; only admins touch admins", async () => {
    await one(amanda2, "select spend.update_member_access($1, 'ap_manager', 'AP Manager', true, '{}', 5000000)", [memberId("u-jordan")]);
    const audit = await lastAudit("member.access_changed", memberId("u-jordan"));
    expect(audit.detail).toMatchObject({ role: { from: "ap_clerk", to: "ap_manager" }, approval_limit_cents: { from: 0, to: 5000000 } });
    await expect(one(amanda2, "select spend.update_member_access($1, 'cfo', '', true, '{}', null)", [memberId("u-amanda")])).rejects.toThrow(/your own access/);
    await expect(one(amanda2, "select spend.update_member_access($1, 'admin', '', true, '{}', null)", [memberId("u-jordan")])).rejects.toThrow(/only an admin/);
    await expect(one(dana, "select spend.update_member_access($1, 'viewer', '', true, '{}', null)", [memberId("u-jordan")])).rejects.toThrow(/only admins/);
    await one(amanda2, "select spend.update_member_access($1, 'ap_clerk', 'AP Clerk', true, '{}', 0)", [memberId("u-jordan")]);
  });

  it("deactivation cuts access at once and is audited; reactivation restores it", async () => {
    await expect(one(amanda2, "select spend.set_member_status($1, 'deactivated')", [memberId("u-amanda")])).rejects.toThrow(/deactivate yourself/);
    expect((await one<{ s: string }>(amanda2, "select spend.set_member_status($1, 'deactivated') as s", [memberId("u-nina")])).s).toBe("deactivated");
    expect(await asUser(db, nina, (tx) => count(tx, "select * from spend.invoices"))).toBe(0);
    expect((await lastAudit("member.deactivated", memberId("u-nina"))).actor_member_id).toBe(memberId("u-amanda"));
    expect((await one<{ s: string }>(amanda2, "select spend.set_member_status($1, 'active') as s", [memberId("u-nina")])).s).toBe("active");
    expect(await asUser(db, nina, (tx) => count(tx, "select * from spend.invoices"))).toBeGreaterThan(0);
    expect(await lastAudit("member.reactivated", memberId("u-nina"))).toBeDefined();
  });
});

describe("card visibility", () => {
  it("an all-properties controller sees every card and charge", async () => {
    const n = await asUser(db, amanda, async (tx) => ({ cards: await count(tx, "select * from spend.cards"), txns: await count(tx, "select * from spend.card_transactions"), statements: await count(tx, "select * from spend.statements") }));
    expect(n).toEqual({ cards: CARDS.length, txns: CARD_TRANSACTIONS.length, statements: 6 });
  });

  it("the Midtown GM sees Midtown cards, shared portfolio cards and their charges, and no statements", async () => {
    const own = CARDS.filter((c) => c.propertyCode === "NYC-MID" || c.cardholderId === "u-dana" || (c.propertyCode === "GROUP" && c.allocation));
    const txns = CARD_TRANSACTIONS.filter((t) => t.propertyCode === "NYC-MID" || t.allocationSplits?.some((s) => s.propertyCode === "NYC-MID") || own.some((c) => c.id === t.cardId && c.cardholderId === "u-dana"));
    const n = await asUser(db, dana, async (tx) => ({
      cards: (await tx.query<{ seed_key: string }>("select seed_key from spend.cards order by seed_key")).rows.map((r) => r.seed_key),
      txns: await count(tx, "select * from spend.card_transactions"),
      statements: await count(tx, "select * from spend.statements"),
      cashback: await count(tx, "select * from spend.cashback"),
    }));
    expect(n.cards).toEqual(own.map((c) => c.id).sort());
    expect(n.txns).toBe(txns.length);
    expect(n.statements + n.cashback).toBe(0);
  });
});

describe("card actions", () => {
  const status = (claims: object, key: string, s: string) => one<{ s: string }>(claims, "select spend.set_card_status($1, $2::spend.card_status, 'test') as s", [cardId(key), s]);
  const danaCard = CARDS.find((c) => c.cardholderId === "u-dana" && c.type === "physical" && c.status === "active")!;
  const bostonCard = CARDS.find((c) => c.propertyCode === "BOS-HBR" && c.status === "active")!;

  it("a cardholder can freeze their own card without MFA but not unfreeze it", async () => {
    expect((await status(dana, danaCard.id, "frozen")).s).toBe("frozen");
    await expect(status(dana2, danaCard.id, "active")).rejects.toThrow(/can't change this card/);
    const ev = await db.query<{ kind: string; actor_member_id: string }>("select kind, actor_member_id from spend.card_events where card_id = $1", [cardId(danaCard.id)]);
    expect(ev.rows).toEqual([{ kind: "frozen", actor_member_id: memberId("u-dana") }]);
    expect((await lastAudit("card.frozen", cardId(danaCard.id))).actor_member_id).toBe(memberId("u-dana"));
  });

  it("unfreezing needs a card manager with MFA", async () => {
    await expect(status(amanda, danaCard.id, "active")).rejects.toThrow(/mfa_required/);
    expect((await status(amanda2, danaCard.id, "active")).s).toBe("active");
    expect((await db.query("select 1 from spend.card_events where card_id = $1 and kind = 'unfrozen'", [cardId(danaCard.id)])).rows).toHaveLength(1);
  });

  it("cards at other properties are hidden; closed cards don't change", async () => {
    await expect(status(dana2, bostonCard.id, "frozen")).rejects.toThrow(/not found/);
    const closed = CARDS.find((c) => c.status === "closed")!;
    await expect(status(amanda2, closed.id, "active")).rejects.toThrow(/can't change/);
  });

  it("limits: managers with MFA only, recorded as events", async () => {
    await expect(one(dana2, "select spend.set_card_limit($1, 100, null)", [cardId(danaCard.id)])).rejects.toThrow(/can't change card limits/);
    await expect(one(priya2, "select spend.set_card_limit($1, 0, null)", [cardId(danaCard.id)])).rejects.toThrow(/more than zero/);
    await one(priya2, "select spend.set_card_limit($1, 12345600, null)", [cardId(danaCard.id)]);
    expect(Number((await db.query<{ c: string }>("select monthly_limit_cents c from spend.cards where id = $1", [cardId(danaCard.id)])).rows[0].c)).toBe(12345600);
    const ev = (await db.query<{ detail: { monthly_limit_cents: { from: number; to: number } } }>("select detail from spend.card_events where card_id = $1 and kind = 'limit_changed'", [cardId(danaCard.id)])).rows[0];
    expect(ev.detail.monthly_limit_cents).toEqual({ from: danaCard.monthlyLimit * 100, to: 12345600 });
  });

  it("cards and card events can't be written directly; events are append-only", async () => {
    await expect(asUser(db, amanda2, (tx) => tx.query("update spend.cards set status = 'active' where id = $1", [cardId(danaCard.id)]))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, amanda2, (tx) => tx.query(`insert into spend.card_events (company_id, card_id, kind) values ('${C}', $1, 'frozen')`, [cardId(danaCard.id)]))).rejects.toThrow(/permission denied/);
    await expect(db.query("update spend.card_events set kind = 'closed'")).rejects.toThrow(/append-only/);
    await expect(db.query("truncate spend.card_events")).rejects.toThrow(/append-only/);
  });

  it("card requests: anyone for themselves at their property, managers for others; audited", async () => {
    const req = (claims: object, holder: string, code: string | null) =>
      one<{ id: string }>(claims, "select spend.request_card($1, $2, 'physical', $3, 'nick', 500000, null, '{Office supplies}', null, null, '{}') as id", [C, memberId(holder), code]);
    const { id } = await req(dana, "u-dana", "NYC-MID");
    expect((await lastAudit("card.requested", id)).actor_member_id).toBe(memberId("u-dana"));
    await expect(req(dana, "u-ortiz", "NYC-MID")).rejects.toThrow(/only request a card for yourself/);
    await expect(req(dana, "u-dana", "BOS-HBR")).rejects.toThrow(/for that property/);
    await expect(req(dana, "u-dana", null)).rejects.toThrow(/for that property/);
    await req(priya2, "u-ortiz", "NYC-MID");
    expect(await asUser(db, dana, (tx) => count(tx, "select * from spend.card_requests"))).toBe(2);
    expect((await db.query("select status, card_id from spend.card_requests where id = $1", [id])).rows[0]).toEqual({ status: "requested", card_id: null });
  });
});

describe("expenses and receipts", () => {
  const decide = (claims: object, key: string, d: string) => one<{ r: string }>(claims, "select spend.decide_expense($1, $2) as r", [expenseId(key), d]);
  const submittedAt = (code: string) => EXPENSES.find((e) => e.approvalStatus === "submitted" && e.propertyCode === code && e.employeeId !== "u-dana" && e.employeeId !== "u-amanda")!;

  it("the Midtown GM sees Midtown expenses only", async () => {
    const n = await asUser(db, dana, (tx) => count(tx, "select * from spend.expenses"));
    expect(n).toBe(EXPENSES.filter((e) => e.propertyCode === "NYC-MID" || e.employeeId === "u-dana").length);
  });

  it("approvers decide submitted expenses in their scope, with MFA; never their own", async () => {
    const mid = submittedAt("NYC-MID");
    const bos = submittedAt("BOS-HBR");
    await expect(decide(dana2, bos.id, "approved")).rejects.toThrow(/not found/);
    await expect(decide(dana, mid.id, "approved")).rejects.toThrow(/mfa_required/);
    await expect(decide({ ...jordan, aal: "aal2" }, mid.id, "approved")).rejects.toThrow(/cannot approve/);
    expect((await decide(dana2, mid.id, "approved")).r).toBe("approved");
    await expect(decide(amanda2, mid.id, "rejected")).rejects.toThrow(/already approved/);
    expect((await lastAudit("expense.approved", expenseId(mid.id))).actor_member_id).toBe(memberId("u-dana"));
    // Own expense: a member's expense row, decided by themselves.
    await db.query(`insert into spend.expenses (company_id, member_id, property_id, merchant, amount_cents, expense_date, category, source) select '${C}', $1, p.id, 'Self', 100, '2026-10-01', 'Meals', 'out-of-pocket' from spend.properties p where p.code = 'NYC-MID' returning id`, [memberId("u-dana")]);
    const own = (await db.query<{ id: string }>("select id from spend.expenses where merchant = 'Self'")).rows[0].id;
    await expect(one(dana2, "select spend.decide_expense($1, 'approved')", [own])).rejects.toThrow(/your own expense/);
  });

  it("expense amounts stay frozen", async () => {
    await expect(db.query("update spend.expenses set amount_cents = 1 where id = $1", [expenseId(EXPENSES[0].id)])).rejects.toThrow(/immutable/);
  });

  it("attaching a receipt records the storage key under the user's folder and clears missing-receipt", async () => {
    const e = EXPENSES.find((x) => x.policyStatus === "missing-receipt" && x.propertyCode === "NYC-MID")!;
    const bad = `${C}/${authUserId("u-amanda")}/x.jpg`;
    await expect(one(dana, "select spend.attach_expense_receipt($1, $2, 'r.jpg', 'image/jpeg')", [expenseId(e.id), bad])).rejects.toThrow(/storage key/);
    const key = `${C}/${dana.sub}/abc-r.jpg`;
    const { id } = await one<{ id: string }>(dana, "select spend.attach_expense_receipt($1, $2, 'r.jpg', 'image/jpeg') as id", [expenseId(e.id), key]);
    const r = (await db.query<{ uploaded_by: string; expense_id: string }>("select uploaded_by, expense_id from spend.receipts where id = $1", [id])).rows[0];
    expect(r).toEqual({ uploaded_by: memberId("u-dana"), expense_id: expenseId(e.id) });
    expect((await db.query<{ policy_status: string }>("select policy_status from spend.expenses where id = $1", [expenseId(e.id)])).rows[0].policy_status).toBe("within-policy");
    await expect(asUser(db, dana, (tx) => tx.query(`insert into spend.receipts (company_id, storage_key, file_name, uploaded_by) values ('${C}', 'k', 'f', $1)`, [memberId("u-dana")]))).rejects.toThrow(/permission denied/);
  });

  it("re-matching a receipt appends a match row; the newest wins", async () => {
    const r = (await db.query<{ id: string; seed_key: string }>("select id, seed_key from spend.receipts where seed_key is not null order by seed_key limit 1")).rows[0];
    expect(r.id).toBe(receiptId(r.seed_key));
    const txn = CARD_TRANSACTIONS.find((t) => t.status === "cleared")!;
    await one(amanda, "select spend.match_receipt($1, $2)", [r.id, cardTxnId(txn.id)]);
    await one(amanda, "select spend.match_receipt($1, null)", [r.id]);
    const rows = (await db.query<{ card_transaction_id: string | null }>("select card_transaction_id from spend.receipt_matches where receipt_id = $1 order by at, id", [r.id])).rows;
    expect(rows.map((x) => x.card_transaction_id)).toEqual([cardTxnId(txn.id), null]);
    await expect(db.query("delete from spend.receipt_matches")).rejects.toThrow(/append-only/);
  });
});

describe("receipts storage bucket", () => {
  const put = (claims: object, name: string) => asUser(db, claims, (tx) => tx.query("insert into storage.objects (bucket_id, name) values ('receipts', $1)", [name]));
  const visible = (claims: object, name: string) => asUser(db, claims, (tx) => count(tx, "select * from storage.objects where bucket_id = 'receipts' and name = $1", [name]));
  const remove = (claims: object, name: string) => asUser(db, claims, async (tx) => (await tx.query("delete from storage.objects where bucket_id = 'receipts' and name = $1", [name])).affectedRows ?? 0);

  it("the bucket exists and is private", async () => {
    expect((await db.query<{ public: boolean }>("select public from storage.buckets where id = 'receipts'")).rows).toEqual([{ public: false }]);
  });

  it("uploads only into your own folder of your own company", async () => {
    await put(dana, `${C}/${dana.sub}/one.jpg`);
    await expect(put(dana, `${C}/${amanda.sub}/two.jpg`)).rejects.toThrow(/row-level security/);
    await expect(put(dana, `00000000-0000-4000-8000-0000000000c2/${dana.sub}/three.jpg`)).rejects.toThrow(/row-level security/);
  });

  it("files are readable by the uploader, and by others once attached to a receipt they can see", async () => {
    const name = `${C}/${dana.sub}/one.jpg`;
    expect(await visible(dana, name)).toBe(1);
    expect(await visible(amanda, name)).toBe(0); // not attached yet
    const attached = `${C}/${dana.sub}/abc-r.jpg`; // attached in the expenses test above
    await db.query("insert into storage.objects (bucket_id, name) values ('receipts', $1)", [attached]);
    expect(await visible(amanda, attached)).toBe(1);
    expect(await visible({ sub: authUserId("u-theo") }, attached)).toBe(0); // Boston GM
  });

  it("only unattached uploads can be deleted, by their uploader", async () => {
    expect(await remove(amanda, `${C}/${dana.sub}/one.jpg`)).toBe(0);
    expect(await remove(dana, `${C}/${dana.sub}/abc-r.jpg`)).toBe(0);
    expect(await remove(dana, `${C}/${dana.sub}/one.jpg`)).toBe(1);
  });
});
