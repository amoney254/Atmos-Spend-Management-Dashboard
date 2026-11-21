import { cn } from "@/lib/utils";
import { completionColor } from "@/lib/chart-colors";

/**
 * Approval progress: 4–5 short segments. Done segments take the completion
 * gradient's color for how far the chain has got (amber early, green when
 * fully approved); pending segments stay track grey. They grow in from the
 * left on mount.
 */
export function ApprovalDashes({ done, total, className, label, decorative = false }: { done: number; total: number; current?: boolean; className?: string; label?: string; /** Hidden from screen readers when the surrounding element already says it. */ decorative?: boolean }) {
  const color = completionColor(total > 0 ? done / total : 0);
  return (
    <span
      className={cn("inline-flex items-center gap-[0.1875rem]", className)}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : (label ?? `${done} of ${total} approvals`)}
      data-progress={total > 0 ? done / total : 0}
    >
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={cn("h-1 w-3.5 rounded-[0.125rem]", i < done ? "dash-in" : "bg-track")} style={i < done ? { backgroundColor: color, ["--i" as string]: i } : undefined} />
      ))}
    </span>
  );
}
