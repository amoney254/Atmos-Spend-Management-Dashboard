import type { LucideIcon } from "lucide-react";
import { Card } from "./card";
import { cn } from "@/lib/utils";

/** A quiet plain block beside one short factual line: empty states, all-clear and not-found. */
export function AtmospherePhoto({ className }: { className?: string; sizes?: string }) {
  return <span className={cn("block rounded-[1rem] bg-surface-2", className)} aria-hidden />;
}

export function EmptyState({
  icon: _icon, // eslint-disable-line @typescript-eslint/no-unused-vars -- kept for callers; no icon is drawn
  title,
  description,
  action,
  bare = false,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  /** Renders without the Card wrapper (and without the photo), for use inside an existing card. */
  bare?: boolean;
  className?: string;
}) {
  if (bare) {
    return (
      <div className={cn("flex flex-col items-center justify-center gap-2 px-6 py-12 text-center", className)}>
        <p className="text-[0.8125rem] font-normal text-text-primary">{title}</p>
        {description && <p className="max-w-sm text-[0.8125rem] text-text-secondary">{description}</p>}
        {action && <div className="mt-2">{action}</div>}
      </div>
    );
  }
  return (
    <Card className={cn("flex items-center gap-6 p-4", className)}>
      <AtmospherePhoto className="h-[9.375rem] w-[7.5rem] shrink-0" />
      <div className="flex min-w-0 flex-col items-start gap-1.5 py-2 pr-4">
        <p className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">{title}</p>
        {description && <p className="text-[0.8125rem] text-text-secondary">{description}</p>}
        {action && <div className="mt-3">{action}</div>}
      </div>
    </Card>
  );
}
