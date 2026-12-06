// Ask ΛTMOS: answers plain-English questions from the demo data. It reads the
// question for a period, a property, a department and a vendor, picks what is
// being asked (spend, top vendors, what needs you, card balance...) and
// answers with the numbers and a link. Rules, not a language model.

import { allSpendInsights, normalizeVendor, rankVendors, sameDaysLastMonth, splitTotals, weekStart, type AllSpendRecord } from "@/lib/data/all-spend";
import type { WaitingItem } from "@/lib/data/overview";
import { DEPARTMENT_LABEL } from "@/lib/config/usali";
import { PROPERTIES, propertyName } from "@/lib/data/properties";
import { addDays } from "@/lib/dates";
import { formatCurrency, formatDate } from "@/lib/format";
import { billInScope } from "@/lib/insights/month-recap";
import type { Bill, CardTransaction, Department } from "@/lib/types";

export type AssistantLink = { label: string; href: string };
export type AssistantAnswer = { text: string; bullets?: string[]; links?: AssistantLink[] };

export type AssistantContext = {
  records: AllSpendRecord[];
  bills: Bill[];
  txns: CardTransaction[];
  waiting: WaitingItem[];
  card: { balance: number; available: number; limit: number; dueDate: string; paysOn: string; autopay: boolean };
  today: string;
  firstName: string;
};

export const SUGGESTIONS = [
  "What needs my approval?",
  "How much did Midtown spend this month?",
  "Top vendors this month",
  "Which property spent the most?",
  "F&B spend last month",
  "What changed vs last month?",
  "Any duplicate or unusual invoices?",
  "What's my card balance?",
];

const short = (v: number) => formatCurrency(v, { compact: true }).replace(/K$/, "k");

// ---------- Reading the question ----------

type Period = { key: string; label: string; start: string; end: string; compare?: { start: string; end: string; label: string } };

function periodFor(q: string, today: string): Period {
  const monthStart = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = addDays(monthStart, -1);
  const lastMonthStart = `${lastMonthEnd.slice(0, 7)}-01`;
  const monthLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
  if (/last month|previous month|in september|september/.test(q)) return { key: "last-month", label: `in ${monthLabel(lastMonthStart)}`, start: lastMonthStart, end: lastMonthEnd };
  if (/last week|previous week/.test(q)) {
    const start = addDays(weekStart(today), -7);
    return { key: "last-week", label: "last week", start, end: addDays(start, 6) };
  }
  if (/this week|past week|week so far/.test(q)) {
    const start = weekStart(today);
    return { key: "week", label: "this week", start, end: today, compare: { start: addDays(start, -7), end: addDays(today, -7), label: "the same days last week" } };
  }
  if (/90 days|3 months|three months|quarter/.test(q)) return { key: "90", label: "in the last 90 days", start: addDays(today, -89), end: today };
  if (/30 days|past month/.test(q)) return { key: "30", label: "in the last 30 days", start: addDays(today, -29), end: today, compare: { start: addDays(today, -59), end: addDays(today, -30), label: "the 30 days before" } };
  if (/today/.test(q)) return { key: "today", label: "today", start: today, end: today };
  const prev = sameDaysLastMonth(monthStart, today);
  return { key: "mtd", label: `in ${monthLabel(today)} so far`, start: monthStart, end: today, compare: { ...prev, label: `the same days of ${monthLabel(prev.start)}` } };
}

const DEPT_WORDS: [Department, RegExp][] = [
  ["fnb", /\b(f&b|f and b|fnb|food|beverage|restaurant|kitchen|bar|catering)\b/],
  ["rooms", /\b(rooms?|housekeeping|linen|laundry|amenities)\b/],
  ["pom", /\b(maintenance|pom|repairs?|engineering|property operations|elevator)\b/],
  ["its", /\b(its|it spend|technology|software|telecom|tech)\b/],
  ["sm", /\b(marketing|sales|s&m|advertising|ads)\b/],
  ["ag", /\b(a&g|admin|administrative|general and admin)\b/],
  ["utilities", /\b(utilities|utility|power|electric|electricity|water|gas)\b/],
  ["capex", /\b(capex|capital)\b/],
];

function departmentIn(q: string): Department | null {
  for (const [d, re] of DEPT_WORDS) if (re.test(q)) return d;
  return null;
}

function propertyIn(q: string): string | null {
  for (const p of PROPERTIES) {
    const names = [p.name.toLowerCase(), p.name.toLowerCase().replace("hotelify ", ""), p.city.toLowerCase(), p.code.toLowerCase()];
    if (names.some((n) => n.length > 2 && q.includes(n))) return p.code;
  }
  return null;
}

function vendorIn(q: string, records: AllSpendRecord[]): { key: string; name: string } | null {
  const nq = ` ${normalizeVendor(q)} `;
  let best: { key: string; name: string } | null = null;
  for (const v of rankVendors(records)) {
    const k = v.key.trim();
    if (k.length >= 3 && nq.includes(` ${k} `) && (!best || k.length > best.key.length)) best = { key: k, name: v.name };
  }
  return best;
}

// ---------- Answering ----------

function filtered(records: AllSpendRecord[], f: { start: string; end: string; property: string | null; dept: Department | null; vendor: string | null }) {
  return records.filter((r) => r.date >= f.start && r.date <= f.end && (!f.property || r.owner === f.property) && (!f.dept || r.department === f.dept) && (!f.vendor || r.vendorKey === f.vendor));
}

function scopeLabel(property: string | null, dept: Department | null, vendor: { name: string } | null) {
  const parts = [property ? propertyName(property) : "Hotelify Group"];
  if (dept) parts.push(`on ${DEPARTMENT_LABEL[dept]}`);
  if (vendor) parts.push(`with ${vendor.name}`);
  return parts.join(" ");
}

export function answer(raw: string, ctx: AssistantContext): AssistantAnswer {
  const q = raw.toLowerCase().replace(/[’']/g, "'").trim();
  if (!q) return help(ctx);
  const period = periodFor(q, ctx.today);
  const property = propertyIn(q);
  const dept = departmentIn(q);
  const vendor = vendorIn(q, ctx.records);

  if (/^(hi|hello|hey|help|what can you do)\b/.test(q)) return help(ctx);

  if (/(need|needs|waiting|pending|approve|approval|to do|todo|inbox)/.test(q) && !/how much|spend|spent/.test(q)) {
    const items = ctx.waiting.filter((i) => i.count > 0);
    if (!items.length) return { text: "Nothing is waiting on you right now." };
    const total = items.reduce((s, i) => s + i.count, 0);
    return {
      text: `${total} things are waiting on you:`,
      bullets: items.map((i) => `${i.title}: ${i.count}${i.amount ? ` (${short(i.amount)})` : ""}`),
      links: items.slice(0, 3).map((i) => ({ label: i.title, href: i.href })),
    };
  }

  if (/overdue|late|past due|due soon/.test(q)) {
    const open = ctx.bills.filter((b) => (b.status === "needs-approval" || b.status === "sent-back") && billInScope(b, property));
    const overdue = open.filter((b) => b.dueDate < ctx.today);
    const soon = open.filter((b) => b.dueDate >= ctx.today && b.dueDate <= addDays(ctx.today, 7));
    return {
      text: overdue.length ? `${overdue.length} unapproved ${overdue.length === 1 ? "invoice is" : "invoices are"} past due, and ${soon.length} more ${soon.length === 1 ? "is" : "are"} due in the next 7 days.` : `Nothing unapproved is past due. ${soon.length} ${soon.length === 1 ? "invoice is" : "invoices are"} due in the next 7 days.`,
      bullets: [...overdue, ...soon].slice(0, 5).map((b) => `${b.invoiceNumber || b.id}: ${short(b.total)}, due ${formatDate(b.dueDate)}`),
      links: [{ label: "Invoices for approval", href: "/billpay/approvals" }],
    };
  }

  if (/duplicate|unusual|suspicious|fraud|flag|odd|weird|anomal/.test(q)) {
    const flagged = ctx.bills.filter((b) => b.flags.length && b.status !== "void" && b.status !== "paid" && billInScope(b, property));
    const txns = ctx.txns.filter((t) => t.flagged && (!property || t.propertyCode === property));
    const bullets = [
      ...flagged.map((b) => `${b.invoiceNumber || b.id} (${short(b.total)}): ${b.flags.map((f) => (f === "possible-duplicate" ? "possible duplicate" : "vendor bank details changed")).join(", ")}`),
      ...txns.slice(0, 3).map((t) => `${t.merchant} card charge ${short(t.amount)}: ${t.flagReason ?? "flagged"}`),
    ];
    return {
      text: bullets.length ? `I found ${flagged.length} flagged ${flagged.length === 1 ? "invoice" : "invoices"} and ${txns.length} flagged card ${txns.length === 1 ? "charge" : "charges"}:` : "Nothing looks unusual right now.",
      bullets: bullets.slice(0, 6),
      links: [
        { label: "Invoices for approval", href: "/billpay/approvals" },
        { label: "Flagged card charges", href: "/card/transactions?tab=flagged" },
      ],
    };
  }

  if (/balance|available|credit|limit/.test(q) && !/spend|spent/.test(q)) {
    const pct = Math.round((ctx.card.balance / ctx.card.limit) * 100);
    return {
      text: `The card balance is ${short(ctx.card.balance)}, ${pct}% of the ${short(ctx.card.limit)} limit, leaving ${short(ctx.card.available)} available. The statement is due ${formatDate(ctx.card.dueDate)}${ctx.card.autopay ? ` and autopay pays it on ${formatDate(ctx.card.paysOn)}` : ""}.`,
      links: [{ label: "Card statements", href: "/card/statements" }],
    };
  }

  if (/statement|due date|when.*due|autopay/.test(q)) {
    return { text: `The current card statement (${short(ctx.card.balance)}) is due ${formatDate(ctx.card.dueDate)}. ${ctx.card.autopay ? `Autopay is on and pays it on ${formatDate(ctx.card.paysOn)}.` : "Autopay is off."}`, links: [{ label: "Card statements", href: "/card/statements" }] };
  }

  const rs = filtered(ctx.records, { start: period.start, end: period.end, property, dept, vendor: vendor?.key ?? null });

  if (/vendor|supplier|who (did|do) we (pay|spend)/.test(q) && !vendor) {
    const top = rankVendors(rs).slice(0, 5);
    if (!top.length) return { text: `No spend found ${period.label}.` };
    return {
      text: `Top vendors for ${scopeLabel(property, dept, null)} ${period.label}:`,
      bullets: top.map((v, i) => `${i + 1}. ${v.name}: ${short(v.total)} (${Math.round(v.share * 100)}%)`),
      links: [{ label: "All vendors", href: "/billpay/vendors" }],
    };
  }

  if (/(which|what) propert|by property|propert(y|ies) (spent|spend)|most.*propert|propert.*most|rank/.test(q) && !property) {
    const by = new Map<string, number>();
    for (const r of rs) if (r.owner !== "GROUP") by.set(r.owner, (by.get(r.owner) ?? 0) + r.amount);
    const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (!top.length) return { text: `No property spend found ${period.label}.` };
    return {
      text: `${propertyName(top[0][0])} spent the most ${period.label}${dept ? ` on ${DEPARTMENT_LABEL[dept]}` : ""}, at ${short(top[0][1])}. The top five:`,
      bullets: top.map(([code, amt], i) => `${i + 1}. ${propertyName(code)}: ${short(amt)}`),
      links: [{ label: `Open ${propertyName(top[0][0])}`, href: `/card/transactions?property=${top[0][0]}` }],
    };
  }

  if (/department|breakdown|categor|where.*(money|spend) go/.test(q) && !dept) {
    const by = new Map<Department, number>();
    for (const r of rs) by.set(r.department, (by.get(r.department) ?? 0) + r.amount);
    const total = [...by.values()].reduce((s, v) => s + v, 0) || 1;
    const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    return {
      text: `Spend by department for ${scopeLabel(property, null, vendor)} ${period.label}:`,
      bullets: top.map(([d, amt]) => `${DEPARTMENT_LABEL[d]}: ${short(amt)} (${Math.round((amt / total) * 100)}%)`),
      links: [{ label: "Card transactions", href: "/card/transactions" }],
    };
  }

  if (/change|changed|mover|increase|went up|go up|up the most|decrease|compare|vs|versus|trend/.test(q)) {
    const cmp = period.compare ?? sameDaysLastMonth(`${ctx.today.slice(0, 7)}-01`, ctx.today);
    const cur = filtered(ctx.records, { start: period.compare ? period.start : `${ctx.today.slice(0, 7)}-01`, end: period.compare ? period.end : ctx.today, property, dept: null, vendor: null });
    const before = filtered(ctx.records, { start: cmp.start, end: cmp.end, property, dept: null, vendor: null });
    const ins = allSpendInsights(cur, before);
    const a = splitTotals(cur).total;
    const b = splitTotals(before).total;
    const delta = b ? ((a - b) / b) * 100 : 0;
    return {
      text: `${property ? propertyName(property) : "Group"} spend is ${short(a)}, ${delta >= 0 ? "up" : "down"} ${Math.abs(delta).toFixed(1)}% on ${"label" in cmp ? cmp.label : "the same days last month"} (${short(b)}). The biggest moves:`,
      bullets: ins.movers.map((m) => `${DEPARTMENT_LABEL[m.department]} ${m.change >= 0 ? "up" : "down"} ${short(Math.abs(m.change))} (${short(m.before)} to ${short(m.now)})`),
      links: [{ label: "Card transactions", href: "/card/transactions" }],
    };
  }

  if (property || dept || vendor || /spend|spent|cost|how much|total|paid|pay/.test(q)) {
    const t = splitTotals(rs);
    let text = `${scopeLabel(property, dept, vendor)} spent ${short(t.total)} ${period.label}`;
    if (period.compare) {
      const before = splitTotals(filtered(ctx.records, { start: period.compare.start, end: period.compare.end, property, dept, vendor: vendor?.key ?? null })).total;
      if (before > 0) {
        const delta = ((t.total - before) / before) * 100;
        text += `, ${delta >= 0 ? "up" : "down"} ${Math.abs(delta).toFixed(1)}% on ${period.compare.label}`;
      }
    }
    text += ".";
    const bullets = [`Invoices: ${short(t.invoices)}`, `Card: ${short(t.card)}`];
    if (!vendor && rs.length) {
      const topV = rankVendors(rs)[0];
      if (topV) bullets.push(`Top vendor: ${topV.name} (${short(topV.total)})`);
    }
    const links: AssistantLink[] = [];
    if (property) links.push({ label: `Open ${propertyName(property)}`, href: `/card/transactions?property=${property}` });
    if (dept) links.push({ label: `${DEPARTMENT_LABEL[dept]} transactions`, href: `/card/transactions?dept=${dept}` });
    if (vendor) links.push({ label: `${vendor.name} spend`, href: `/billpay/vendors` });
    if (!links.length) links.push({ label: "Overview", href: "/overview" });
    return { text, bullets: t.total ? bullets : undefined, links };
  }

  return {
    text: "I didn't catch that. I can answer questions about spend, vendors, properties, departments, approvals, overdue or unusual invoices and the card. Try one of these:",
    bullets: SUGGESTIONS.slice(0, 4),
  };
}

function help(ctx: AssistantContext): AssistantAnswer {
  return {
    text: `Hi ${ctx.firstName}. Ask me about your hotels' spend and I'll answer from the dashboard's numbers. For example:`,
    bullets: SUGGESTIONS.slice(0, 5),
  };
}
