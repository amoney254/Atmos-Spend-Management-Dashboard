"use client";

import { paymentLabel } from "@/lib/logic/rails";
import { useMemo, useState } from "react";
import { ArrowRight, Plus, Trash2 } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Drawer } from "@/components/primitives/drawer";
import { Field, Input, Select } from "@/components/primitives/input";
import { Toggle } from "@/components/primitives/toggle";
import { Avatar } from "@/components/primitives/avatar";
import { PageBody, PageHeader } from "@/components/shared/page-header";
import { formatCurrency, money } from "@/lib/format";
import { DEPARTMENTS, DEPARTMENT_LABEL } from "@/lib/config/usali";
import { PROPERTIES, propertyName } from "@/lib/data/properties";
import { actorName } from "@/lib/data/users";
import { vendorOf } from "@/lib/data/bills";
import { ROLE_ORDER } from "@/lib/logic/approvals";
import { chainForBill, saveRule, setRuleActive, useBills, useRules, useUsers, useVendors } from "@/lib/stores/billpay-store";
import { toast } from "@/lib/stores/toast-store";
import { PageTabs } from "@/components/shared/page-tabs";
import { useQueryState } from "@/hooks/use-query-state";
import { splitSentences } from "@/lib/policy/interpreter";
import { rulesToText } from "@/lib/policy/workflow-text";
import { PlainEnglishWorkflows } from "./workflows-plain-english";
import type { Department, PropertyCode, Role, WorkflowCondition, WorkflowRule, WorkflowStep } from "@/lib/types";

export function describeCondition(c: WorkflowCondition): string {
  switch (c.kind) {
    case "amount-over":
      return `Amount is over ${formatCurrency(c.amount)}`;
    case "department-is":
      return `Department is ${DEPARTMENT_LABEL[c.department]}`;
    case "property-is":
      return `Property is ${propertyName(c.propertyCode)}`;
    case "method-is-flexpay":
      return "Payment method is FlexPay (30 or 60)";
    case "vendor-is-new":
      return "Vendor is new (its first invoice)";
    case "gl-is-capex":
      return "GL account is capex";
  }
}

export function describeConditions(groups: WorkflowCondition[][]): string {
  if (groups.length === 0) return "Every invoice";
  return groups.map((g) => g.map(describeCondition).join(" and ")).join(", or ");
}

function stepLabel(s: WorkflowStep): string {
  if (s.kind === "role") return s.role === "General Manager" ? "The property's General Manager" : s.role;
  return `${s.mode === "all" ? "All of" : "Any one of"} ${s.userIds.map((id) => actorName(id)).join(", ")}`;
}

export function StepChips({ steps }: { steps: WorkflowStep[] }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {steps.map((s, i) => (
        <span key={i} className="flex items-center gap-2">
          {i > 0 && <ArrowRight size="0.8125rem" className="text-text-tertiary" aria-hidden />}
          <span className="flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-elevated py-0.5 pl-0.5 pr-2.5 text-[max(11px,0.75rem)] text-text-primary">
            <Avatar name={s.kind === "role" ? s.role : actorName(s.userIds[0] ?? "")} className="h-5 w-5 text-[max(11px,0.75rem)]" />
            {stepLabel(s)}
          </span>
        </span>
      ))}
    </div>
  );
}

const KINDS: { kind: WorkflowCondition["kind"]; label: string }[] = [
  { kind: "amount-over", label: "Amount greater than" },
  { kind: "department-is", label: "Department is" },
  { kind: "property-is", label: "Property is" },
  { kind: "method-is-flexpay", label: "Payment method is FlexPay" },
  { kind: "vendor-is-new", label: "Vendor is new" },
  { kind: "gl-is-capex", label: "GL account is capex" },
];

function defaultCondition(kind: WorkflowCondition["kind"]): WorkflowCondition {
  switch (kind) {
    case "amount-over":
      return { kind, amount: 10_000 };
    case "department-is":
      return { kind, department: "fnb" };
    case "property-is":
      return { kind, propertyCode: "NYC-MID" };
    default:
      return { kind } as WorkflowCondition;
  }
}

function ConditionEditor({ c, onChange, onRemove }: { c: WorkflowCondition; onChange: (c: WorkflowCondition) => void; onRemove: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select aria-label="Condition" value={c.kind} onChange={(e) => onChange(defaultCondition(e.target.value as WorkflowCondition["kind"]))}>
        {KINDS.map((k) => (
          <option key={k.kind} value={k.kind}>
            {k.label}
          </option>
        ))}
      </Select>
      {c.kind === "amount-over" && <Input aria-label="Amount" inputMode="numeric" className="w-32" value={String(c.amount)} onChange={(e) => onChange({ ...c, amount: Number(e.target.value.replace(/\D/g, "")) || 0 })} />}
      {c.kind === "department-is" && (
        <Select aria-label="Department" value={c.department} onChange={(e) => onChange({ ...c, department: e.target.value as Department })}>
          {DEPARTMENTS.map((d) => (
            <option key={d} value={d}>
              {DEPARTMENT_LABEL[d]}
            </option>
          ))}
        </Select>
      )}
      {c.kind === "property-is" && (
        <Select aria-label="Property" value={c.propertyCode} onChange={(e) => onChange({ ...c, propertyCode: e.target.value as PropertyCode })}>
          {PROPERTIES.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </Select>
      )}
      <Button variant="ghost" size="sm" onClick={onRemove} aria-label="Remove condition">
        <Trash2 size="0.8125rem" />
      </Button>
    </div>
  );
}

function RuleBuilder({ initial, onClose }: { initial: WorkflowRule; onClose: () => void }) {
  const users = useUsers();
  const [rule, setRule] = useState(initial);
  const setGroups = (g: WorkflowCondition[][]) => setRule((r) => ({ ...r, conditionGroups: g }));
  const setSteps = (s: WorkflowStep[]) => setRule((r) => ({ ...r, steps: s }));
  const approvers = users.filter((u) => u.status === "active" && u.approvalLimit !== 0);
  return (
    <div className="flex flex-col gap-5">
      <Field label="Rule name" htmlFor="rule-name">
        <Input id="rule-name" value={rule.name} onChange={(e) => setRule({ ...rule, name: e.target.value })} />
      </Field>
      <div>
        <p className="mb-2 text-[max(11px,0.75rem)] text-text-secondary">Conditions</p>
        {rule.conditionGroups.length === 0 && <p className="mb-2 text-[0.8125rem] text-text-primary">Every invoice</p>}
        <div className="flex flex-col gap-3">
          {rule.conditionGroups.map((g, gi) => (
            <div key={gi} className="flex flex-col gap-2 rounded-lg bg-surface-2 p-3">
              {gi > 0 && <p className="text-[max(11px,0.75rem)] font-normal text-text-tertiary">Or</p>}
              {g.map((c, ci) => (
                <div key={ci} className="flex flex-col gap-1">
                  {ci > 0 && <p className="text-[max(11px,0.75rem)] font-normal text-text-tertiary">And</p>}
                  <ConditionEditor
                    c={c}
                    onChange={(nc) => setGroups(rule.conditionGroups.map((gg, i) => (i === gi ? gg.map((cc, j) => (j === ci ? nc : cc)) : gg)))}
                    onRemove={() => setGroups(rule.conditionGroups.map((gg, i) => (i === gi ? gg.filter((_, j) => j !== ci) : gg)).filter((gg) => gg.length > 0))}
                  />
                </div>
              ))}
              <Button size="sm" variant="ghost" className="self-start" onClick={() => setGroups(rule.conditionGroups.map((gg, i) => (i === gi ? [...gg, defaultCondition("amount-over")] : gg)))}>
                <Plus size="0.8125rem" /> And
              </Button>
            </div>
          ))}
          <Button size="sm" className="self-start" onClick={() => setGroups([...rule.conditionGroups, [defaultCondition("amount-over")]])}>
            <Plus size="0.8125rem" /> {rule.conditionGroups.length ? "Or condition" : "Add condition"}
          </Button>
        </div>
      </div>
      <div>
        <p className="mb-2 text-[max(11px,0.75rem)] text-text-secondary">Approver steps</p>
        <div className="flex flex-col gap-3">
          {rule.steps.map((s, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-2 p-3">
              <Select
                aria-label="Approver"
                value={s.kind === "role" ? `role:${s.role}` : `user:${s.userIds[0] ?? ""}`}
                onChange={(e) => {
                  const v = e.target.value;
                  const next: WorkflowStep = v.startsWith("role:") ? { kind: "role", role: v.slice(5) as Role, mode: s.mode } : { kind: "users", userIds: [v.slice(5)], mode: s.mode };
                  setSteps(rule.steps.map((x, j) => (j === i ? next : x)));
                }}
              >
                <optgroup label="Role">
                  {ROLE_ORDER.map((r) => (
                    <option key={r} value={`role:${r}`}>
                      {r}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Person">
                  {approvers.map((u) => (
                    <option key={u.id} value={`user:${u.id}`}>
                      {u.name}
                    </option>
                  ))}
                </optgroup>
              </Select>
              <Select aria-label="Approval mode" value={s.mode} onChange={(e) => setSteps(rule.steps.map((x, j) => (j === i ? { ...x, mode: e.target.value as "any" | "all" } : x)))}>
                <option value="any">Any one</option>
                <option value="all">All</option>
              </Select>
              <Button variant="ghost" size="sm" aria-label="Remove step" onClick={() => setSteps(rule.steps.filter((_, j) => j !== i))}>
                <Trash2 size="0.8125rem" />
              </Button>
            </div>
          ))}
          <Button size="sm" className="self-start" onClick={() => setSteps([...rule.steps, { kind: "role", role: "AP Manager", mode: "any" }])}>
            <Plus size="0.8125rem" /> Add step
          </Button>
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="primary"
          disabled={!rule.name.trim() || rule.steps.length === 0}
          onClick={() => {
            saveRule(rule);
            toast("Rule saved.");
            onClose();
          }}
        >
          Save rule
        </Button>
      </div>
    </div>
  );
}

export function WorkflowsView() {
  const rules = useRules();
  const bills = useBills();
  const vendors = useVendors();
  const users = useUsers();
  const [editing, setEditing] = useState<WorkflowRule | null>(null);
  const testable = useMemo(() => bills.filter((b) => b.status !== "void").slice().sort((a, b) => b.id.localeCompare(a.id)), [bills]);
  const [testId, setTestId] = useState("B-1004");
  const testBill = bills.find((b) => b.id === testId);
  const chain = testBill ? chainForBill(testBill, bills, rules, users) : [];
  const [view, setView] = useQueryState("view", "rules", ["rules", "plain"] as const);
  const sentences = useMemo(() => splitSentences(rulesToText(rules)).map((x) => x.text.replace(/^\d+[.)]\s*/, "")), [rules]);

  return (
    <PageBody>
      <PageHeader
        title="Approval Workflows"
        subtitle="Rules decide who approves each invoice. Steps from every matching rule merge in this order: General Manager, AP Manager, Regional Controller, CFO."
        right={
          view === "rules" && (
          <Button variant="primary" onClick={() => setEditing({ id: `rule-${Date.now().toString(36)}`, name: "", conditionGroups: [], steps: [{ kind: "role", role: "General Manager", mode: "any" }], active: true })}>
            <Plus size="0.875rem" />
            New rule
          </Button>
          )
        }
      />
      <PageTabs
        ariaLabel="Workflow view"
        tabs={[
          { id: "rules", label: "Rules" },
          { id: "plain", label: "Plain English" },
        ]}
        active={view}
        onChange={setView}
      />
      <div className="flex flex-wrap items-start gap-6">
        {view === "plain" ? (
          <div className="min-w-0 flex-[2] basis-[30rem]">
            <PlainEnglishWorkflows />
          </div>
        ) : (
        <ol className="flex min-w-0 flex-[2] basis-[30rem] flex-col gap-3">
          {rules.map((r, i) => (
            <li key={r.id}>
              <Card className="flex flex-wrap items-start justify-between gap-4 p-5">
                <div className="min-w-0 flex-1">
                  <p className="text-[max(11px,0.75rem)] text-text-tertiary">Rule {i + 1}</p>
                  <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">{r.name}</h2>
                  <p className="mt-1 text-[0.8125rem] text-text-secondary">{describeConditions(r.conditionGroups)}</p>
                  <div className="mt-3">
                    <StepChips steps={r.steps} />
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Button size="sm" onClick={() => setEditing(r)}>
                    Edit
                  </Button>
                  <Toggle checked={r.active} label={`${r.active ? "Turn off" : "Turn on"} ${r.name}`} onChange={(on) => setRuleActive(r.id, on)} />
                </div>
              </Card>
            </li>
          ))}
          <p className="text-[max(11px,0.75rem)] text-text-tertiary">For invoices allocated across properties, the General Manager step goes to the AP Manager.</p>
        </ol>
        )}
        <Card className="min-w-0 flex-1 basis-[20rem] p-5">
          <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">Test an invoice</h2>
          <Field label="Invoice" htmlFor="test-bill" className="mt-3">
            <Select id="test-bill" value={testId} onChange={(e) => setTestId(e.target.value)}>
              {testable.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.id} · {vendorOf(b, vendors)?.name ?? "Unknown vendor"} · {money(b.total)}
                </option>
              ))}
            </Select>
          </Field>
          {testBill && (
            <>
              <p className="mt-3 text-[max(11px,0.75rem)] text-text-secondary">
                {DEPARTMENT_LABEL[testBill.department]} · {paymentLabel(testBill.payment)} · {testBill.propertyCode ? propertyName(testBill.propertyCode) : "Portfolio"}
              </p>
              <ol className="mt-4 flex flex-col gap-3">
                {chain.map((s, i) => (
                  <li key={s.userId} className="flex items-center gap-3">
                    <span className="w-4 text-[max(11px,0.75rem)] tabular-nums text-text-tertiary">{i + 1}</span>
                    <Avatar name={actorName(s.userId)} />
                    <div>
                      <p className="text-[0.8125rem] text-text-primary">{actorName(s.userId)}</p>
                      <p className="text-[max(11px,0.75rem)] text-text-tertiary">
                        {s.role}{s.status === "skipped" ? " · Skipped, over limit" : ""}{s.ruleIds.length === 0 ? " · Admin escalation" : " · "}{s.ruleIds.map((id) => `${view === "plain" ? "sentence" : "rule"} ${rules.findIndex((r) => r.id === id) + 1}`).join(", ")}
                      </p>
                      {view === "plain" &&
                        s.ruleIds.map((id) => (
                          <p key={id} className="mt-0.5 text-[max(11px,0.75rem)] text-text-secondary" data-testid="step-sentence">
                            “{sentences[rules.findIndex((r) => r.id === id)]}”
                          </p>
                        ))}
                    </div>
                  </li>
                ))}
                {(chain.length === 0 || chain.every((s) => s.status === "skipped")) && <li className="text-[0.8125rem] text-text-secondary">Needs approval rule change: no approver has sufficient authority.</li>}
              </ol>
            </>
          )}
        </Card>
      </div>
      <Drawer open={!!editing} onClose={() => setEditing(null)} title={editing && rules.some((r) => r.id === editing.id) ? "Edit rule" : "New rule"} width={560}>
        {editing && <RuleBuilder key={editing.id} initial={editing} onClose={() => setEditing(null)} />}
      </Drawer>
    </PageBody>
  );
}
