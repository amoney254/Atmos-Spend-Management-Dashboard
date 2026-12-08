import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AUTH_REQUIRED } from "@/lib/env";
import { getViewer } from "@/lib/auth/server";
import { LOGIN_PATH, mfaStep, safeNextPath } from "@/lib/auth/policy";
import { signOutAction } from "@/lib/auth/actions";
import { AuthCard } from "@/components/auth/auth-card";
import { MfaChallenge, MfaEnroll } from "@/components/auth/mfa-form";

export const metadata: Metadata = { title: "Two-step verification · ΛTMOS Dashboard" };

export default async function MfaPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNextPath((await searchParams).next);
  if (!AUTH_REQUIRED) redirect(next);
  const viewer = await getViewer();
  if (!viewer) redirect(LOGIN_PATH);
  if (!viewer.membership) redirect(`${LOGIN_PATH}?error=no_access`);

  const step = mfaStep({ requiresMfa: viewer.membership.requiresMfa, currentLevel: viewer.aal.current, nextLevel: viewer.aal.next });
  if (step === "ok") redirect(next);

  return (
    <AuthCard
      title={step === "challenge" ? "Enter your code" : "Turn on two-step verification"}
      fact={step === "challenge" ? "Open your authenticator app for the 6-digit code." : `${viewer.membership.role}s approve and pay, so Atmos asks for a code from your phone at sign-in.`}
    >
      {step === "challenge" ? <MfaChallenge next={next} /> : <MfaEnroll next={next} />}
      <form action={signOutAction} className="mt-5 flex justify-center">
        <button type="submit" className="text-[0.8125rem] text-text-secondary hover:text-text-primary">
          Sign out
        </button>
      </form>
    </AuthCard>
  );
}
