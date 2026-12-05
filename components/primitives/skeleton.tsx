import { Card } from "./card";
import { cn } from "@/lib/utils";

export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <div className={cn("skeleton rounded-full", className)} style={style} aria-hidden />;
}

export function SkeletonRows({ rows = 6, density = "comfortable" }: { rows?: number; density?: "compact" | "comfortable" }) {
  return (
    <div className="flex flex-col" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-border px-4 last:border-b-0" style={{ height: density === "compact" ? 40 : 56 }}>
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

export function SkeletonTiles({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(13.5rem,1fr))] gap-4" role="status" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <Card key={i} className="flex flex-col gap-3 p-6">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-1 h-8 w-36 rounded-[0.625rem]" />
          <Skeleton className="h-3 w-20" />
        </Card>
      ))}
    </div>
  );
}
