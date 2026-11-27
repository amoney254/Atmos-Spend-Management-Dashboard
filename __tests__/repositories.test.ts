import { parseAuthRequired, parseDataSource } from "@/lib/env";
import { createRepositories } from "@/lib/repositories";
import { createSeedRepositories } from "@/lib/repositories/seed";
import { decisionErrorCode, fetchAll } from "@/lib/repositories/supabase";
import { BILLS } from "@/lib/seed/bills";

describe("data source selection", () => {
  it("defaults to seed unless supabase is asked for", () => {
    expect(parseDataSource(undefined)).toBe("seed");
    expect(parseDataSource("")).toBe("seed");
    expect(parseDataSource("postgres")).toBe("seed");
    expect(parseDataSource("supabase")).toBe("supabase");
    expect(parseDataSource(" Supabase ")).toBe("supabase");
  });

  it("turns auth on with supabase, or when forced", () => {
    expect(parseAuthRequired("seed", undefined)).toBe(false);
    expect(parseAuthRequired("seed", "true")).toBe(true);
    expect(parseAuthRequired("supabase", undefined)).toBe(true);
    expect(parseAuthRequired("supabase", "false")).toBe(true);
  });

  it("creates the seed implementation by default", async () => {
    const repos = createRepositories("seed");
    expect(repos.source).toBe("seed");
    expect((await repos.org.listProperties()).length).toBe(12);
    expect((await repos.invoices.list()).length).toBe(BILLS.length);
  });

  it("refuses supabase without a client", () => {
    expect(() => createRepositories("supabase")).toThrow(/needs a client/);
  });

  it("creates the supabase implementation with a client", () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const repos = createRepositories("supabase", { supabase: { client: {} as any, companyId: "c1" } });
    expect(repos.source).toBe("supabase");
  });
});

describe("seed repositories", () => {
  it("approves the actor's pending step and schedules on the last step", async () => {
    const repos = createSeedRepositories({ actorId: "u-amanda" });
    const res = await repos.approvals.decide({ invoiceId: "B-1001", decision: "approved" });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.bill.status).toBe("scheduled");
      expect(res.bill.approvals.every((s) => s.status === "approved")).toBe(true);
    }
    expect((await repos.invoices.get("B-1001"))?.status).toBe("scheduled");
    // The module-level seed is untouched.
    expect(BILLS.find((b) => b.id === "B-1001")?.status).toBe("needs-approval");
  });

  it("enforces turn, role, MFA and notes like the database does", async () => {
    expect(await createSeedRepositories({ actorId: "u-dana" }).approvals.decide({ invoiceId: "B-1001", decision: "approved" })).toMatchObject({ ok: false, code: "forbidden" });
    expect(await createSeedRepositories({ actorId: "u-nina" }).approvals.decide({ invoiceId: "B-1001", decision: "approved" })).toMatchObject({ ok: false, code: "forbidden" });
    expect(await createSeedRepositories({ actorId: "u-amanda", mfaVerified: false }).approvals.decide({ invoiceId: "B-1001", decision: "approved" })).toMatchObject({ ok: false, code: "mfa_required" });
    expect(await createSeedRepositories({ actorId: "u-amanda" }).approvals.decide({ invoiceId: "B-1001", decision: "sent_back", note: " " })).toMatchObject({ ok: false, code: "invalid" });
    expect(await createSeedRepositories({ actorId: "u-amanda" }).approvals.decide({ invoiceId: "nope", decision: "approved" })).toMatchObject({ ok: false, code: "not_found" });
  });

  it("sends back with a note", async () => {
    const res = await createSeedRepositories({ actorId: "u-amanda" }).approvals.decide({ invoiceId: "B-1001", decision: "sent_back", note: "Wrong outlet" });
    expect(res).toMatchObject({ ok: true, bill: { status: "sent-back", notes: expect.arrayContaining(["Wrong outlet"]) } });
  });
});

describe("supabase repository helpers", () => {
  it("maps database errors to decision codes", () => {
    expect(decisionErrorCode({ code: "42501", message: "mfa_required" })).toBe("mfa_required");
    expect(decisionErrorCode({ code: "42501", message: "this invoice is not waiting on you" })).toBe("forbidden");
    expect(decisionErrorCode({ code: "P0002", message: "invoice not found" })).toBe("not_found");
    expect(decisionErrorCode({ code: "55000", message: "status" })).toBe("invalid");
    expect(decisionErrorCode({ code: "XX000", message: "boom" })).toBe("error");
  });

  it("pages through PostgREST's row cap", async () => {
    const rows = Array.from({ length: 2345 }, (_, i) => i);
    const ranges: [number, number][] = [];
    const out = await fetchAll<number>(async (from, to) => {
      ranges.push([from, to]);
      return { data: rows.slice(from, to + 1), error: null };
    });
    expect(out).toEqual(rows);
    expect(ranges).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
    await expect(fetchAll(async () => ({ data: null, error: { message: "denied" } }))).rejects.toThrow("denied");
  });
});
