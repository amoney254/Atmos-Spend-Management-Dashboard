import type { Bill, SageData } from "@/lib/types";

export type PostingProblemCode = "gl-missing" | "gl-inactive" | "location-missing" | "location-inactive" | "dimension-missing" | "period-closed" | "period-missing" | "vendor-missing" | "vendor-inactive";

/** The bill field a problem refers to, so the Coding card can outline it. */
export type PostingField = "glAccount" | "property" | "period" | "vendor" | "department";

export type PostingProblem = { code: PostingProblemCode; field: PostingField; message: string };

function periodName(id: string): string {
  const [y, m] = id.split("-").map(Number);
  return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${y}`;
}

type BillForPosting = Pick<Bill, "glAccount" | "propertyCode" | "allocation" | "department" | "period" | "vendorId">;

/**
 * Checks a bill against Sage Intacct before it can be approved: the GL
 * account exists and is active, every location is active, every dimension
 * the GL requires is on the bill, the period is open, and the vendor exists
 * and is active. Returns one problem per failed check; empty means it posts.
 */
export function validateBillForPosting(bill: BillForPosting, sage: SageData): PostingProblem[] {
  const problems: PostingProblem[] = [];
  const account = sage.accounts.find((a) => a.code === bill.glAccount);
  if (!bill.glAccount || !account) problems.push({ code: "gl-missing", field: "glAccount", message: bill.glAccount ? `GL ${bill.glAccount} doesn't exist in Sage Intacct.` : "No GL account is coded." });
  else if (!account.active) problems.push({ code: "gl-inactive", field: "glAccount", message: `GL ${account.code} ${account.name} is inactive in Sage Intacct.` });

  const codes = bill.propertyCode ? [bill.propertyCode] : (bill.allocation?.splits ?? []).map((s) => s.propertyCode);
  for (const code of codes) {
    const loc = sage.locations.find((l) => l.id === code);
    if (!loc) problems.push({ code: "location-missing", field: "property", message: `Location ${code} doesn't exist in Sage Intacct.` });
    else if (!loc.active) problems.push({ code: "location-inactive", field: "property", message: `Location ${code} is inactive in Sage Intacct.` });
  }

  if (account) {
    if (account.requiredDimensions.includes("location") && codes.length === 0) problems.push({ code: "dimension-missing", field: "property", message: `GL ${account.code} requires a location dimension.` });
    if (account.requiredDimensions.includes("department") && !bill.department) problems.push({ code: "dimension-missing", field: "department", message: `GL ${account.code} requires a department dimension.` });
  }

  const period = sage.periods.find((p) => p.id === bill.period);
  if (!period) problems.push({ code: "period-missing", field: "period", message: `Period ${bill.period} doesn't exist in Sage Intacct.` });
  else if (period.status === "closed") problems.push({ code: "period-closed", field: "period", message: `Period ${periodName(period.id)} is closed in Sage Intacct.` });

  const vendor = bill.vendorId ? sage.vendors.find((v) => v.id === bill.vendorId) : undefined;
  if (!bill.vendorId || !vendor) problems.push({ code: "vendor-missing", field: "vendor", message: "The vendor doesn't exist in Sage Intacct." });
  else if (!vendor.active) problems.push({ code: "vendor-inactive", field: "vendor", message: `Vendor ${vendor.name} is inactive in Sage Intacct.` });

  return problems;
}
