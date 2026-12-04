import Link from "next/link";
import { AtmospherePhoto } from "@/components/primitives/empty-state";
import { buttonClass } from "@/components/primitives/button";
import { HOME_HREF } from "@/components/layout/nav-config";

export default function NotFound() {
  return (
    <div className="flex flex-col items-start gap-8 py-10 sm:flex-row sm:items-center">
      <AtmospherePhoto className="h-[18.75rem] w-[15rem] shrink-0 rounded-[var(--radius-card)]" sizes="240px" />
      <div className="flex flex-col items-start gap-3">
        <h1 className="text-[2.75rem] font-medium leading-[1.05] tracking-[-0.03em] text-text-primary">Page not found</h1>
        <p className="text-[0.875rem] text-text-secondary">There is no page at this address.</p>
        <Link href={HOME_HREF} className={buttonClass({ variant: "primary", className: "mt-2" })}>
          Go to Overview
        </Link>
      </div>
    </div>
  );
}
