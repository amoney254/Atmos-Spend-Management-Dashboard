"use client";

import { cn } from "@/lib/utils";
import { useQueryState } from "@/hooks/use-query-state";
import { useCurrentUser } from "@/components/data/viewer-context";
import type { User } from "@/lib/types";
import { MyNotifications } from "./my-notifications";
import { CompanyDefaults } from "./company-defaults";

export function canEditCompanyDefaults(user: Pick<User, "role">): boolean {
  return user.role === "Admin" || user.role === "CFO";
}

/** Settings › Notifications: "My notifications", and "Company defaults" for Admin and CFO. */
export function NotificationsPanel({ user: userProp }: { user?: User }) {
  const me = useCurrentUser();
  const user = userProp ?? me;
  const admin = canEditCompanyDefaults(user);
  const [view, setView] = useQueryState<"mine" | "company">("view", "mine", ["mine", "company"]);
  const shown = admin ? view : "mine";
  return (
    <div className="flex flex-col gap-6">
      {admin && (
        <div role="radiogroup" aria-label="Notification settings" className="flex self-start rounded-lg border border-border-strong p-0.5">
          {(["mine", "company"] as const).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={shown === v} onClick={() => setView(v)} className={cn("rounded-md px-3 py-1 text-[max(11px,0.75rem)]", shown === v ? "bg-text-primary text-white" : "text-text-secondary hover:text-text-primary")}>
              {v === "mine" ? "My notifications" : "Company defaults"}
            </button>
          ))}
        </div>
      )}
      {shown === "company" ? <CompanyDefaults /> : <MyNotifications user={user} />}
    </div>
  );
}
