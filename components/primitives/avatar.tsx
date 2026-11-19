import { cn } from "@/lib/utils";

export function initialsOf(name: string): string {
  const parts = name.replace(/[^A-Za-z\s]/g, " ").split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Avatar({ name, initials, className, title }: { name: string; initials?: string; className?: string; title?: string }) {
  return (
    <span
      title={title}
      aria-hidden={title ? undefined : true}
      className={cn(
        "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[11px] font-medium text-text-secondary",
        className
      )}
    >
      {initials ?? initialsOf(name)}
    </span>
  );
}
