import type { Metadata } from "next";
import "./globals.css";
import { AppShell } from "@/components/layout/app-shell";
import { Backdrop } from "@/components/layout/backdrop";
import { AppearanceStyles } from "@/components/layout/appearance-styles";
import { HEAD_SCRIPT } from "@/lib/appearance";
import { DataBoundary } from "@/components/data/data-boundary";

const TITLE = "ΛTMOS Dashboard";
const DESCRIPTION = "Invoices, payments, card and credit for Hotelify Group.";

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
  // The inline script sets data-daypart (the viewer's time of day), the saved
  // wallpaper, box colour and box style, and the "js" class before first paint, so CSS
  // picks one backdrop and one greeting with no flicker. suppressHydrationWarning: the script changes <html>'s attributes.
  return (
    <html lang="en" data-theme="light" data-daypart="morning" data-wallpaper="white" data-box="grey" data-box-style="solid" className="antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: HEAD_SCRIPT }} />
        <AppearanceStyles />
      </head>
      <body className="text-text-primary">
        <Backdrop />
        <DataBoundary>
          <AppShell>{children}</AppShell>
        </DataBoundary>
      </body>
    </html>
  );
}
