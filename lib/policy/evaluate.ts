import type { PolicyAppliesTo, PolicyClause, PolicyEvidence, PolicyItem, PolicyResult, PolicyStatus, PolicySubject } from "./types";
import { addDays, diffDays, type ISODate } from "@/lib/dates";
import type { AdpEmployee, CalendarTrip, GroupEvent, ItemDetails, PlaceLocation, PriorApproval } from "@/lib/seed/policy-context";

export type PolicyContext = {
  today: ISODate;
  scopeLabel: "Card policy" | "Expense policy";
  employees: Record<string, AdpEmployee>;
  groups: GroupEvent[];
  propertyLocations: Record<string, PlaceLocation>;
  otherCities: Record<string, PlaceLocation>;
  propertyNames: Record<string, string>;
  calendarConnected: string[];
  trips: CalendarTrip[];
  details: Record<string, ItemDetails>;
  approvals: PriorApproval[];
  mileageRate: number | null;
};

const MCC_LABEL: Record<string, string> = { "5411": "Grocery store", "5921": "Liquor store", "5813": "Bar", "4121": "Rideshare", "5812": "Restaurant", "5814": "Quick-service restaurant", "7011": "Hotel" };

function money(n: number): string {
  return `$${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}`;
}

function wholeMoney(n: number): string {
  return Number.isInteger(n) ? `$${new Intl.NumberFormat("en-US").format(n)}` : money(n);
}

function short(d: ISODate): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
}

function span(a: ISODate, b: ISODate): string {
  const s = short(a);
  const e = short(b);
  return a.slice(0, 7) === b.slice(0, 7) ? `${s}–${e.split(" ")[1]}` : `${s} – ${e}`;
}

function milesBetween(a: PlaceLocation, b: PlaceLocation): number {
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

function applies(a: PolicyAppliesTo, item: PolicyItem, emp: AdpEmployee | undefined): boolean {
  switch (a.kind) {
    case "everyone":
      return true;
    case "roles":
      return !!emp && a.roles.includes(emp.role);
    case "departments":
      return !!emp && a.departments.includes(emp.department);
    case "properties":
      return a.properties.includes(item.propertyCode);
    case "cardholders":
      return a.ids.includes(item.personId);
  }
}

export function subjectMatches(s: PolicySubject, item: PolicyItem, d: ItemDetails): boolean {
  const merchant = item.merchant.toLowerCase();
  switch (s.kind) {
    case "any":
      return true;
    case "merchants":
      return s.merchants.some((m) => m.toLowerCase() === merchant);
    case "mcc":
      return !!item.mcc && s.mccs.includes(item.mcc);
    case "expense-category":
      return s.categories.some((c) => c.toLowerCase() === item.category.toLowerCase());
    case "ride":
      return item.mcc === "4121" || /\b(uber|lyft)\b/.test(merchant);
    case "meal":
      return item.mcc === "5812" || item.mcc === "5814" || item.category === "Meals";
    case "lodging":
      return item.mcc === "7011" || item.category === "Lodging";
    case "mileage":
      return item.category === "Mileage";
    case "alcohol":
      return item.mcc === "5921" || item.mcc === "5813";
    case "training":
      return item.category === "Training";
    case "gift-card-or-cash":
      return !!d.giftCard || /gift card/.test(merchant) || ["6010", "6011", "6051"].includes(item.mcc ?? "");
  }
}

const RANK: Record<PolicySubject["kind"], number> = { merchants: 3, mcc: 2, "expense-category": 2, ride: 2, meal: 2, lodging: 2, mileage: 2, alcohol: 2, training: 2, "gift-card-or-cash": 2, any: 1 };

type Outcome = { status: Exclude<PolicyStatus, "overridden">; clauseId: string; evidence: PolicyEvidence[]; missing: string[] };

const WORST: Record<Outcome["status"], number> = { within: 0, "needs-info": 1, outside: 2 };

function subjectEvidence(s: PolicySubject, item: PolicyItem, src: string): PolicyEvidence[] {
  if (s.kind === "merchants") return [{ label: `${s.merchants.find((m) => m.toLowerCase() === item.merchant.toLowerCase()) ?? item.merchant} is an approved distributor`, source: src as PolicyEvidence["source"] }];
  if (item.mcc && MCC_LABEL[item.mcc] && s.kind !== "any") return [{ label: `${MCC_LABEL[item.mcc]} · MCC ${item.mcc}`, source: "Card network" }];
  return [];
}

/** Evaluates one specific (subject-bound) allow clause. Returns null when its scope condition doesn't hold. */
function evalSpecific(c: PolicyClause, item: PolicyItem, ctx: PolicyContext, d: ItemDetails, emp: AdpEmployee | undefined): Outcome | null {
  const check = c.check!;
  const evidence: PolicyEvidence[] = [...subjectEvidence(check.subject, item, ctx.scopeLabel)];
  const missing: string[] = [];
  let status: Outcome["status"] = "within";
  const fail = () => (status = "outside");
  const ask = () => (status = status === "outside" ? status : "needs-info");
  const trip = ctx.trips.find((t) => t.userId === item.personId && t.start <= item.date && t.end >= item.date);

  if (check.appliesTo.kind === "departments" && emp) evidence.push({ label: `Cardholder department: ${emp.department}`, source: "ADP" });
  if (check.appliesTo.kind === "roles" && emp) evidence.push({ label: `Cardholder role: ${emp.role}`, source: "ADP" });

  for (const cond of check.conditions) {
    switch (cond.kind) {
      case "traveling-between-properties": {
        const traveling = !!trip || !!d.tripTo;
        if (!traveling) return null;
        const from = d.tripFrom ?? trip?.from;
        const to = d.tripTo ?? trip?.to;
        evidence.push({ label: `Trip ${from} → ${to} ${short(trip?.start ?? item.date)}`, source: "Microsoft 365 calendar" });
        break;
      }
      case "group-on-books": {
        const g = ctx.groups.find((x) => x.propertyCode === item.propertyCode && addDays(x.arrival, -cond.daysBefore) <= item.date && x.departure >= item.date);
        if (g) {
          const days = diffDays(item.date, g.arrival);
          evidence.push({ label: `${g.name} group, ${span(g.arrival, g.departure)} (${days > 0 ? `${days} ${days === 1 ? "day" : "days"} later` : "during the stay"})`, source: g.source });
        } else {
          evidence.push({ label: `No group or banquet on the books ${span(item.date, addDays(item.date, cond.daysBefore))}`, source: ctx.groups.find((x) => x.propertyCode === item.propertyCode)?.source ?? "Opera Cloud" });
          fail();
        }
        break;
      }
      case "beo-bar-package": {
        const from = addDays(item.date, -cond.windowDays);
        const to = addDays(item.date, cond.windowDays);
        const g = ctx.groups.find((x) => x.propertyCode === item.propertyCode && x.banquet && x.barPackage && x.banquet >= from && x.banquet <= to);
        const source = ctx.groups.find((x) => x.propertyCode === item.propertyCode)?.source ?? "Opera Cloud";
        if (g) evidence.push({ label: `BEO for ${g.name} on ${short(g.banquet!)} includes a bar package`, source });
        else {
          evidence.push({ label: `No BEO with a bar package ${span(from, to)}`, source });
          fail();
        }
        break;
      }
      case "business-trip-for-airport": {
        const airport = [d.dropoff, d.pickup].find((x) => x && /airport/i.test(x));
        if (!airport) break;
        evidence.push({ label: `${d.dropoff === airport ? "Drop-off" : "Pickup"} at ${airport}`, source: "Receipt" });
        if (!ctx.calendarConnected.includes(item.personId)) {
          missing.push(`A business trip for ${short(item.date)}; ${item.personName} hasn't connected a Microsoft 365 calendar`);
          ask();
        } else if (trip) evidence.push({ label: `${trip.title}, ${span(trip.start, trip.end)}`, source: "Microsoft 365 calendar" });
        else {
          evidence.push({ label: `No trip on Microsoft 365 calendar ${span(addDays(item.date, -1), addDays(item.date, 1))}`, source: "Microsoft 365 calendar" });
          missing.push(`A business trip on ${item.personName}'s calendar for ${short(item.date)}`);
          ask();
        }
        break;
      }
      case "hotelify-property-within-miles": {
        const city = d.destinationCity ?? trip?.destinationCity;
        const place = city ? Object.values(ctx.propertyLocations).find((l) => l.city === city) ?? ctx.otherCities[city] : undefined;
        if (!place) break;
        const near = Object.entries(ctx.propertyLocations)
          .map(([code, l]) => ({ code, miles: milesBetween(place, l) }))
          .sort((a, b) => a.miles - b.miles)[0];
        if (near && near.miles <= cond.miles) {
          if (d.stayedAtHotelify) evidence.push({ label: `Stayed at ${ctx.propertyNames[near.code]}`, source: "Opera Cloud" });
          else {
            evidence.push({ label: `${ctx.propertyNames[near.code]} is ${Math.round(near.miles)} miles from ${city}`, source: "Opera Cloud" });
            fail();
          }
          return { status, clauseId: c.id, evidence, missing };
        }
        evidence.push({ label: `No Hotelify property within ${cond.miles} miles of ${city}`, source: "Atmos" });
        break;
      }
      case "not-home-commute":
        if (d.homeCommute) {
          evidence.push({ label: `Trip to home property ${emp ? ctx.propertyNames[emp.homeProperty] : ""}`.trim(), source: "ADP" });
          fail();
        }
        break;
      case "same-city-properties":
        break;
    }
  }

  const l = check.limits;
  if (l.perPurchase !== undefined) {
    if (item.amount > l.perPurchase) {
      evidence.push({ label: `${money(item.amount)} is ${money(item.amount - l.perPurchase)} over the ${wholeMoney(l.perPurchase)} limit`, source: "Atmos" });
      fail();
    } else evidence.push({ label: `${money(item.amount)} is under the ${wholeMoney(l.perPurchase)} limit`, source: "Atmos" });
  }
  if (l.perPerson !== undefined) {
    const n = d.attendees?.length ?? 0;
    if (n === 0) {
      missing.push("Names of everyone attending");
      ask();
    } else {
      const pp = Math.round((item.amount / n) * 100) / 100;
      evidence.push({ label: `${money(pp)} per person including tip`, source: "Receipt" });
      evidence.push({ label: `${n} attendees listed`, source: "Receipt" });
      evidence.push({ label: `Limit ${wholeMoney(l.perPerson)} per person`, source: ctx.scopeLabel });
      if (pp > l.perPerson) fail();
    }
  }
  if (l.perDay !== undefined) {
    const city = d.destinationCity ?? trip?.destinationCity ?? "";
    const limit = l.perDayByCity?.[city] ?? l.perDay;
    evidence.push({ label: `Destination ${city || "unknown"} · daily limit ${wholeMoney(limit)}`, source: ctx.scopeLabel });
    if (item.amount > limit) {
      evidence.push({ label: `${money(item.amount)} is ${money(item.amount - limit)} over the daily limit`, source: "Atmos" });
      fail();
    }
  }
  if (l.perNight !== undefined) {
    const nightly = Math.round((item.amount / (d.nights ?? 1)) * 100) / 100;
    if (nightly > l.perNight) {
      evidence.push({ label: `${money(nightly)} a night is ${money(nightly - l.perNight)} over the ${wholeMoney(l.perNight)} limit`, source: "Atmos" });
      fail();
    } else evidence.push({ label: `${money(nightly)} a night is within the ${wholeMoney(l.perNight)} limit`, source: "Atmos" });
  }
  if (l.perMile === "configured" && ctx.mileageRate === null) {
    missing.push("Mileage rate not set in policy settings");
    ask();
  }

  const r = check.requirements;
  if (r.attendeeNames && l.perPerson === undefined && !(d.attendees?.length)) {
    missing.push("Names of everyone attending");
    ask();
  }
  if (r.priorApprovalByRole && item.amount > (r.priorApprovalAbove ?? 0)) {
    const a = ctx.approvals.find((x) => x.itemId === item.id && x.approverRole === r.priorApprovalByRole && x.at.slice(0, 10) <= item.date);
    if (a) {
      const role = a.approverRole === "General Manager" ? "GM" : a.approverRole;
      evidence.push({ label: `Approved by ${role} ${ctx.employees[a.approverId]?.name ?? a.approverId} on ${short(a.at.slice(0, 10))}`, source: "Atmos" });
    } else {
      evidence.push({ label: `No ${r.priorApprovalByRole} approval before ${short(item.date)}`, source: "Atmos" });
      fail();
    }
  }
  if (check.effect === "block") fail();
  return { status, clauseId: c.id, evidence, missing };
}

/** Evaluates a clause that applies to every purchase: receipts and submission timing. */
function evalGeneral(c: PolicyClause, item: PolicyItem, ctx: PolicyContext, d: ItemDetails): Outcome | null {
  const r = c.check!.requirements;
  const evidence: PolicyEvidence[] = [];
  const missing: string[] = [];
  let status: Outcome["status"] = "within";
  let triggered = false;
  const threshold = r.itemizedReceiptAbove ?? r.receiptAbove;
  if (threshold !== undefined && item.amount > threshold) {
    triggered = true;
    if (item.receipt) evidence.push({ label: r.itemizedReceiptAbove !== undefined && d.itemizedReceipt !== false ? "Itemized receipt attached" : "Receipt attached", source: "Receipt" });
    else {
      const due = r.receiptWithinDays !== undefined ? addDays(item.date, r.receiptWithinDays) : null;
      if (due && ctx.today > due) {
        evidence.push({ label: `No receipt ${diffDays(item.date, ctx.today)} days after the purchase`, source: "Receipt" });
        status = "outside";
      } else {
        missing.push(r.itemizedReceiptAbove !== undefined ? `An itemized receipt${due ? ` by ${short(due)}` : ""}` : "A receipt");
        status = "needs-info";
      }
    }
  }
  if (r.submitWithinDays !== undefined && item.submittedAt) {
    triggered = true;
    const days = diffDays(item.date, item.submittedAt.slice(0, 10));
    if (days > r.submitWithinDays) {
      evidence.push({ label: `Submitted ${days} days after the expense`, source: "Atmos" });
      status = "outside";
    }
  }
  return triggered ? { status, clauseId: c.id, evidence, missing } : null;
}

/** Pure, deterministic evaluation of one item against the policy's clauses. */
export function evaluate(item: PolicyItem, clauses: PolicyClause[], ctx: PolicyContext): PolicyResult {
  const d = ctx.details[item.id] ?? {};
  const emp = ctx.employees[item.personId];
  const matches = clauses.filter((c) => c.check && applies(c.check.appliesTo, item, emp) && subjectMatches(c.check.subject, item, d));
  const outcomes: Outcome[] = [];

  for (const c of matches.filter((x) => x.check!.effect === "block")) outcomes.push({ status: "outside", clauseId: c.id, evidence: [{ label: `${c.check!.subject.kind === "gift-card-or-cash" ? "Gift card" : "Purchase"} · ${item.merchant}`, source: "Card network" }], missing: [] });

  const specific = matches.filter((x) => x.check!.effect === "allow" && x.check!.subject.kind !== "any").sort((a, b) => RANK[b.check!.subject.kind] - RANK[a.check!.subject.kind] || a.sentenceIndex - b.sentenceIndex);
  for (const c of specific) {
    const o = evalSpecific(c, item, ctx, d, emp);
    if (o) {
      outcomes.push(o);
      break;
    }
  }
  for (const c of matches.filter((x) => x.check!.effect === "allow" && x.check!.subject.kind === "any")) {
    const o = evalGeneral(c, item, ctx, d);
    if (o) outcomes.push(o);
  }

  if (outcomes.length === 0) return { status: "within", clauseIds: [], evidence: [] };
  const worst = outcomes.reduce((w, o) => (WORST[o.status] > WORST[w.status] ? o : w), outcomes[0]);
  const cited = outcomes.filter((o) => o.status === worst.status);
  return {
    status: worst.status,
    clauseIds: cited.map((o) => o.clauseId),
    evidence: cited.flatMap((o) => o.evidence),
    missing: worst.status === "needs-info" ? cited.flatMap((o) => o.missing) : undefined,
  };
}
