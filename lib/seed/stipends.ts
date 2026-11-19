import type { PropertyCode } from "@/lib/types";
import { addDays, type ISODate } from "@/lib/dates";
import { PROPERTIES } from "./properties";
import { USERS } from "./users";
import { TODAY } from "./now";

// Recurring employee stipends, paid by ACH in the first reimbursement batch
// of each month (reimbursement batches go out every Friday).

export type StipendSeed = { id: string; name: string; perPerson: number; glAccount: string; recipients: { employeeId: string; employeeName: string; propertyCode: PropertyCode }[]; startedOn: ISODate; setUpBy: string };

const recipient = (id: string, propertyCode: PropertyCode) => ({ employeeId: id, employeeName: USERS.find((u) => u.id === id)?.name ?? id, propertyCode });

export const PHONE_STIPEND: StipendSeed = {
  id: "RI-STIPEND-PHONE",
  name: "Phone stipend",
  perPerson: 75,
  glAccount: "6430",
  recipients: [...PROPERTIES.map((p) => recipient(p.gmUserId, p.code)), recipient("u-ortiz", "NYC-MID")],
  startedOn: "2025-11-06",
  setUpBy: "Amanda Yeung",
};

export const STIPENDS: StipendSeed[] = [PHONE_STIPEND];

/** First Friday of the month `iso` falls in. */
export function firstFriday(iso: ISODate): ISODate {
  let d = `${iso.slice(0, 7)}-01`;
  while (new Date(`${d}T00:00:00Z`).getUTCDay() !== 5) d = addDays(d, 1);
  return d;
}

/** Monthly stipend pay dates from the stipend's start through today. */
export function stipendPayDates(s: Pick<StipendSeed, "startedOn">, through: ISODate = TODAY): ISODate[] {
  const out: ISODate[] = [];
  for (let m = s.startedOn.slice(0, 7); ; ) {
    const d = firstFriday(`${m}-01`);
    if (d > through) break;
    if (d >= s.startedOn) out.push(d);
    const [y, mo] = m.split("-").map(Number);
    m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
  }
  return out;
}

export const batchIdFor = (achDate: ISODate) => `RB-${achDate.replaceAll("-", "").slice(2)}`;
