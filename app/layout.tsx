import type { Metadata } from "next";
import "./globals.css";
import { AppShell } from "@/components/layout/app-shell";

const TITLE = "ΛTMOS Dashboard";
const DESCRIPTION = "Bills, payments, card and credit for Hotelify Group.";

// The title is what shows in browser tabs and in link previews (iMessage,
// Slack, WhatsApp, email) when the dashboard URL is shared.
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  applicationName: TITLE,
  appleWebApp: { title: TITLE },
  openGraph: { title: TITLE, siteName: TITLE, description: DESCRIPTION, type: "website" },
  twitter: { card: "summary", title: TITLE, description: DESCRIPTION },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="light" className="h-full antialiased">
      <body className="min-h-full bg-bg text-text-primary">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
