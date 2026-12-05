"use client";

import { useState } from "react";
import { Card } from "@/components/primitives/card";
import { Field, Input, Select } from "@/components/primitives/input";
import { cn } from "@/lib/utils";
import { formatPercent, money } from "@/lib/format";
import { DEPARTMENT_LABEL } from "@/lib/config/usali";
import { PROPERTIES } from "@/lib/data/properties";
import { ALLOCATION_RULE_LABEL, allocate, allocateCustom, customSplitsValid, percentTotal } from "@/lib/logic/allocation";
import { departmentOfGl } from "@/lib/data/accounts";
import { updateBillCoding } from "@/lib/stores/billpay-store";
import { usePostingProblems, useSage } from "@/lib/stores/sage-store";
import { GlSelect } from "@/components/shared/gl-select";
import type { PostingField } from "@/lib/logic/accounting-validation";
import type { AllocationRule, Bill, PropertyCode } from "@/lib/types";

export function CodingCard({ bill, editable }: { bill: Bill; editable: boolean }) {
  const sage = useSage();
  const problems = usePostingProblems(bill);
  const bad = (f: PostingField) => problems.some((p) => p.field === f);
  const openPeriods = sage.periods.filter((p) => p.status === "open");
  const mode = bill.allocation ? "allocate" : bill.propertyCode ?? "";
  const rule: AllocationRule = bill.allocation?.rule ?? "occupied-room-nights";
  const [customDraft, setCustomDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries((bill.allocation?.splits ?? PROPERTIES.map((p) => ({ propertyCode: p.code, percent: 0 }))).map((s) => [s.propertyCode, String(s.percent)]))
  );

  const splits = bill.allocation?.splits ?? [];
  const total = percentTotal(splits);
  const valid = rule !== "custom" || customSplitsValid(splits);

  function setMode(value: string) {
    if (value === "allocate") updateBillCoding(bill.id, { allocation: { rule: "occupied-room-nights", splits: allocate(bill.total, "occupied-room-nights", PROPERTIES) }, propertyCode: undefined });
    else if (value) updateBillCoding(bill.id, { propertyCode: value as PropertyCode, allocation: undefined });
  }

  function setRule(r: AllocationRule) {
    if (r === "custom") {
      const pcts = PROPERTIES.map((p) => ({ propertyCode: p.code, percent: Number(customDraft[p.code] ?? 0) || 0 }));
      updateBillCoding(bill.id, { allocation: { rule: "custom", splits: allocateCustom(bill.total, pcts) } });
    } else updateBillCoding(bill.id, { allocation: { rule: r, splits: allocate(bill.total, r, PROPERTIES) } });
  }

  function setCustom(code: string, value: string) {
    const next = { ...customDraft, [code]: value };
    setCustomDraft(next);
    const pcts = PROPERTIES.map((p) => ({ propertyCode: p.code, percent: Math.round((Number(next[p.code] ?? 0) || 0) * 100) / 100 }));
    updateBillCoding(bill.id, { allocation: { rule: "custom", splits: allocateCustom(bill.total, pcts) } });
  }

  return (
    <Card className="p-5">
      <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] mb-4 text-text-primary">Coding</h2>
      <div className="flex flex-col gap-4">
        <Field label="GL account" htmlFor={`gl-${bill.id}`}>
          <GlSelect id={`gl-${bill.id}`} value={bill.glAccount} disabled={!editable} invalid={bad("glAccount")} onChange={(code) => updateBillCoding(bill.id, { glAccount: code, department: departmentOfGl(code) })} />
        </Field>
        <div className="flex flex-col gap-1.5">
          <p className="text-[max(11px,0.75rem)] text-text-secondary">USALI department</p>
          <p className="text-[0.8125rem] text-text-primary">{bill.glAccount ? DEPARTMENT_LABEL[departmentOfGl(bill.glAccount)] : "—"}</p>
        </div>
        <Field label="Property" htmlFor={`prop-${bill.id}`}>
          <Select id={`prop-${bill.id}`} value={mode} disabled={!editable} aria-invalid={bad("property") || undefined} className={cn(bad("property") && "border-negative")} onChange={(e) => setMode(e.target.value)}>
            {!mode && <option value="">Choose a property</option>}
            {PROPERTIES.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
            <option value="allocate">Allocate across properties</option>
          </Select>
        </Field>
        {bill.allocation && (
          <div className="flex flex-col gap-3 rounded-lg bg-surface-2 p-3">
            <Field label="Allocation rule" htmlFor={`rule-${bill.id}`}>
              <Select id={`rule-${bill.id}`} value={rule} disabled={!editable} onChange={(e) => setRule(e.target.value as AllocationRule)}>
                {(Object.keys(ALLOCATION_RULE_LABEL) as AllocationRule[]).map((r) => (
                  <option key={r} value={r}>
                    {ALLOCATION_RULE_LABEL[r]}
                  </option>
                ))}
              </Select>
            </Field>
            <table className="w-full text-[max(11px,0.75rem)]">
              <thead>
                <tr className="text-left text-[max(11px,0.75rem)] font-normal text-text-tertiary">
                  <th scope="col" className="pb-1.5 font-normal">Property</th>
                  <th scope="col" className="pb-1.5 text-right font-normal">Percent</th>
                  <th scope="col" className="pb-1.5 text-right font-normal">Amount</th>
                </tr>
              </thead>
              <tbody>
                {splits.map((s) => (
                  <tr key={s.propertyCode} className="border-t border-border">
                    <td className="py-1.5 text-text-primary">{PROPERTIES.find((p) => p.code === s.propertyCode)?.shortName}</td>
                    <td className="py-1.5 text-right tabular-nums text-text-secondary">
                      {rule === "custom" && editable ? (
                        <Input
                          aria-label={`Percent for ${s.propertyCode}`}
                          inputMode="decimal"
                          className="h-7 w-20 text-right"
                          value={customDraft[s.propertyCode] ?? ""}
                          onChange={(e) => setCustom(s.propertyCode, e.target.value.replace(/[^\d.]/g, ""))}
                        />
                      ) : (
                        formatPercent(s.percent, 2)
                      )}
                    </td>
                    <td className="py-1.5 text-right tabular-nums text-text-primary">{money(s.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-border-strong">
                  <td className="pt-1.5 text-text-secondary">Total</td>
                  <td className={cn("pt-1.5 text-right tabular-nums", valid ? "text-text-primary" : "text-negative")}>{formatPercent(total, 2)}</td>
                  <td className="pt-1.5 text-right tabular-nums text-text-primary">{money(splits.reduce((a, s) => a + s.amount, 0))}</td>
                </tr>
              </tfoot>
            </table>
            {!valid && <p className="text-[max(11px,0.75rem)] text-negative">Custom splits must total 100.00% before this invoice can be approved.</p>}
          </div>
        )}
        <Field label="Period" htmlFor={`period-${bill.id}`}>
          <Select id={`period-${bill.id}`} value={bill.period} disabled={!editable} aria-invalid={bad("period") || undefined} className={cn(bad("period") && "border-negative")} onChange={(e) => updateBillCoding(bill.id, { period: e.target.value })}>
            {!openPeriods.some((p) => p.id === bill.period) && <option value={bill.period}>{sage.periods.find((p) => p.id === bill.period)?.name ?? bill.period} (closed)</option>}
            {openPeriods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {problems.length > 0 && (
        <ul className="mt-4 flex flex-col gap-1" aria-live="polite" aria-label="Sage Intacct checks">
          {problems.map((p) => (
            <li key={`${p.code}-${p.message}`} className="text-[max(11px,0.75rem)] text-negative">
              {p.message}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 border-t border-border pt-3 text-[max(11px,0.75rem)] text-text-tertiary">Checked against Sage Intacct. Syncs to Sage Intacct when approved.</p>
    </Card>
  );
}
