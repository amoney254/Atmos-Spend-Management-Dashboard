import { formatCurrency } from "@/lib/format";
import { DEPARTMENTS, DEPARTMENT_LABEL } from "@/lib/config/usali";
import { PROPERTIES } from "@/lib/seed/properties";
import { USERS } from "@/lib/seed/users";
import { WORKFLOW_RULES } from "@/lib/seed/workflow-rules";
import { WORKFLOW_POLICY_TEXT } from "@/lib/seed/policies";
import { splitSentences } from "./interpreter";
import type { Role, WorkflowCondition, WorkflowRule, WorkflowStep } from "@/lib/types";

// Reads approval workflows written as numbered sentences. Each sentence
// becomes one rule: conditions decide which bills it covers, roles or named
// people become its approver steps. Production would hand unrecognised
// wording to a language model; this reader covers amounts, departments,
// properties, FlexPay, capital expenditure, a vendor's first bill, roles and
// people by name.

export type WorkflowSentence = { index: number; text: string; start: number; end: number; rule: WorkflowRule | null; problem?: string };

const ROLE_WORDS: { role: Role; pattern: RegExp; text: string }[] = [
  { role: "General Manager", pattern: /general manager|\bgm\b/i, text: "the property's general manager" },
  { role: "Regional Controller", pattern: /regional controller/i, text: "the regional controller" },
  { role: "CFO", pattern: /\bcfo\b|chief financial officer/i, text: "the CFO" },
  { role: "AP Manager", pattern: /\bap manager\b|accounts payable manager/i, text: "the AP manager" },
];

const SEEDED_SENTENCES = splitSentences(WORKFLOW_POLICY_TEXT).map((s) => s.text);

function amountsIn(text: string): number[] {
  return [...text.matchAll(/(?:over|more than|above|greater than|exceeding)\s+\$\s?([\d,]+(?:\.\d+)?)(\s?[kK])?/gi)].map((m) => Number(m[1].replace(/,/g, "")) * (m[2] ? 1_000 : 1));
}

function shortLabel(c: WorkflowCondition): string {
  switch (c.kind) {
    case "amount-over":
      return `Over ${formatCurrency(c.amount)}`;
    case "department-is":
      return DEPARTMENT_LABEL[c.department];
    case "property-is":
      return PROPERTIES.find((p) => p.code === c.propertyCode)?.name ?? c.propertyCode;
    case "method-is-flexpay":
      return "FlexPay";
    case "vendor-is-new":
      return "Vendor's first invoice";
    case "gl-is-capex":
      return "capex";
  }
}

export function ruleName(groups: WorkflowCondition[][]): string {
  if (groups.length === 0) return "Every invoice";
  const s = groups.map((g) => g.map(shortLabel).join(", ")).join(" or ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function clauseConditions(clause: string): WorkflowCondition[] {
  const out: WorkflowCondition[] = [];
  for (const d of DEPARTMENTS) {
    if (d === "capex") continue;
    if (clause.includes(DEPARTMENT_LABEL[d].toLowerCase()) || (d === "fnb" && /\bf&b\b/.test(clause))) out.push({ kind: "department-is", department: d });
  }
  for (const p of PROPERTIES) if (clause.includes(p.name.toLowerCase()) || new RegExp(`\\b${p.code.toLowerCase()}\\b`).test(clause)) out.push({ kind: "property-is", propertyCode: p.code });
  for (const amount of amountsIn(clause)) out.push({ kind: "amount-over", amount });
  if (/capital expenditure|\bcapex\b/.test(clause)) out.push({ kind: "gl-is-capex" });
  if (/flexpay/.test(clause)) out.push({ kind: "method-is-flexpay" });
  if (/first (?:bill|invoice)|new vendor/.test(clause)) out.push({ kind: "vendor-is-new" });
  return out;
}

/** Reads one sentence into a rule. Returns a problem when no approver is named. */
export function parseWorkflowSentence(text: string, id: string): { rule: WorkflowRule | null; problem?: string } {
  const lower = text.toLowerCase();
  const steps: WorkflowStep[] = [];
  const found: { at: number; step: WorkflowStep }[] = [];
  for (const r of ROLE_WORDS) {
    const m = lower.match(r.pattern);
    if (m && m.index !== undefined) found.push({ at: m.index, step: { kind: "role", role: r.role, mode: "any" } });
  }
  const named = USERS.filter((u) => lower.includes(u.name.toLowerCase()));
  if (named.length) found.push({ at: lower.indexOf(named[0].name.toLowerCase()), step: { kind: "users", userIds: named.map((u) => u.id), mode: /\ball of\b|\bboth\b/.test(lower) ? "all" : "any" } });
  found.sort((a, b) => a.at - b.at).forEach((f) => steps.push(f.step));
  if (steps.length === 0) return { rule: null, problem: "ΛTMOS can't tell who approves in this sentence. Name a role or a person." };

  // The subject (before "need") lists alternatives: "Bills over $100,000, and any capital expenditure".
  const verb = lower.search(/\b(?:also\s+)?needs?\b/);
  const subject = verb === -1 ? lower : lower.slice(0, verb);
  const conditionGroups = subject
    .split(/,\s*(?:or|and)\s+|\s+or\s+/)
    .map(clauseConditions)
    .filter((g) => g.length > 0);
  return { rule: { id, name: ruleName(conditionGroups), conditionGroups, steps, active: true } };
}

/** Reads the whole text. Rule ids follow sentence order, so sentence N is rule-N. */
export function parseWorkflowText(text: string, current: WorkflowRule[] = []): WorkflowSentence[] {
  return splitSentences(text).map((s, i) => {
    const id = current[i]?.id ?? `rule-${i + 1}`;
    const { rule, problem } = parseWorkflowSentence(s.text, id);
    return { index: i + 1, text: s.text, start: s.start, end: s.end, rule: rule && current[i] ? { ...rule, active: current[i].active } : rule, problem };
  });
}

function sameShape(a: WorkflowRule, b: WorkflowRule): boolean {
  return JSON.stringify([a.conditionGroups, a.steps]) === JSON.stringify([b.conditionGroups, b.steps]);
}

function stepText(s: WorkflowStep): string {
  if (s.kind === "role") return ROLE_WORDS.find((r) => r.role === s.role)?.text ?? `the ${s.role}`;
  const names = s.userIds.map((id) => USERS.find((u) => u.id === id)?.name ?? id);
  return names.length > 1 ? `${s.mode === "all" ? "all of" : "any one of"} ${names.join(", ")}` : names[0];
}

function conditionText(c: WorkflowCondition): string {
  switch (c.kind) {
    case "amount-over":
      return `over ${formatCurrency(c.amount)}`;
    case "department-is":
      return `in ${DEPARTMENT_LABEL[c.department]}`;
    case "property-is":
      return `at ${PROPERTIES.find((p) => p.code === c.propertyCode)?.name ?? c.propertyCode}`;
    case "method-is-flexpay":
      return "paid with FlexPay";
    case "vendor-is-new":
      return "that are a vendor's first invoice";
    case "gl-is-capex":
      return "coded to capital expenditure";
  }
}

/** Writes rules back as numbered sentences. Rules that still match a seeded sentence keep its wording. */
export function rulesToText(rules: WorkflowRule[]): string {
  return rules
    .map((r, i) => {
      const seededIdx = WORKFLOW_RULES.findIndex((s) => sameShape(s, r));
      if (seededIdx !== -1) return `${i + 1}. ${SEEDED_SENTENCES[seededIdx]}`;
      const who = r.steps.map(stepText).join(", then ");
      if (r.conditionGroups.length === 0) return `${i + 1}. Every invoice needs approval from ${who}.`;
      const when = r.conditionGroups.map((g) => g.map(conditionText).join(" ")).join(", or invoices ");
      return `${i + 1}. Invoices ${when} need approval from ${who}.`;
    })
    .join("\n");
}
