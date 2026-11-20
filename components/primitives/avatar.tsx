import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function initialsOf(name: string): string {
  const parts = name.replace(/[^A-Za-z\s]/g, " ").split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Soft tints, chosen by a hash of the name so the same name always gets the same tint. */
export const AVATAR_TINTS = [
  { bg: "#F8E3D9", fg: "#B4522B" }, // peach
  { bg: "#ECE9F8", fg: "#5E52A8" }, // lavender
  { bg: "#EEEDEA", fg: "#3A3A3C" }, // stone
  { bg: "#E5EFE6", fg: "#2F6B3E" }, // sage
] as const;

export function tintFor(name: string): (typeof AVATAR_TINTS)[number] {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_TINTS[h % AVATAR_TINTS.length];
}

const SIZE = { xs: "h-6 w-6 text-[max(11px,0.625rem)]", sm: "h-7 w-7 text-[max(11px,0.6875rem)]", md: "h-8 w-8 text-[max(11px,0.75rem)]", lg: "h-10 w-10 text-[0.875rem]", xl: "h-14 w-14 text-[1.125rem]" } as const;

/** 32px circle with initials (or an icon), tinted by name. Used for vendors, merchants, cardholders and properties. */
export function Avatar({
  name,
  initials,
  icon: Icon,
  className,
  title,
  size = "md",
}: {
  name: string;
  initials?: string;
  icon?: LucideIcon;
  className?: string;
  title?: string;
  size?: keyof typeof SIZE;
}) {
  const tint = tintFor(name);
  return (
    <span
      title={title}
      aria-hidden={title ? undefined : true}
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-medium", SIZE[size], className)}
      style={{ backgroundColor: tint.bg, color: tint.fg }}
    >
      {Icon ? <Icon size={size === "xl" ? "1.25rem" : size === "lg" ? "1rem" : "0.875rem"} strokeWidth={1.75} /> : (initials ?? initialsOf(name))}
    </span>
  );
}
