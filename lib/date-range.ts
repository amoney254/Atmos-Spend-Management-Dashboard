import { addDays, startOfMonth, endOfMonth, addMonths, type ISODate } from "./dates";
import { formatDate } from "./format";

export type DateRangeKey = "mtd" | "last-month" | "90d" | "qtd" | "ytd";

export const DATE_RANGE_KEYS: DateRangeKey[] = ["mtd", "last-month", "90d", "qtd", "ytd"];

export type DateRange = { key: DateRangeKey; label: string; start: ISODate; end: ISODate };

const LABELS: Record<DateRangeKey, string> = {
  mtd: "Month to date",
  "last-month": "Last month",
  "90d": "Last 90 days",
  qtd: "Quarter to date",
  ytd: "Year to date",
};

export function dateRangeFor(key: DateRangeKey, today: ISODate): DateRange {
  switch (key) {
    case "mtd":
      return { key, label: LABELS[key], start: startOfMonth(today), end: today };
    case "last-month": {
      const start = addMonths(startOfMonth(today), -1);
      return { key, label: LABELS[key], start, end: endOfMonth(start) };
    }
    case "90d":
      return { key, label: LABELS[key], start: addDays(today, -89), end: today };
    case "qtd": {
      const month = Number(today.slice(5, 7));
      const qStartMonth = Math.floor((month - 1) / 3) * 3 + 1;
      return { key, label: LABELS[key], start: `${today.slice(0, 4)}-${String(qStartMonth).padStart(2, "0")}-01`, end: today };
    }
    case "ytd":
      return { key, label: LABELS[key], start: `${today.slice(0, 4)}-01-01`, end: today };
  }
}

export function dateRangeOptionLabel(range: DateRange): string {
  return `${range.label} · ${formatDate(range.start)} – ${formatDate(range.end)}`;
}

export function isDateRangeKey(v: string | null | undefined): v is DateRangeKey {
  return !!v && (DATE_RANGE_KEYS as string[]).includes(v);
}
