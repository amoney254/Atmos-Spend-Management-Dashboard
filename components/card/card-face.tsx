"use client";

import { useRef } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";
import { PHOTOS } from "@/lib/photos";

const FLARE = PHOTOS.flare;
const MAX_TILT = 4;

/**
 * The face of an Atmos card (1.586:1, radius 18). Physical cards wear the
 * flare photo with a small letter-spaced "ΛTMOS" wordmark, the cardholder and
 * the last four. Virtual cards get a frosted face instead: white with a
 * lavender wash and a hairline. No network logos and no spend on the face.
 * The full-size face tilts toward the pointer (max 4°) with a soft sheen.
 */
export function CardFace({ virtual, name, last4, className }: { virtual: boolean; name: string; last4: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--rx", `${(0.5 - y) * 2 * MAX_TILT}deg`);
    el.style.setProperty("--ry", `${(x - 0.5) * 2 * MAX_TILT}deg`);
    el.style.setProperty("--sx", `${x * 100}%`);
    el.style.setProperty("--sy", `${y * 100}%`);
    el.style.setProperty("--sheen", "1");
  }
  function onLeave() {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--sheen", "0");
  }

  return (
    <div className={cn("card-face-wrap shrink-0", className)} style={{ perspective: 900 }}>
      <div
        ref={ref}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        role="img"
        aria-label={`${virtual ? "Virtual" : "Physical"} card ending ${last4}, ${name}`}
        className={cn(
          "card-face relative flex aspect-[1.586/1] w-full flex-col justify-between overflow-hidden rounded-[18px] p-5",
          virtual ? "bg-surface-1 text-text-primary shadow-[inset_0_0_0_1px_var(--color-border-strong)]" : "text-white shadow-card"
        )}
        style={virtual ? undefined : { backgroundColor: FLARE.averageColor }}
      >
        {virtual ? (
          <span className="absolute inset-0 bg-[radial-gradient(120%_90%_at_100%_0%,var(--color-lavender-tint),transparent_70%)]" aria-hidden />
        ) : (
          <Image src={FLARE.src} alt="" fill sizes="380px" className="object-cover" aria-hidden />
        )}
        <span className="card-sheen pointer-events-none absolute inset-0" aria-hidden />
        <div className="relative flex items-start justify-between">
          <span className={cn("text-[12px] font-medium tracking-[0.32em]", virtual ? "text-text-primary" : "text-white")}>ΛTMOS</span>
          {virtual && <span className="rounded-full bg-lavender-tint px-2 py-0.5 text-[11px] font-medium text-lavender-ink">Virtual</span>}
        </div>
        <div className="relative text-[13px]">
          <p className={cn("truncate", virtual ? "text-text-secondary" : "text-white/90")}>{name}</p>
          <p className="tabular-nums tracking-[0.08em]">•••• {last4}</p>
        </div>
      </div>
    </div>
  );
}

/** 40×25 thumbnail of a card face, for the first column of card lists. */
export function CardThumb({ virtual }: { virtual: boolean }) {
  return (
    <span
      className={cn("relative inline-block h-[25px] w-10 shrink-0 overflow-hidden rounded-[5px]", virtual ? "bg-surface-1 shadow-[inset_0_0_0_1px_var(--color-border-strong)]" : "shadow-thumb")}
      style={virtual ? undefined : { backgroundColor: FLARE.averageColor }}
      aria-hidden
    >
      {virtual ? (
        <span className="absolute inset-0 bg-[radial-gradient(120%_90%_at_100%_0%,var(--color-lavender-tint),transparent_70%)]" />
      ) : (
        <Image src={FLARE.src} alt="" fill sizes="40px" className="object-cover" />
      )}
    </span>
  );
}
