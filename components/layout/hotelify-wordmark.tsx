import { cn } from "@/lib/utils";

export function HotelifyWordmark({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span className="h-3 w-3 shrink-0 rounded-[0.1875rem]" style={{ backgroundColor: "var(--color-hotelify)" }} />
      <span><span className="block text-[1.125rem] font-semibold leading-5 tracking-tight text-text-primary">Hotelify</span><span className="block text-[0.75rem] leading-4 text-text-secondary">Hotel finance</span></span>
    </div>
  );
}
