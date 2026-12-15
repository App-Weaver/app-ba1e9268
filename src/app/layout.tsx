import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { UpdateNotice } from "@/components/update-notice";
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
  title: "Letterpress Lock — 5x5 Spatial Word Puzzle",
  description:
    "Slide metal type tiles with Skip-Wrap mechanics and stamp interlocking 3–5 letter words into an antique letterpress frame.",
};

export const viewport: Viewport = {
  themeColor: "#9E3B24",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col overscroll-none bg-background text-foreground">
        {children}
        <UpdateNotice />
        <Analytics />
      </body>
    </html>
  );
}
