import type { EvidenceSource, PolicyAppliesTo, PolicyCheck, PolicyClause, PolicyLimits, PolicyRequirements, PolicySubject } from "./types";
import { SEEDED_INTERPRETATIONS, type SeededInterpretation } from "@/lib/seed/policies";

/**
 * Reads policy text into clauses. A production version would call a
 * language model behind this same interface; the local version is fully
 * deterministic and makes no network calls.
 */
export interface PolicyInterpreter {
  interpret(text: string): PolicyClause[];
}

export type SentenceSpan = { text: string; start: number; end: number };

/** Numbered lines count as one sentence each; other text splits on sentence punctuation. */
export function splitSentences(text: string): SentenceSpan[] {
  const out: SentenceSpan[] = [];
  const lines = text.split("\n");
  const numbered = lines.filter((l) => l.trim()).every((l) => /^\s*\d+[.)]\s+/.test(l));
  let offset = 0;
  for (const line of lines) {
    const lineStart = offset;
    offset += line.length + 1;
    if (!line.trim()) continue;
    if (numbered) {
      const m = line.match(/^\s*\d+[.)]\s+/)!;
      out.push({ text: line.slice(m[0].length).trim(), start: lineStart + m[0].length, end: lineStart + line.length });
      continue;
    }
    const re = /[^.!?]+[.!?]*/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line))) {
      const t = m[0].trim();
      if (!t) continue;
      const lead = m[0].length - m[0].trimStart().length;
      out.push({ text: t, start: lineStart + m.index + lead, end: lineStart + m.index + lead + t.length });
    }
  }
  return out;
}

function normalize(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

/** Stable hash of a sentence (FNV-1a). */
export function sentenceHash(s: string): string {
  let h = 0x811c9dc5;
  for (const c of normalize(s)) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
}

const NUMBER = /\$?\d[\d,]*(?:\.\d+)?/g;
const numbersIn = (s: string) => (s.match(NUMBER) ?? []).map((n) => Number(n.replace(/[$,]/g, "")));
const template = (s: string) => sentenceHash(s.replace(NUMBER, "#"));

const BY_HASH = new Map(SEEDED_INTERPRETATIONS.map((x) => [sentenceHash(x.sentence), x]));
const BY_TEMPLATE = new Map(SEEDED_INTERPRETATIONS.map((x) => [template(x.sentence), x]));

function setPath(obj: Record<string, unknown>, path: string, value: number) {
  const parts = path.split(".");
  let cur: Record<string, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i++) cur = cur[parts[i]] as Record<string, unknown>;
  const last = parts[parts.length - 1];
  if (last === "*") for (const k of Object.keys(cur)) cur[k] = value;
  else cur[last] = value;
}

function money(n: number) {
  return `$${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n)}`;
}

/** A seeded check with this sentence's numbers in place of the seeded ones. */
function fromSeed(seed: SeededInterpretation, sentence: string): PolicyCheck {
  const check = JSON.parse(JSON.stringify(seed.check)) as PolicyCheck;
  const nums = numbersIn(sentence);
  seed.params.forEach((path, i) => {
    if (nums[i] !== undefined) setPath(check as unknown as Record<string, unknown>, path, nums[i]);
  });
  if (check.summary) check.summary = check.summary.replace(/\{\$(\d+)\}/g, (_, i) => money(nums[Number(i)])).replace(/\{(\d+)\}/g, (_, i) => String(nums[Number(i)]));
  return check;
}

const ROLE_WORDS: [RegExp, string][] = [
  [/general managers?|\bgms?\b/i, "General Manager"],
  [/regional controllers?/i, "Regional Controller"],
  [/\bcfo\b/i, "CFO"],
  [/ap managers?/i, "AP Manager"],
  [/ap clerks?/i, "AP Clerk"],
  [/department heads?/i, "Department Head"],
];

const SUBJECT_WORDS: [RegExp, PolicySubject][] = [
  [/gift cards?|cash advances?/i, { kind: "gift-card-or-cash", label: "Gift cards and cash advances" }],
  [/\bmeals?\b|dinners?|lunch(es)?|breakfasts?/i, { kind: "meal", label: "Meals" }],
  [/rideshare|\buber\b|\blyft\b|\brides?\b/i, { kind: "ride", label: "Rideshare" }],
  [/hotels?|overnight|lodging/i, { kind: "lodging", label: "Overnight stays" }],
  [/mileage/i, { kind: "mileage", label: "Mileage" }],
  [/alcohol|liquor|\bwine\b|\bbeer\b/i, { kind: "alcohol", label: "Alcohol" }],
  [/training|courses?|certifications?/i, { kind: "training", label: "Training" }],
  [/grocer(y|ies)/i, { kind: "mcc", mccs: ["5411"], label: "Grocery stores" }],
];

/** Small deterministic parser for sentences that aren't seeded. Never guesses: no recognizable check → no clause. */
export function parseSentence(sentence: string, known: { merchants: string[]; categories: string[] }): PolicyCheck | null {
  const s = sentence;
  const amounts = [...s.matchAll(/\$([\d,]+(?:\.\d+)?)/g)].map((m) => ({ value: Number(m[1].replace(/,/g, "")), index: m.index ?? 0 }));
  const after = (i: number) => s.slice(i, i + 40).toLowerCase();
  const limits: PolicyLimits = {};
  const requirements: PolicyRequirements = {};
  const context = new Set<EvidenceSource>();

  const receipt = /receipt/i.test(s);
  for (const a of amounts) {
    const tail = after(a.index);
    const before = s.slice(Math.max(0, a.index - 12), a.index).toLowerCase();
    if (/per person/.test(tail)) limits.perPerson = a.value;
    else if (/per night|a night/.test(tail)) limits.perNight = a.value;
    else if (/per day|a day|daily/.test(tail)) limits.perDay = a.value;
    else if (/per month|a month/.test(tail)) limits.perMonth = a.value;
    else if (/over\s*$/.test(before) && receipt) {
      if (/itemized/i.test(s)) requirements.itemizedReceiptAbove = a.value;
      else requirements.receiptAbove = a.value;
    } else if (/over\s*$/.test(before) && /approval/i.test(s)) requirements.priorApprovalAbove = a.value;
    else if (/each|per purchase|up to|under|limit/.test(tail) || /up to|under\s*$/.test(before)) limits.perPurchase = a.value;
  }
  const within = s.match(/within (\d+) days/i);
  if (within) {
    const n = Number(within[1]);
    if (receipt) requirements.receiptWithinDays = n;
    else if (/submit/i.test(s)) requirements.submitWithinDays = n;
  }
  if (/attendee|names of everyone/i.test(s)) requirements.attendeeNames = true;
  const approval = s.match(/(gm|general manager|cfo|regional controller|ap manager) approval/i);
  if (approval) requirements.priorApprovalByRole = ROLE_WORDS.find(([re]) => re.test(approval[1]))?.[1] ?? approval[1];

  let subject: PolicySubject = { kind: "any", label: "Every purchase" };
  const merchants = known.merchants.filter((m) => new RegExp(`\\b${m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(s));
  if (merchants.length) subject = { kind: "merchants", merchants, label: merchants.join(", ") };
  else {
    const hit = SUBJECT_WORDS.find(([re]) => re.test(s));
    if (hit) subject = hit[1];
    else {
      const cat = known.categories.find((c) => new RegExp(`\\b${c}\\b`, "i").test(s));
      if (cat) subject = { kind: "expense-category", categories: [cat], label: cat };
    }
  }
  const roles = ROLE_WORDS.filter(([re]) => re.test(s.replace(/(gm|general manager|cfo|regional controller|ap manager) approval/i, ""))).map(([, r]) => r);
  const appliesTo: PolicyAppliesTo = roles.length ? { kind: "roles", roles, label: roles.join(", ") } : /kitchen|culinary/i.test(s) ? { kind: "departments", departments: ["Kitchen", "Food & Beverage"], label: "Kitchen and F&B staff" } : { kind: "everyone", label: "Everyone" };
  const block = /not allowed|not permitted|prohibited|^no\b|\bnever\b|not reimbursed/i.test(s);

  const hasLimit = Object.keys(limits).length > 0;
  const hasReq = Object.keys(requirements).length > 0;
  if (!hasLimit && !hasReq && !block && subject.kind === "any") return null;
  if (!hasLimit && !hasReq && !block && appliesTo.kind === "everyone" && subject.kind !== "merchants") return null;

  if (receipt || requirements.attendeeNames) context.add("Receipt");
  if (appliesTo.kind !== "everyone") context.add("ΛTMOS");
  if (subject.kind === "merchants" || subject.kind === "mcc") context.add("Card network");
  if (requirements.priorApprovalByRole || requirements.submitWithinDays) context.add("ΛTMOS");

  const parts = [appliesTo.kind === "everyone" ? null : appliesTo.label, subject.label];
  if (limits.perPurchase) parts.push(`up to ${money(limits.perPurchase)} each`);
  if (limits.perPerson) parts.push(`under ${money(limits.perPerson)} per person`);
  if (limits.perDay) parts.push(`${money(limits.perDay)} a day`);
  if (limits.perNight) parts.push(`up to ${money(limits.perNight)} a night`);
  if (limits.perMonth) parts.push(`${money(limits.perMonth)} a month`);
  if (requirements.itemizedReceiptAbove) parts.push(`itemized receipt over ${money(requirements.itemizedReceiptAbove)}`);
  if (requirements.receiptAbove) parts.push(`receipt over ${money(requirements.receiptAbove)}`);
  if (requirements.receiptWithinDays) parts.push(`receipt within ${requirements.receiptWithinDays} days`);
  if (requirements.attendeeNames) parts.push("attendee names");
  if (requirements.priorApprovalByRole) parts.push(`${requirements.priorApprovalByRole} approval before purchase${requirements.priorApprovalAbove ? ` over ${money(requirements.priorApprovalAbove)}` : ""}`);
  if (requirements.submitWithinDays) parts.push(`submitted within ${requirements.submitWithinDays} days`);
  if (block) parts.push("not allowed");

  return { appliesTo, subject, conditions: [], limits, requirements, effect: block ? "block" : "allow", summary: parts.filter(Boolean).join(" · "), context: [...context] };
}

export class LocalPolicyInterpreter implements PolicyInterpreter {
  constructor(private known: { merchants: string[]; categories: string[] } = { merchants: [], categories: [] }) {}

  interpret(text: string): PolicyClause[] {
    return splitSentences(text).map((span, i) => {
      const seeded = BY_HASH.get(sentenceHash(span.text)) ?? BY_TEMPLATE.get(template(span.text));
      const check = seeded ? fromSeed(seeded, span.text) : parseSentence(span.text, this.known);
      return { id: `s${i + 1}`, sentenceIndex: i + 1, sourceText: span.text, check, mappingStatus: check ? "mapped" : "not-mapped", start: span.start, end: span.end };
    });
  }
}
