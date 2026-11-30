import { Avatar } from "@/components/primitives/avatar";
import { Tooltip } from "@/components/primitives/tooltip";
import { ApprovalDashes } from "@/components/primitives/approval-dashes";
import { cn } from "@/lib/utils";
import { actorName } from "@/lib/data/users";
import type { ApprovalStep } from "@/lib/types";

/** Avatar stack of the approval chain (done = full, waiting = 50%, current approver ringed) over progress dashes. */
export function ApprovalStack({ steps }: { steps: ApprovalStep[] }) {
  if (steps.length === 0) return <span className="text-[max(11px,0.75rem)] text-text-tertiary">—</span>;
  const label = steps.map((s) => `${actorName(s.userId)} · ${s.status === "approved" ? "Approved" : s.status === "pending" ? "Current approver" : s.status === "skipped" ? "Skipped, over limit" : "Not yet"}`).join("\n");
  return (
    <Tooltip label={label} title="Approval chain">
      <span className="flex flex-col items-start gap-1.5" aria-label={`Approval chain: ${label.replaceAll("\n", ", ")}`}>
        <span className="flex items-center -space-x-1.5">
          {steps.map((s) => (
            <Avatar key={s.userId} name={actorName(s.userId)} size="xs" className={cn("ring-2 ring-surface-1", s.status === "waiting" && "opacity-50", s.status === "pending" && "z-10 ring-text-primary")} />
          ))}
        </span>
        <ApprovalDashes done={steps.filter((s) => s.status === "approved").length} total={steps.length} current={steps.some((s) => s.status === "pending")} decorative />
      </span>
    </Tooltip>
  );
}
