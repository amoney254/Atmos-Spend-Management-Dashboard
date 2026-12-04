import Image from "next/image";
import type { LucideIcon } from "lucide-react";
import { Card } from "./card";
import { cn } from "@/lib/utils";
import { PHOTOS } from "@/lib/photos";

const OLIVE = PHOTOS["olive-light"];

/** The olive-light portrait beside one short factual line: empty states, all-clear and not-found. */
export function AtmospherePhoto({ className, sizes = "160px" }: { className?: string; sizes?: string }) {
  return (
    <span className={cn("relative block overflow-hidden rounded-[var(--radius-tile)]", className)} style={{ backgroundColor: OLIVE.averageColor }} aria-hidden>
      <Image src={OLIVE.src} alt="" fill sizes={sizes} className="object-cover" />
    </span>
  );
}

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
  /** Renders without the Card wrapper (and without the photo), for use inside an existing card. */
  bare?: boolean;
  className?: string;
}) {
  if (bare) {
    return (
      <div className={cn("flex flex-col items-center justify-center gap-2 px-6 py-12 text-center", className)}>
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-2 text-text-tertiary">
          <Icon size="1rem" strokeWidth={1.75} />
        </span>
        <p className="text-[0.875rem] font-medium text-text-primary">{title}</p>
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
        {description && <p className="text-[0.875rem] text-text-secondary">{description}</p>}
        {action && <div className="mt-3">{action}</div>}
      </div>
    </Card>
  );
}
