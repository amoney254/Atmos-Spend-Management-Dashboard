"use client";

import { isLaunchHref } from "@/lib/launch-scope";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Search } from "lucide-react";
import { markAllRead, markRead, useBellNotifications } from "@/lib/notifications-store";
import { setLiveAlertsEnabled, useLiveAlertsEnabled } from "@/lib/stores/live-alerts-store";
import { eventById } from "@/lib/config/notification-events";
import { formatAgo } from "@/lib/format";
import { toast } from "@/lib/stores/toast-store";
import { Avatar } from "@/components/primitives/avatar";
import { cn } from "@/lib/utils";
import { ACCOUNT_NAV, HOME_HREF } from "./nav-config";
import { useCurrentUser, useViewer } from "@/components/data/viewer-context";
import { useUsers } from "@/lib/stores/billpay-store";
import { AUTH_REQUIRED } from "@/lib/env";
import { signOutAction } from "@/lib/auth/actions";

export { HOME_HREF };

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30";
const MENU = "absolute right-0 top-[calc(100%+0.5rem)] z-40 animate-drop-in overflow-hidden rounded-[1.125rem] bg-surface-elevated shadow-pop";
const MENU_ROW = "flex w-full items-center gap-2.5 rounded-[0.625rem] px-3 py-2 text-left text-[0.8125rem] text-text-secondary transition-colors hover:bg-surface-2 hover:text-text-primary";

export function TopBar({ onOpenPalette }: { onOpenPalette: () => void }) {
  const router = useRouter();
  const viewer = useViewer();
  const current = useCurrentUser();
  const users = useUsers();
  const me = { name: viewer.name, subtitle: `${viewer.title || viewer.role} · ${viewer.companyName}` };
  /** Three overlapping team avatars, with the signed-in user in front. */
  const STACK = [current, ...users.filter((u) => u.id !== current.id && u.status === "active").slice(0, 2)];
  const notifications = useBellNotifications(current.id);
  const liveOn = useLiveAlertsEnabled();
  const total = notifications.filter((n) => !n.read).length;
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);

  // Pop the bell's dot once when a new unread notification arrives (not on first render).
  const prevTotal = useRef(total);
  const [pop, setPop] = useState(0);
  useEffect(() => {
    if (total > prevTotal.current) setPop((p) => p + 1);
    prevTotal.current = total;
  }, [total]);

  return (
    <div className="flex items-center gap-2.5">
      <button
        type="button"
        onClick={onOpenPalette}
        aria-label="Search"
        className={cn("info-surface press hidden h-9 items-center gap-2 rounded-full bg-surface-1 pl-3.5 pr-1.5 text-[0.8125rem] text-text-tertiary shadow-[0_0_0_1px_var(--color-border)] hover:text-text-secondary xl:flex", FOCUS)}
      >
        <Search size="0.875rem" />
        <span className="pr-6">Search</span>
        <kbd className="rounded-full bg-surface-2 px-2 py-0.5 font-sans text-[max(11px,0.75rem)] text-text-tertiary">⌘K</kbd>
      </button>
      <button
        type="button"
        onClick={onOpenPalette}
        aria-label="Search"
        className={cn("info-surface press flex h-9 w-9 items-center justify-center rounded-full bg-surface-1 text-text-secondary shadow-[0_0_0_1px_var(--color-border)] hover:text-text-primary xl:hidden", FOCUS)}
      >
        <Search size="0.9375rem" />
      </button>

      <div className="relative">
        <button
          type="button"
          onClick={() => setAvatarOpen((o) => !o)}
          aria-expanded={avatarOpen}
          aria-haspopup="menu"
          aria-label={`Account menu for ${me.name}`}
          className={cn("avatar-stack flex h-9 items-center rounded-full px-0.5", FOCUS)}
        >
          {STACK.map((u, i) => (
            <span key={u.id} className="rounded-full ring-2 ring-bg" style={{ marginLeft: i === 0 ? 0 : "-0.3125rem", zIndex: i + 1 }}>
              <Avatar name={u.name} size="md" />
            </span>
          ))}
        </button>

        {avatarOpen && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setAvatarOpen(false)} />
            <div className={cn(MENU, "w-64 p-1.5")} role="menu">
              <div className="flex items-center gap-3 px-3 pb-3 pt-2.5">
                <Avatar name={me.name} size="lg" />
                <div className="min-w-0">
                  <p className="truncate text-[0.8125rem] font-normal text-text-primary">{me.name}</p>
                  <p className="truncate text-[max(11px,0.75rem)] text-text-tertiary">{me.subtitle}</p>
                </div>
              </div>
              <div className="mx-1.5 mb-1.5 h-px bg-border" />
              {ACCOUNT_NAV.map(({ label, href, icon: Icon }) => (
                <Link key={href} role="menuitem" href={href} onClick={() => setAvatarOpen(false)} className={MENU_ROW}>
                  <Icon size="0.875rem" className="text-text-tertiary" />
                  {label}
                </Link>
              ))}
              <div className="mx-1.5 my-1.5 h-px bg-border" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAvatarOpen(false);
                  if (AUTH_REQUIRED) {
                    void signOutAction();
                    return;
                  }
                  toast("Signed out. This demo keeps you signed in.");
                  router.push(HOME_HREF);
                }}
                className={MENU_ROW}
              >
                Sign out
              </button>
            </div>
          </>
        )}
      </div>

      <div className="relative">
        <button
          type="button"
          onClick={() => setBellOpen((o) => !o)}
          aria-label={`Notifications, ${total} unread`}
          aria-expanded={bellOpen}
          className={cn("info-surface press relative flex h-9 w-9 items-center justify-center rounded-full bg-surface-1 text-text-secondary shadow-[0_0_0_1px_var(--color-border)] hover:text-text-primary", FOCUS)}
        >
          <Bell size="0.9375rem" />
          {total > 0 && (
            <span
              key={pop}
              className="absolute right-[0.4375rem] top-[0.4375rem] h-2 w-2 rounded-full bg-accent ring-2 ring-surface-1"
              style={pop ? { animation: "dot-pop 360ms var(--ease-out)" } : undefined}
              aria-hidden
            />
          )}
        </button>

        {bellOpen && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setBellOpen(false)} />
            <div className={cn(MENU, "w-[25rem] max-w-[calc(100vw-2rem)]")}>
              <div className="flex items-center justify-between px-4 pb-2 pt-3.5">
                <p className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">Notifications</p>
                <button type="button" onClick={markAllRead} disabled={total === 0} className="press rounded-full px-2.5 py-1 text-[max(11px,0.75rem)] text-text-secondary hover:bg-surface-2 hover:text-text-primary disabled:opacity-50">
                  Mark all as read
                </button>
              </div>
              <ul className="max-h-[26.25rem] overflow-y-auto px-1.5" aria-label="Notifications">
                {notifications.map((n) => (
                  <li key={n.id} data-testid="bell-row" data-event={n.eventId}>
                    <Link
                      href={isLaunchHref(n.href) ? n.href : "/overview"}
                      onClick={() => {
                        markRead(n.id);
                        setBellOpen(false);
                      }}
                      className="flex gap-3 rounded-[0.75rem] px-2.5 py-2.5 text-left text-[0.8125rem] transition-colors hover:bg-surface-2"
                    >
                      <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-accent")} aria-label={n.read ? undefined : "Unread"} />
                      <span className="min-w-0">
                        <span className="block font-normal text-text-primary">{eventById(n.eventId).label.replace(/\s*\{threshold\}/, "")}</span>
                        <span className="block truncate text-[max(11px,0.75rem)] text-text-secondary">{n.fact}</span>
                        <span className="block text-[max(11px,0.75rem)] text-text-tertiary">{formatAgo(n.at)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
                {notifications.length === 0 && <li className="px-3 py-6 text-center text-[0.8125rem] text-text-tertiary">No notifications.</li>}
              </ul>
              <div className="mt-1 flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
                <Link href="/settings?tab=notifications" onClick={() => setBellOpen(false)} className="text-[max(11px,0.75rem)] text-text-secondary hover:text-text-primary">
                  Notification settings
                </Link>
                <button type="button" role="switch" aria-checked={liveOn} onClick={() => setLiveAlertsEnabled(!liveOn)} className="flex items-center gap-2 text-[max(11px,0.75rem)] text-text-secondary hover:text-text-primary">
                  Live alerts
                  <span className={cn("relative h-4 w-7 rounded-full transition-colors", liveOn ? "bg-text-primary" : "bg-border-strong")} aria-hidden>
                    <span className={cn("absolute top-0.5 h-3 w-3 rounded-full bg-white transition-transform", liveOn ? "translate-x-3.5" : "translate-x-0.5")} />
                  </span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
