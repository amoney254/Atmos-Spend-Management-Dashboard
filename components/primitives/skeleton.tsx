import { Card } from "./card";
import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-md", className)} aria-hidden />;
}

export function SkeletonRows({ rows = 6, density = "comfortable" }: { rows?: number; density?: "compact" | "comfortable" }) {
  return (
    <div className="flex flex-col" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-border px-4" style={{ height: density === "compact" ? 32 : 44 }}>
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
    <div className="grid grid-cols-[repeat(auto-fit,minmax(216px,1fr))] gap-4" role="status" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <Card key={i} className="flex flex-col gap-3 p-5">
          <Skeleton className="h-2.5 w-24" />
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-2.5 w-20" />
        </Card>
      ))}
    </div>
  );
}
