import { Card } from "@/components/primitives/card";
import { HotelifyWordmark } from "@/components/layout/hotelify-wordmark";

/** Centered card over the wallpaper, used by /login and /login/mfa. */
export function AuthCard({ title, fact, children }: { title: string; fact?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main id="main" className="relative z-10 flex min-h-dvh items-center justify-center px-4 py-10">
      <Card className="w-full max-w-[25rem] p-8 shadow-pop">
        <HotelifyWordmark />
        <h1 className="mt-7 text-[1.75rem] font-semibold leading-tight tracking-[-0.02em] text-text-primary">{title}</h1>
        {fact && <p className="mt-1.5 text-[0.875rem] text-text-secondary">{fact}</p>}
        <div className="mt-7">{children}</div>
      </Card>
    </main>
  );
}

export function AuthError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-[0.75rem] bg-surface-2 px-3 py-2 text-[0.8125rem] text-text-primary">
      {message}
    </p>
  );
}
