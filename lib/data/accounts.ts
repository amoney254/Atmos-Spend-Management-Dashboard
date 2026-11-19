import { CHART_OF_ACCOUNTS } from "@/lib/seed/chart-of-accounts";
import { departmentOfGl } from "@/lib/seed/bills";
import { firstOpenPeriod, postingPeriodFor } from "@/lib/seed/sage";

export { CHART_OF_ACCOUNTS, departmentOfGl, firstOpenPeriod, postingPeriodFor };

export function accountName(code: string): string {
  return CHART_OF_ACCOUNTS.find((a) => a.code === code)?.name ?? code;
}
