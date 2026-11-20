import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { TODAY } from "@/lib/seed/now";
import { parseISODate } from "@/lib/dates";

const EYEBROW = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(parseISODate(TODAY));

/** "Monday, October 19": the data date (SEED_NOW), never the viewer's clock. */
export function todayEyebrow(): string {
  return EYEBROW;
}

/** Detail pages: a small back capsule with a chevron ("‹ Bills for Approval"). */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="press inline-flex h-7 items-center gap-1 self-start rounded-full bg-surface-1 pl-2 pr-3 text-[max(11px,0.75rem)] font-medium text-text-secondary shadow-[0_0_0_1px_var(--color-border)] hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
    >
      <ChevronLeft size="0.875rem" />
      {label}
    </Link>
  );
}

/**
 * Page header: a grey date eyebrow, the 44px title, and a one-line grey fact.
 * On the right: the in-page segmented control, scope and date capsules, and
 * the primary action.
 */
export function PageHeader({
  title,
  subtitle,
  right,
  back,
  status,
  leading,
  eyebrow,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  right?: React.ReactNode;
  back?: { href: string; label: string };
  status?: React.ReactNode;
  leading?: React.ReactNode;
  /** Defaults to today's date; pass null to hide. */
  eyebrow?: React.ReactNode | null;
}) {
  return (
    <div className="flex flex-col gap-4">
      {back && <BackLink {...back} />}
      {/* A grid with fixed line heights, so the header's height is the shared
          --page-header-h. On short windows the eyebrow and subtitle move onto
          the pickers' row (see .page-header in globals.css). */}
      <div className="page-header" data-has-subtitle={subtitle ? "" : undefined}>
        <div className="page-header-title flex min-w-0 items-start gap-4">
          {leading}
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <h1 className="page-title font-medium tracking-[-0.03em] text-text-primary">{title}</h1>
            {status}
          </div>
        </div>
        <div className="page-header-meta">
          {eyebrow !== null && <p className="page-eyebrow text-[0.8125rem] leading-5 text-text-tertiary">{eyebrow ?? EYEBROW}</p>}
          {subtitle && <p className="page-subtitle text-[0.875rem] leading-5 text-text-secondary">{subtitle}</p>}
        </div>
        {right && <div className="page-header-right flex flex-wrap items-center gap-2">{right}</div>}
      </div>
    </div>
  );
}

export function PageBody({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-4 pt-4">{children}</div>;
}

/**
 * Card header for table sections: title with a grey inline count or amount
 * ("Overdue  61 invoices · $260.4k"), and a control on the right.
 */
export function SectionHeader({ title, description, right }: { title: string; description?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-6 pb-2 pt-6">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">{title}</h2>
        {description && <p className="text-[0.8125rem] text-text-tertiary">{description}</p>}
      </div>
      {right}
    </div>
  );
}
