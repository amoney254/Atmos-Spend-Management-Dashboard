"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Search, ChevronDown } from "lucide-react";
import { markAllRead, markRead, useBellNotifications } from "@/lib/notifications-store";
import { eventById } from "@/lib/config/notification-events";
import { CURRENT_USER_ID } from "@/lib/data/users";
import { formatAgo } from "@/lib/format";
import { toast } from "@/lib/stores/toast-store";

const BTN = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30";

/** The landing page: "/" redirects here and sign out returns here. */
export const HOME_HREF = "/card/transactions";

export function TopBar({ onOpenPalette }: { onOpenPalette: () => void }) {
  const router = useRouter();
  const notifications = useBellNotifications(CURRENT_USER_ID);
  const total = notifications.filter((n) => !n.read).length;
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={onOpenPalette}
        aria-label="Search"
        className={`hidden h-9 w-72 items-center gap-2.5 rounded-lg border border-border-strong bg-surface-1 px-3 text-[13px] text-text-tertiary transition-colors hover:border-text-tertiary md:flex ${BTN}`}
      >
        <Search size={14} />
        <span className="flex-1 text-left">Search…</span>
        <kbd className="rounded border border-border-strong px-1.5 py-0.5 text-[10px]">⌘K</kbd>
      </button>
      <button
        type="button"
        onClick={onOpenPalette}
        aria-label="Search"
        className={`flex h-9 w-9 items-center justify-center rounded-lg border border-border-strong bg-surface-1 text-text-secondary md:hidden ${BTN}`}
      >
        <Search size={15} />
      </button>

      <div className="relative">
        <button
          type="button"
          onClick={() => setBellOpen((o) => !o)}
          aria-label={`Notifications, ${total} unread`}
          aria-expanded={bellOpen}
          className={`relative flex h-9 w-9 items-center justify-center rounded-lg border border-border-strong bg-surface-1 text-text-secondary transition-colors hover:border-text-tertiary hover:text-text-primary ${BTN}`}
        >
          <Bell size={15} />
          {total > 0 && (
            <span className="absolute -right-1 -top-1 flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-negative px-1 text-[10px] font-medium tabular-nums text-white">{total}</span>
          )}
        </button>

        {bellOpen && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setBellOpen(false)} />
            <div className="absolute right-0 top-11 z-40 w-96 overflow-hidden rounded-lg border border-border-strong bg-surface-elevated py-1 shadow-xl">
              <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
                <p className="text-[13px] text-text-primary">Notifications</p>
                <button type="button" onClick={markAllRead} disabled={total === 0} className="text-[12px] text-text-secondary hover:text-text-primary disabled:opacity-50">
                  Mark all as read
                </button>
              </div>
              <ul className="max-h-[420px] overflow-y-auto" aria-label="Notifications">
                {notifications.map((n) => (
                  <li key={n.id} data-testid="bell-row" data-event={n.eventId}>
                    <Link
                      href={n.href}
                      onClick={() => {
                        markRead(n.id);
                        setBellOpen(false);
                      }}
                      className="flex gap-2.5 px-3 py-2.5 text-left text-[13px] hover:bg-surface-2"
                    >
                      <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-negative"}`} aria-label={n.read ? undefined : "Unread"} />
                      <span className="min-w-0">
                        <span className="block text-text-primary">{eventById(n.eventId).label.replace(/\s*\{threshold\}/, "")}</span>
                        <span className="block truncate text-[12px] text-text-secondary">{n.fact}</span>
                        <span className="block text-[11px] text-text-tertiary">{formatAgo(n.at)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
                {notifications.length === 0 && <li className="px-3 py-6 text-center text-[13px] text-text-tertiary">No notifications.</li>}
              </ul>
              <div className="border-t border-border px-3 py-2">
                <Link href="/settings?tab=notifications" onClick={() => setBellOpen(false)} className="text-[12px] text-text-secondary hover:text-text-primary">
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
          aria-label="Account menu for Amanda Yeung"
          className={`flex h-9 items-center gap-2 rounded-lg border border-border-strong bg-surface-1 px-2 pr-2.5 transition-colors hover:border-text-tertiary ${BTN}`}
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-2 text-[11px] font-medium text-text-primary">AY</span>
          <span className="hidden text-[13px] text-text-secondary sm:inline">Amanda Yeung</span>
          <ChevronDown size={12} className="text-text-tertiary" />
        </button>

        {avatarOpen && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setAvatarOpen(false)} />
            <div className="absolute right-0 top-11 z-40 w-64 overflow-hidden rounded-lg border border-border-strong bg-surface-elevated py-1 shadow-xl">
              <div className="border-b border-border px-3 py-2.5">
                <p className="text-[13px] text-text-primary">Amanda Yeung</p>
                <p className="text-[12px] text-text-tertiary">Regional Controller · Hotelify Group</p>
              </div>
              <Link
                href="/settings"
                onClick={() => setAvatarOpen(false)}
                className="block w-full px-3 py-2 text-left text-[13px] text-text-secondary hover:bg-surface-2 hover:text-text-primary"
              >
                Account settings
              </Link>
              <button
                type="button"
                onClick={() => {
                  setAvatarOpen(false);
                  toast("Signed out. This demo keeps you signed in.");
                  router.push(HOME_HREF);
                }}
                className="w-full px-3 py-2 text-left text-[13px] text-text-secondary hover:bg-surface-2 hover:text-text-primary"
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
