import { describe, expect, it } from "vitest";
import { validateBillForPosting } from "@/lib/logic/accounting-validation";
import { SAGE } from "@/lib/seed/sage";
import { BILLS } from "@/lib/seed/bills";
import type { Bill, SageData } from "@/lib/types";

const b1001 = BILLS.find((b) => b.id === "B-1001")!;
const codes = (bill: Partial<Bill>, sage: SageData = SAGE) => validateBillForPosting({ ...b1001, ...bill }, sage).map((p) => p.code);

describe("validateBillForPosting", () => {
  it("passes a correctly coded invoice", () => {
    expect(validateBillForPosting(b1001, SAGE)).toEqual([]);
  });

  it("fails a GL account that doesn't exist", () => {
    expect(codes({ glAccount: "9999" })).toEqual(["gl-missing"]);
  });

  it("fails a GL account that is inactive in Sage", () => {
    const problems = validateBillForPosting({ ...b1001, glAccount: "6150" }, SAGE);
    expect(problems.map((p) => p.code)).toEqual(["gl-inactive"]);
    expect(problems[0].message).toBe("GL 6150 Postage and delivery is inactive in Sage Intacct.");
  });

  it("fails an inactive location, including inside an allocation", () => {
    const sage = { ...SAGE, locations: SAGE.locations.map((l) => (l.id === "DEN-LDO" ? { ...l, active: false } : l)) };
    expect(codes({ propertyCode: "DEN-LDO" }, sage)).toEqual(["location-inactive"]);
    const ecolab = BILLS.find((b) => b.id === "B-1003")!;
    expect(validateBillForPosting(ecolab, SAGE)).toEqual([]);
    expect(validateBillForPosting(ecolab, sage).map((p) => p.code)).toEqual(["location-inactive"]);
  });

  it("fails a missing required dimension", () => {
    expect(codes({ propertyCode: undefined, allocation: undefined })).toEqual(["dimension-missing"]);
    expect(codes({ department: "" as Bill["department"] })).toEqual(["dimension-missing"]);
  });

  it("fails a closed period", () => {
    const problems = validateBillForPosting({ ...b1001, period: "2026-09" }, SAGE);
    expect(problems.map((p) => p.message)).toEqual(["Period Sep 2026 is closed in Sage Intacct."]);
  });

  it("fails a vendor that is missing or inactive in Sage", () => {
    expect(codes({ vendorId: "V-999" })).toEqual(["vendor-missing"]);
    const sage = { ...SAGE, vendors: SAGE.vendors.map((v) => (v.id === b1001.vendorId ? { ...v, active: false } : v)) };
    expect(codes({}, sage)).toEqual(["vendor-inactive"]);
  });
});
