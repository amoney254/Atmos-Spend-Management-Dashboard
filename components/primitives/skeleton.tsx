import { Card } from "./card";
import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-full", className)} aria-hidden />;
}

export function SkeletonRows({ rows = 6, density = "comfortable" }: { rows?: number; density?: "compact" | "comfortable" }) {
  return (
    <div className="flex flex-col" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-border px-4 last:border-b-0" style={{ height: density === "compact" ? 34 : 44 }}>
          {density !== "compact" && <Skeleton className="h-8 w-8 shrink-0" />}
          <Skeleton className="h-3 w-1/4" />
          <Skeleton className="h-3 w-1/6" />
          <Skeleton className="h-3 w-1/6" />
          <Skeleton className="ml-auto h-3 w-20" />
        </div>
      ))}
    </div>
  );
}

/** Matches the summary strip: one surface, cells split by hairlines. */
export function SkeletonTiles({ count = 4 }: { count?: number }) {
  return (
    <Card className="grid grid-cols-1 overflow-hidden p-0 sm:grid-cols-2 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none" role="status" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`flex flex-col gap-2 px-5 py-4 ${i ? "lg:border-l lg:border-border" : ""}`}>
          <Skeleton className="h-3 w-24" />
          <Skeleton className={i ? "h-6 w-24" : "h-7 w-32"} />
          <Skeleton className="h-3 w-20" />
        </div>
      ))}
    </Card>
  );
}
