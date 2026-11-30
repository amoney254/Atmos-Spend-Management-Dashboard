import { vi, beforeEach, expect, it } from "vitest";
import { withAction } from "@/lib/server/with-action";
import { BILLS } from "@/lib/seed/bills";
import { getRepositories } from "@/lib/server/repositories";
import type { Repositories } from "@/lib/repositories/types";

vi.mock("@/lib/server/repositories", () => ({ getRepositories: vi.fn() }));
const repos = { companyId: "signed-in-company" } as Repositories;
beforeEach(() => { vi.resetAllMocks(); vi.mocked(getRepositories).mockResolvedValue(repos); });

it.each(["unauthenticated", "missing membership", "missing MFA"])("preserves %s redirects before execution", async (reason) => {
  const redirect = new Error(`NEXT_REDIRECT: ${reason}`);
  vi.mocked(getRepositories).mockRejectedValue(redirect);
  const execute = vi.fn();
  await expect(withAction("test", execute)).rejects.toBe(redirect);
  expect(execute).not.toHaveBeenCalled();
});
it.each([
  { ok: false, code: "not_found", message: "invoice not found" },
  { ok: false, code: "forbidden", message: "your role cannot approve invoices" },
  { ok: false, code: "mfa_required", message: "mfa_required" },
] as const)("preserves wrong-company/role/MFA repository results: $code", async (result) => {
  expect(await withAction("test", async (context) => {
    expect(context.companyId).toBe("signed-in-company");
    return result;
  })).toBe(result);
});
it("maps thrown mutation errors and retains custom messages", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const execute = async () => { throw new Error("database unavailable"); };
  expect(await withAction("test", execute)).toEqual({ ok: false, code: "error", message: "Couldn't save. Try again." });
  expect(await withAction("test", execute, { errorMessage: "Couldn't save the decision. Try again." })).toEqual({ ok: false, code: "error", message: "Couldn't save the decision. Try again." });
  log.mockRestore();
});
it("preserves success values and the older invoice result shape", async () => {
  const result = { ok: true as const, value: { id: "card" } };
  expect(await withAction("test", async () => result)).toBe(result);
  const decision = { ok: true as const, bill: BILLS[0] };
  expect(await withAction("test", async () => decision)).toBe(decision);
});
