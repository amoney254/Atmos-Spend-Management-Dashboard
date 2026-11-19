import { Figure, type FigureSize } from "./figure";

/** A stat-size <Figure>; kept for existing callers. */
export function KpiNumber({ children, className, size = "stat" }: { children: string; className?: string; size?: FigureSize }) {
  return <Figure value={children} size={size} className={className} />;
}
