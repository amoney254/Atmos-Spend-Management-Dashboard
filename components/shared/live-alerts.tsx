"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Bell, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { demoNowISO } from "@/lib/demo-clock";
import { formatCurrency } from "@/lib/format";
import { propertyName } from "@/lib/data/properties";
import { sentByText } from "@/lib/notifications-store";
import { useCurrentUser } from "@/components/data/viewer-context";
import { useBills, useVendors } from "@/lib/stores/billpay-store";
import { useCardTxns } from "@/lib/stores/card-store";
import { useCardBalance } from "@/lib/stores/derived";
import { dismissAlert, raiseAlert, useLiveAlerts, useLiveAlertsEnabled, type LiveAlert } from "@/lib/stores/live-alerts-store";
import type { PropertyCode } from "@/lib/types";

const FIRST_AFTER_MS = 15_000;
const EVERY_MS = 45_000;

const usd = (n: number) => formatCurrency(n, { cents: true });
const short = (n: number) => formatCurrency(n, { compact: true }).replace(/K$/, "k");
const pick = <T,>(xs: T[], n: number): T | undefined => (xs.length ? xs[n % xs.length] : undefined);

/** Raises a simulated real-time alert every so often, and shows each one top-right. */
export function LiveAlerts() {
  const enabled = useLiveAlertsEnabled();
  const alerts = useLiveAlerts();
  const me = useCurrentUser();
  const bills = useBills();
  const vendors = useVendors();
  const txns = useCardTxns();
  const card = useCardBalance();
  const data = useRef({ bills, vendors, txns, card, userId: me.id });
  data.current = { bills, vendors, txns, card, userId: me.id };
  const step = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    function fire() {
      if (document.visibilityState !== "visible") return;
      const n = step.current++;
      const d = data.current;
      const kind = n % 4;
      const at = demoNowISO();
      if (kind === 0) {
        const big = d.txns.filter((t) => t.amount >= 2_500 && t.status !== "declined" && t.propertyCode !== "GROUP");
        const t = pick(big, n * 7 + 3);
        if (!t) return;
        raiseAlert({ eventId: "card-large", title: "Large card charge", fact: `${t.merchant} · ${usd(t.amount)} · ${propertyName(t.propertyCode)}`, message: `${t.cardholderName} charged ${usd(t.amount)} at ${t.merchant}.`, href: `/card/transactions?txn=${t.id}`, tone: "info" }, t.propertyCode as PropertyCode, at);
      } else if (kind === 1) {
        const waiting = d.bills.filter((b) => b.status === "needs-approval" && b.approvals.some((s) => s.userId === d.userId));
        const b = pick(waiting, n * 5 + 1);
        if (!b) return;
        const v = d.vendors.find((x) => x.id === b.vendorId)?.name ?? "Vendor";
        raiseAlert({ eventId: "bill-approval", title: "Invoice needs your approval", fact: `${v} ${b.invoiceNumber} · ${usd(b.total)}${b.propertyCode ? ` · ${propertyName(b.propertyCode)}` : ""}`, message: `${v} ${b.invoiceNumber} for ${usd(b.total)} is waiting for your approval.`, href: `/billpay/bills/${b.id}`, tone: "info" }, b.propertyCode ?? null, at);
      } else if (kind === 2) {
        const p = [...d.card.byProperty].filter((x) => x.owner !== "GROUP" && x.limit > 0).sort((a, b) => b.used / b.limit - a.used / a.limit)[n % 3];
        if (!p) return;
        const pct = Math.round((p.used / p.limit) * 100);
        raiseAlert({ eventId: "sub-limit", title: "Property card use is climbing", fact: `${p.name} · ${pct}% of its ${short(p.limit)} card sub-limit`, message: `${p.name} has used ${short(p.used)} of its ${short(p.limit)} card sub-limit.`, href: "/card/cards", tone: "warn" }, p.owner as PropertyCode, at);
      } else {
        const out = d.txns.filter((t) => t.flagged && t.propertyCode !== "GROUP");
        const t = pick(out, n);
        if (!t) return;
        raiseAlert({ eventId: "policy-outside", title: "Charge outside policy", fact: `${t.merchant} · ${usd(t.amount)} · ${propertyName(t.propertyCode)}`, message: `${t.merchant}, ${usd(t.amount)}: ${t.flagReason ?? "outside card policy"}.`, href: `/card/transactions?txn=${t.id}`, tone: "warn" }, t.propertyCode as PropertyCode, at);
      }
    }
    const first = setTimeout(fire, FIRST_AFTER_MS);
    const every = setInterval(fire, EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [enabled]);

  return (
    <div className="pointer-events-none fixed right-4 top-[4.5rem] z-[58] flex w-[min(17.5rem,calc(100vw-2rem))] flex-col gap-1.5" aria-live="polite">
      {alerts.map((a) => (
        <AlertCard key={a.id} a={a} sentBy={sentByText(me.id, a.eventId)} />
      ))}
    </div>
  );
}

function AlertCard({ a, sentBy }: { a: LiveAlert; sentBy: string }) {
  const Icon = a.tone === "warn" ? AlertTriangle : Bell;
  // Slides in from the right edge (appearance-styles); on dismiss it slides
  // back out first, then leaves the list.
  const [leaving, setLeaving] = useState(false);
  const dismiss = () => {
    if (leaving) return;
    setLeaving(true);
    setTimeout(() => dismissAlert(a.id), 260);
  };
  // Alerts close on their own after 9s (live-alerts-store): slide out just before.
  useEffect(() => {
    const t = setTimeout(() => setLeaving(true), 9000 - 280);
    return () => clearTimeout(t);
  }, []);
  return (
    <div role="status" data-leaving={leaving ? "" : undefined} className="live-alert pointer-events-auto flex items-start gap-2.5 rounded-[0.875rem] bg-surface-elevated py-2.5 pl-2.5 pr-2 shadow-pop">
      <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full", a.tone === "warn" ? "bg-accent-tint text-accent-ink" : "bg-surface-2 text-text-primary")} aria-hidden>
        <Icon size="0.75rem" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[max(11px,0.75rem)] font-semibold leading-tight text-text-primary">{a.title}</p>
        <p className="mt-0.5 truncate text-[max(11px,0.75rem)] text-text-secondary">{a.fact}</p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <Link href={a.href} onClick={() => dismissAlert(a.id)} className="text-[max(11px,0.75rem)] font-normal text-text-primary underline underline-offset-2">
            View
          </Link>
          {sentBy && <span className="truncate text-[max(11px,0.75rem)] text-text-tertiary">{sentBy}</span>}
        </div>
      </div>
      <button type="button" onClick={dismiss} aria-label="Dismiss" className="-mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-text-tertiary hover:bg-surface-2">
        <X size="0.75rem" />
      </button>
    </div>
  );
}
