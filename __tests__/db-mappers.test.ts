import { isDeepStrictEqual } from "node:util";
import { BILLS } from "@/lib/seed/bills";
import { USERS } from "@/lib/seed/users";
import { PROPERTIES } from "@/lib/seed/properties";
import { billToRows, memberToUser, paymentMethodFromDb, paymentToDb, propertyDetailsToDb, propertyFromDb, ROLE_FROM_DB, ROLE_TO_DB, rowsToBill, statusFromDb, statusToDb } from "@/lib/db/mappers";
import type { ApprovalRow, InvoiceLineItemRow, InvoiceRow, MemberRow, PropertyRow } from "@/lib/db/types";

const ids = { member: (k: string) => (k === "system" ? null : `m:${k}`), vendor: (k: string) => `v:${k}`, property: (c: string) => `p:${c}` };
const ui = {
  member: (id: string) => id.slice(2),
  vendor: (id: string) => id.slice(2),
  property: (id: string) => id.slice(2) as never,
  memberRole: (id: string) => USERS.find((u) => u.id === id.slice(2))?.role,
};
const json = (x: unknown) => JSON.parse(JSON.stringify(x));

describe("invoice mapping", () => {
  it("round-trips every seed invoice through rows unchanged", () => {
    const bad: string[] = [];
    for (const b of BILLS) {
      const r = billToRows(b, `i:${b.id}`, "c", ids);
      const back = rowsToBill(
        { ...r.invoice, created_at: "", updated_at: "" } as InvoiceRow,
        r.lineItems.map((l, i) => ({ ...l, id: String(i), created_at: "" })) as InvoiceLineItemRow[],
        r.approvals.map((a, i) => ({ ...a, id: String(i) })) as ApprovalRow[],
        ui
      );
      if (!isDeepStrictEqual(json(back), json(b))) bad.push(b.id);
    }
    expect(bad).toEqual([]);
  });

  it("stores money as integer cents", () => {
    const b = BILLS.find((x) => x.id === "B-1001")!;
    const { invoice, lineItems } = billToRows(b, "i", "c", ids);
    expect(invoice.total_cents).toBe(1_678_040);
    expect(invoice.subtotal_cents + invoice.tax_cents).toBe(invoice.total_cents);
    for (const li of lineItems) expect(Number.isInteger(li.amount_cents) && Number.isInteger(li.unit_price_cents)).toBe(true);
    expect(JSON.stringify(invoice.details)).not.toMatch(/"amount":\d/);
  });

  it("writes one approval row per approved step, in chain order", () => {
    const b = BILLS.find((x) => x.id === "B-1001")!;
    const { invoice, approvals } = billToRows(b, "i", "c", ids);
    expect(invoice.approval_chain).toEqual(["m:u-dana", "m:u-amanda"]);
    expect(approvals).toEqual([expect.objectContaining({ step_index: 0, approver_member_id: "m:u-dana", approver_role: "general_manager", decision: "approved" })]);
  });

  it("shows decisions made after loading as the newest history entries", () => {
    const b = BILLS.find((x) => x.id === "B-1001")!;
    const r = billToRows(b, "i", "c", ids);
    const live: ApprovalRow = { id: "x", company_id: "c", invoice_id: "i", round: 1, step_index: 1, approver_member_id: "m:u-amanda", approver_role: "regional_controller", decision: "approved", note: null, via: null, decided_at: "2026-11-27T15:00:00Z" };
    const back = rowsToBill({ ...r.invoice, status: "scheduled", created_at: "", updated_at: "" } as InvoiceRow, [], [...(r.approvals as ApprovalRow[]), live], ui);
    expect(back.approvals.map((s) => s.status)).toEqual(["approved", "approved"]);
    expect(back.history[0]).toEqual({ actor: "u-amanda", action: "Approved", timestamp: "2026-11-27T15:00:00Z" });
  });

  it("maps statuses and payment methods both ways", () => {
    expect(statusToDb("needs-approval")).toBe("needs_approval");
    expect(statusFromDb("sent_back")).toBe("sent-back");
    expect(paymentToDb({ method: "ach", rail: "wire-domestic", payDate: "2026-10-26" })).toMatchObject({ payment_method: "wire", payment_rail: "wire-domestic" });
    expect(paymentToDb({ method: "ach", rail: "paper-check", payDate: "2026-10-26" })).toMatchObject({ payment_method: "check" });
    expect(paymentToDb({ method: "flexpay60", payDate: "2026-10-26" })).toMatchObject({ payment_method: "flexpay", flexpay_term_days: 60 });
    expect(paymentMethodFromDb({ payment_method: "flexpay", flexpay_term_days: 30 })).toBe("flexpay30");
    expect(paymentMethodFromDb({ payment_method: "wire", flexpay_term_days: null })).toBe("ach");
  });
});

describe("org mapping", () => {
  it("maps every UI role to a DB role and back", () => {
    for (const [uiRole, db] of Object.entries(ROLE_TO_DB)) expect(ROLE_FROM_DB[db]).toBe(uiRole);
  });

  it("maps members, keeping seed ids and cents limits", () => {
    const row: MemberRow = { id: "m1", company_id: "c", user_id: null, seed_key: "u-dana", name: "Dana Whitfield", email: "dana.whitfield@hotelify.com", role: "general_manager", title: "General Manager", all_properties: false, approval_limit_cents: 2_500_000, status: "active", last_active_at: "2026-10-19T09:12:00-04:00", created_at: "", updated_at: "" };
    expect(memberToUser(row, ["NYC-MID"])).toEqual(USERS.find((u) => u.id === "u-dana"));
  });

  it("round-trips properties", () => {
    for (const p of PROPERTIES) {
      const row = { id: "p", company_id: "c", code: p.code, name: p.name, short_name: p.shortName, city: p.city, state: p.state, region: p.region, brand: p.brand, rooms: p.rooms, gm_member_id: "m", outlets: p.outlets, details: json(propertyDetailsToDb(p)), created_at: "", updated_at: "" } as PropertyRow;
      expect(json(propertyFromDb(row, p.gmUserId))).toEqual(json(p));
    }
  });
});
