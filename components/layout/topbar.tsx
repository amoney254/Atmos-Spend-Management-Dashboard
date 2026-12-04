"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Search } from "lucide-react";
import { markAllRead, markRead, useBellNotifications } from "@/lib/notifications-store";
import { eventById } from "@/lib/config/notification-events";
import { formatAgo } from "@/lib/format";
import { toast } from "@/lib/stores/toast-store";
import { Avatar } from "@/components/primitives/avatar";
import { cn } from "@/lib/utils";
import { ACCOUNT_NAV, HOME_HREF } from "./nav-config";
import { useCurrentUser, useViewer } from "@/components/data/viewer-context";
import { AUTH_REQUIRED } from "@/lib/env";
import { signOutAction } from "@/lib/auth/actions";

export { HOME_HREF };

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30";
const MENU = "absolute right-0 top-[calc(100%+0.5rem)] z-40 animate-drop-in overflow-hidden rounded-[var(--radius-card)] bg-surface-elevated shadow-pop";
const ICON_BUTTON = "press flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] text-text-secondary transition-colors hover:bg-surface-2 hover:text-text-primary";
const MENU_ROW = "flex w-full items-center gap-2.5 rounded-[0.25rem] px-3 py-2 text-left text-[0.8125rem] text-text-secondary transition-colors hover:bg-surface-2 hover:text-text-primary";

export function TopBar({ onOpenPalette }: { onOpenPalette: () => void }) {
  const router = useRouter();
  const viewer = useViewer();
  const current = useCurrentUser();
  const me = { name: viewer.name, subtitle: `${viewer.title || viewer.role} · ${viewer.companyName}` };
  const notifications = useBellNotifications(current.id);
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
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={onOpenPalette}
        aria-label="Search"
        title="Search (⌘K)"
        className={cn(ICON_BUTTON, FOCUS)}
      >
        <Search size="0.9375rem" />
      </button>

      <div className="relative">
        <button
          type="button"
          onClick={() => setBellOpen((o) => !o)}
          aria-label={`Notifications, ${total} unread`}
          aria-expanded={bellOpen}
          className={cn(ICON_BUTTON, "relative", FOCUS)}
        >
          <Bell size="0.9375rem" />
          {total > 0 && (
            <span
              key={pop}
              className="absolute right-[0.3125rem] top-[0.3125rem] h-1.5 w-1.5 rounded-full bg-accent ring-2 ring-bg"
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
                <p className="text-[0.9375rem] font-semibold tracking-[-0.01em] text-text-primary">Notifications</p>
                <button type="button" onClick={markAllRead} disabled={total === 0} className="press rounded-full px-2.5 py-1 text-[max(11px,0.75rem)] text-text-secondary hover:bg-surface-2 hover:text-text-primary disabled:opacity-50">
                  Mark all as read
                </button>
              </div>
              <ul className="max-h-[26.25rem] overflow-y-auto px-1.5" aria-label="Notifications">
                {notifications.map((n) => (
                  <li key={n.id} data-testid="bell-row" data-event={n.eventId}>
                    <Link
                      href={n.href}
                      onClick={() => {
                        markRead(n.id);
                        setBellOpen(false);
                      }}
                      className="flex gap-3 rounded-[0.75rem] px-2.5 py-2.5 text-left text-[0.8125rem] transition-colors hover:bg-surface-2"
                    >
                      <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-accent")} aria-label={n.read ? undefined : "Unread"} />
                      <span className="min-w-0">
                        <span className="block font-medium text-text-primary">{eventById(n.eventId).label.replace(/\s*\{threshold\}/, "")}</span>
                        <span className="block truncate text-[max(11px,0.75rem)] text-text-secondary">{n.fact}</span>
                        <span className="block text-[max(11px,0.75rem)] text-text-tertiary">{formatAgo(n.at)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
                {notifications.length === 0 && <li className="px-3 py-6 text-center text-[0.8125rem] text-text-tertiary">No notifications.</li>}
              </ul>
              <div className="mt-1 border-t border-border px-4 py-2.5">
                <Link href="/settings?tab=notifications" onClick={() => setBellOpen(false)} className="text-[max(11px,0.75rem)] text-text-secondary hover:text-text-primary">
                  Notification settings
                </Link>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="relative">
        <button
          type="button"
          onClick={() => setAvatarOpen((o) => !o)}
          aria-expanded={avatarOpen}
          aria-haspopup="menu"
          aria-label={`Account menu for ${me.name}`}
          className={cn("flex h-8 w-8 items-center justify-center rounded-full", FOCUS)}
        >
          <Avatar name={current.name} size="sm" />
        </button>

        {avatarOpen && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setAvatarOpen(false)} />
            <div className={cn(MENU, "w-64 p-1.5")} role="menu">
              <div className="flex items-center gap-3 px-3 pb-3 pt-2.5">
                <Avatar name={me.name} size="lg" />
                <div className="min-w-0">
                  <p className="truncate text-[0.875rem] font-medium text-text-primary">{me.name}</p>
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
    </div>
  );
}
