import type { LucideIcon } from "lucide-react";
import { Card } from "./card";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon,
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
  /** Renders without the Card wrapper, for use inside an existing card. */
  bare?: boolean;
  className?: string;
}) {
  const body = (
    <div className={cn("flex flex-col items-center justify-center gap-2 px-6 py-12 text-center", className)}>
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-2 text-text-tertiary">
        <Icon size={15} strokeWidth={2} />
      </span>
      <p className="text-[13px] font-medium text-text-primary">{title}</p>
      {description && <p className="text-[12px] text-text-secondary">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
  return bare ? body : <Card className="p-0">{body}</Card>;
}
