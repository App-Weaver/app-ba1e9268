import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { PwaRegister } from "@/components/pwa-register";
import { ThemeInit } from "@/components/theme-init";
import { UpdateNotice } from "@/components/update-notice";
import { ProgressSync } from "@/components/ProgressSync";
import { getServerSession } from "@/lib/auth/server";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  applicationName: "Letterpress Lock",
  title: "Letterpress",
  description:
    "Slide metal type tiles with Skip-Wrap mechanics and stamp interlocking 2–5 letter words into an antique letterpress frame.",
  appleWebApp: {
    capable: true,
    title: "Letterpress Lock",
    statusBarStyle: "default",
  },
  icons: {
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#f4ede2",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const session = await getServerSession();
  const identity = session ? `neon:${session.user.id}` : null;
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col overscroll-none bg-background text-foreground">
        <ProgressSync identity={identity}>
          <ThemeInit />
          {children}
        </ProgressSync>
        <PwaRegister />
        <UpdateNotice />
        <Analytics />
      </body>
    </html>
  );
}
