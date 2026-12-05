"use client";

import { useMemo, useState } from "react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Modal } from "@/components/primitives/modal";
import { Textarea } from "@/components/primitives/input";
import { parseWorkflowText, rulesToText } from "@/lib/policy/workflow-text";
import { rulesStore, useRules } from "@/lib/stores/billpay-store";
import { toast } from "@/lib/stores/toast-store";
import { describeConditions, StepChips } from "./workflows-view";
import type { WorkflowRule } from "@/lib/types";

/** Writes the rules that a draft reads as, keeping each sentence's rule id and on/off state. */
export function saveWorkflowText(text: string) {
  const rules = parseWorkflowText(text, rulesStore.getState())
    .map((s) => s.rule)
    .filter((r): r is WorkflowRule => !!r);
  rulesStore.setState(rules);
  return rules;
}

export function PlainEnglishWorkflows() {
  const rules = useRules();
  const saved = rulesToText(rules);
  // The draft is kept only while it differs from the saved rules, so edits in the Rules view show up here.
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? saved;
  const dirty = draft !== null && draft !== saved;
  const sentences = useMemo(() => parseWorkflowText(text, rules), [text, rules]);
  const readable = sentences.filter((s) => s.rule);
  const problems = sentences.filter((s) => s.problem);
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="flex flex-wrap items-start gap-6">
      <Card className="flex min-w-0 flex-[3] basis-[26.25rem] flex-col gap-3 p-5">
        <label htmlFor="workflow-text" className="text-[0.8125rem] font-normal text-text-primary">
          Approval rules
        </label>
        <p className="text-[max(11px,0.75rem)] text-text-secondary">One numbered sentence per rule. Steps from every sentence that matches an invoice merge in this order: General Manager, AP Manager, Regional Controller, CFO.</p>
        <Textarea id="workflow-text" value={text} onChange={(e) => setDraft(e.target.value)} className="min-h-[13.75rem] p-4 text-[0.8125rem] leading-relaxed" spellCheck />
        <div className="flex items-center justify-between gap-3">
          <p className="text-[max(11px,0.75rem)] text-text-tertiary">{dirty ? "Unsaved changes" : "Saved"}</p>
          <div className="flex gap-2">
            <Button disabled={!dirty} onClick={() => setDraft(null)}>
              Discard changes
            </Button>
            <Button variant="primary" disabled={!dirty || problems.length > 0 || readable.length === 0} onClick={() => setConfirming(true)}>
              Save
            </Button>
          </div>
        </div>
      </Card>
      <section aria-label="How ΛTMOS reads this" className="flex min-w-0 flex-[2] basis-[20rem] flex-col gap-3">
        <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">How ΛTMOS reads this</h2>
        {sentences.map((s) => (
          <Card key={s.index} className="p-4" data-testid="workflow-reading">
            <p className="text-[max(11px,0.75rem)] text-text-tertiary">Sentence {s.index}</p>
            {s.rule ? (
              <>
                <p className="mt-1 text-[0.8125rem] text-text-primary">{describeConditions(s.rule.conditionGroups)}</p>
                <div className="mt-2">
                  <StepChips steps={s.rule.steps} />
                </div>
                {!s.rule.active && <p className="mt-2 text-[max(11px,0.75rem)] text-text-tertiary">Turned off in the Rules view</p>}
              </>
            ) : (
              <p className="mt-1 text-[0.8125rem] text-negative">{s.problem}</p>
            )}
          </Card>
        ))}
        {sentences.length === 0 && <p className="text-[0.8125rem] text-text-secondary">No sentences yet.</p>}
      </section>
      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title={`Save these ${readable.length} rules?`}
        footer={
          <>
            <Button onClick={() => setConfirming(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                const next = saveWorkflowText(text);
                setDraft(null);
                setConfirming(false);
                toast(`${next.length} rules saved. New invoices route with them.`);
              }}
            >
              Save rules
            </Button>
          </>
        }
      >
        <ol className="flex flex-col gap-3">
          {readable.map((s) => (
            <li key={s.index} className="text-[0.8125rem]">
              <p className="text-text-primary">
                {s.index}. {describeConditions(s.rule!.conditionGroups)}
              </p>
              <div className="mt-1.5">
                <StepChips steps={s.rule!.steps} />
              </div>
            </li>
          ))}
        </ol>
      </Modal>
    </div>
  );
}
