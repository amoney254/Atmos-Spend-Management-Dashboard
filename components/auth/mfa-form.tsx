"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/primitives/button";
import { Field, Input } from "@/components/primitives/input";
import { friendlyAuthError } from "@/lib/auth/policy";
import { startTotpEnrollmentAction, verifyTotpAction, type FormState } from "@/lib/auth/actions";
import type { TotpEnrollment } from "@/lib/auth/provider";
import { AuthError } from "./auth-card";

function CodeForm({ next, factorId, submitLabel }: { next: string; factorId?: string; submitLabel: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(verifyTotpAction, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      {factorId && <input type="hidden" name="factorId" value={factorId} />}
      <AuthError message={friendlyAuthError(state.error)} />
      <Field label="6-digit code" htmlFor="code">
        <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus className="tracking-[0.3em]" />
      </Field>
      <Button type="submit" variant="primary" disabled={pending} className="w-full">
        {pending ? "Checking…" : submitLabel}
      </Button>
    </form>
  );
}

export function MfaChallenge({ next }: { next: string }) {
  return <CodeForm next={next} submitLabel="Verify" />;
}

export function MfaEnroll({ next }: { next: string }) {
  const [enrollment, setEnrollment] = useState<TotpEnrollment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!enrollment) {
    return (
      <div className="flex flex-col gap-4">
        <AuthError message={friendlyAuthError(error)} />
        <p className="text-[0.875rem] text-text-secondary">You&rsquo;ll need an authenticator app such as 1Password, Google Authenticator or Authy.</p>
        <Button
          variant="primary"
          disabled={pending}
          className="w-full"
          onClick={() =>
            startTransition(async () => {
              const res = await startTotpEnrollmentAction();
              if (res.enrollment) setEnrollment(res.enrollment);
              else setError(res.error ?? "enroll_failed");
            })
          }
        >
          {pending ? "Preparing…" : "Set up authenticator"}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-3 rounded-[var(--radius-tile)] bg-surface-2 p-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- the QR code is an inline SVG data URL from the auth provider */}
        <img src={enrollment.qrCodeSvg} alt="QR code for your authenticator app" width={176} height={176} className="rounded-[0.5rem] bg-white p-2" />
        <p className="text-center text-[max(11px,0.75rem)] text-text-tertiary">
          Can&rsquo;t scan? Enter this key: <span className="select-all break-all font-mono text-text-secondary">{enrollment.secret}</span>
        </p>
      </div>
      <CodeForm next={next} factorId={enrollment.factorId} submitLabel="Turn on two-step verification" />
    </div>
  );
}
