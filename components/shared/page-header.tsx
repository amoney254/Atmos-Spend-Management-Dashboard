import Link from "next/link";
import { ChevronLeft } from "lucide-react";

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-[12px] text-text-tertiary hover:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
      <ChevronLeft size={12} />
      {label}
    </Link>
  );
}

export function PageHeader({
  title,
  subtitle,
  right,
  back,
  status,
  leading,
}: {
  title: string;
  subtitle?: React.ReactNode;
  right?: React.ReactNode;
  back?: { href: string; label: string };
  status?: React.ReactNode;
  leading?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      {back && <BackLink {...back} />}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          {leading}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-[32px] font-medium leading-tight text-text-primary">{title}</h1>
              {status}
            </div>
            {subtitle && <p className="mt-1.5 text-[14px] text-text-secondary">{subtitle}</p>}
          </div>
        </div>
        {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
      </div>
    </div>
  );
}

export function PageBody({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-6 pt-2">{children}</div>;
}

/** Card header block for table sections: h2 + description, "px-5 pt-5". */
export function SectionHeader({ title, description, right }: { title: string; description?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
      <div>
        <h2 className="text-[13px] font-medium text-text-primary">{title}</h2>
        {description && <p className="mt-0.5 text-[12px] text-text-tertiary">{description}</p>}
      </div>
      {right}
    </div>
  );
}
