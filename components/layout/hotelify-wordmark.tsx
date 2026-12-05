import { cn } from "@/lib/utils";

export function HotelifyWordmark({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span className="h-3 w-3 shrink-0 rounded-[0.1875rem]" style={{ backgroundColor: "var(--color-hotelify)" }} />
      <span className="text-[1.0625rem] font-semibold tracking-tight text-text-primary">Hotelify</span>
    </div>
  );
}
