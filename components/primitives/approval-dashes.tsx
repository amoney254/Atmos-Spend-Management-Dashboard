import { cn } from "@/lib/utils";

/** Approval progress: short dashes, ink for done, orange for the current step, track for pending. */
export function ApprovalDashes({ done, total, current = true, className, label }: { done: number; total: number; current?: boolean; className?: string; label?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-[3px]", className)} role="img" aria-label={label ?? `${done} of ${total} approvals`}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={cn("h-1 w-3.5 rounded-[2px]", i < done ? "bg-text-primary" : i === done && current ? "bg-accent" : "bg-track")} />
      ))}
    </span>
  );
}
