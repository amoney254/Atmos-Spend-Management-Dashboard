"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonClass } from "./button";

/** How long the plane takes to fly away on click before the action runs. */
export const PAY_FLY_MS = 420;

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The pay button: always solid ink, with a paper plane left of the label in a
 * 16px window. On hover the plane flies up and to the right and a new one
 * glides in from the lower left, on a loop. On click it flies away once, then
 * the action runs. With reduced motion the plane only nudges 2px.
 */
export function PayButton({ children, onClick, href, size = "md", className, disabled, type = "button", ...rest }: { children: React.ReactNode; onClick?: () => void; href?: string; size?: "sm" | "md"; className?: string; disabled?: boolean; type?: "button" | "submit"; "data-autofocus"?: boolean }) {
  const router = useRouter();
  const [flying, setFlying] = useState(false);
  const busy = useRef(false);

  function go(e: React.MouseEvent) {
    if (busy.current) return e.preventDefault();
    const run = () => {
      if (href) router.push(href);
      onClick?.();
    };
    if (href) e.preventDefault();
    if (reducedMotion()) return run();
    busy.current = true;
    setFlying(true);
    window.setTimeout(() => {
      busy.current = false;
      setFlying(false);
      run();
    }, PAY_FLY_MS);
  }

  const inner = (
    <>
      <span className="pay-plane relative inline-block h-4 w-4 shrink-0 overflow-hidden" aria-hidden>
        <Send size="0.9375rem" strokeWidth={2} className="pay-plane-a absolute left-0 top-0" />
        <Send size="0.9375rem" strokeWidth={2} className="pay-plane-b absolute left-0 top-0" />
      </span>
      {children}
    </>
  );
  const cls = cn(buttonClass({ variant: "primary", size }), "pay-button", flying && "pay-flying", className);
  if (href) {
    return (
      <a href={href} onClick={go} className={cls} aria-disabled={disabled || undefined} data-pay-button="">
        {inner}
      </a>
    );
  }
  return (
    <button type={type} onClick={go} className={cls} disabled={disabled} data-pay-button="" {...rest}>
      {inner}
    </button>
  );
}
