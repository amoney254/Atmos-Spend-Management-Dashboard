"use client";

import { Card } from "@/components/primitives/card";
import { Avatar } from "@/components/primitives/avatar";
import { Pill } from "@/components/primitives/pill";
import { formatTimestamp } from "@/lib/format";
import { actorName } from "@/lib/data/users";
import type { ApprovalStep } from "@/lib/types";

export function ApprovalSteps({ steps }: { steps: ApprovalStep[] }) {
  return (
    <ol className="flex flex-col gap-3">
      {steps.map((s, i) => (
        <li key={s.userId} className="flex items-center gap-3">
          <span className="w-4 text-[max(11px,0.75rem)] tabular-nums text-text-tertiary">{i + 1}</span>
          <Avatar name={actorName(s.userId)} className={s.status === "waiting" ? "opacity-50" : undefined} />
          <div className="min-w-0 flex-1">
            <p className="text-[0.8125rem] text-text-primary">{actorName(s.userId)}</p>
            <p className="text-[max(11px,0.75rem)] text-text-tertiary">{s.role}</p>
          </div>
          {s.status === "approved" ? (
            <span className="text-right">
              <Pill tone="positive">Approved</Pill>
              {s.at && <span className="mt-0.5 block text-[max(11px,0.75rem)] text-text-tertiary">{formatTimestamp(s.at)}</span>}
            </span>
          ) : s.status === "skipped" ? (
            <Pill>Skipped, over limit</Pill>
          ) : s.status === "pending" ? (
            <Pill tone="warning">Waiting</Pill>
          ) : (
            <Pill>Not yet</Pill>
          )}
        </li>
      ))}
    </ol>
  );
}

export function ApprovalsCard({ steps, children, needsRuleChange }: { steps: ApprovalStep[]; children?: React.ReactNode; needsRuleChange?: boolean }) {
  return (
    <Card className="p-5">
      <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] mb-4 text-text-primary">Approvals</h2>
      {steps.length ? <ApprovalSteps steps={steps} /> : <p className="text-[0.8125rem] text-text-secondary">The approval chain is set when the invoice is submitted.</p>}
      {(needsRuleChange || (steps.length > 0 && steps.every((s) => s.status === "skipped"))) && <p className="mt-3 text-[0.8125rem] text-text-secondary">Needs approval rule change: no approver has sufficient authority.</p>}
      {children && <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-border pt-4">{children}</div>}
    </Card>
  );
}
