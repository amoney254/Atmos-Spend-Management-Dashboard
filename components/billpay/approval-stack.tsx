import { Avatar } from "@/components/primitives/avatar";
import { Tooltip } from "@/components/primitives/tooltip";
import { cn } from "@/lib/utils";
import { actorName } from "@/lib/data/users";
import type { ApprovalStep } from "@/lib/types";

/** Avatar stack of the approval chain: done = full, waiting = 50%, current approver ringed. */
export function ApprovalStack({ steps }: { steps: ApprovalStep[] }) {
  if (steps.length === 0) return <span className="text-[12px] text-text-tertiary">—</span>;
  const label = steps.map((s) => `${actorName(s.userId)} · ${s.status === "approved" ? "Approved" : s.status === "pending" ? "Current approver" : "Not yet"}`).join("\n");
  return (
    <Tooltip label={label} title="Approval chain">
      <span className="flex items-center -space-x-1.5" aria-label={`Approval chain: ${label.replaceAll("\n", ", ")}`}>
        {steps.map((s) => (
          <Avatar
            key={s.userId}
            name={actorName(s.userId)}
            className={cn("h-6 w-6 border-2 border-surface-1 text-[10px]", s.status === "waiting" && "opacity-50", s.status === "pending" && "z-10 ring-2 ring-text-primary")}
          />
        ))}
      </span>
    </Tooltip>
  );
}
