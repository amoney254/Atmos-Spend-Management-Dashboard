import { Figure, type FigureSize } from "./figure";

/** A stat-size <Figure>; kept for existing callers. */
export function KpiNumber({ children, className, size = "stat", exact = false }: { children: string; className?: string; size?: FigureSize; exact?: boolean }) {
  return <Figure value={children} size={size} className={className} exact={exact} />;
}
