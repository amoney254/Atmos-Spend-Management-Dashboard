import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AUTH_REQUIRED } from "@/lib/env";
import { getViewer } from "@/lib/auth/server";
import { friendlyAuthError, safeNextPath } from "@/lib/auth/policy";
import { signOutAction } from "@/lib/auth/actions";
import { AuthCard, AuthError } from "@/components/auth/auth-card";
import { LoginForm } from "@/components/auth/login-form";
import { Button } from "@/components/primitives/button";

export const metadata: Metadata = { title: "Sign in · ΛTMOS Dashboard" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next: rawNext, error } = await searchParams;
  const next = safeNextPath(rawNext);
  // Demo mode (seed data, auth off): there is nothing to sign in to.
  if (!AUTH_REQUIRED) redirect(next);

  const viewer = await getViewer();
  if (viewer?.membership) redirect(next);

  if (viewer && !viewer.membership) {
    return (
      <AuthCard title="No access yet" fact={viewer.user.email ?? undefined}>
        <div className="flex flex-col gap-4">
          <AuthError message={friendlyAuthError("no_access")} />
          <form action={signOutAction}>
            <Button type="submit" className="w-full">
              Sign out
            </Button>
          </form>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Sign in" fact="Invoices, payments, card and credit for your hotels.">
      <LoginForm next={next} initialError={friendlyAuthError(error)} />
    </AuthCard>
  );
}
