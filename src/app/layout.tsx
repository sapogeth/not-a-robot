import type { Metadata, Viewport } from "next";
import { Archivo, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const display = Archivo({ subsets: ["latin"], weight: ["500", "700", "900"], variable: "--font-display" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-mono" });

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "I'm Not a Robot: the voice CAPTCHA",
  description: "Bots beat humans at CAPTCHAs. So the checkbox now interviews you. 90 seconds, 4 checks, one humanity score.",
  openGraph: {
    title: "I'm Not a Robot: the voice CAPTCHA",
    description: "An AI officer interviews you for 90 seconds and decides if you're human. Can you pass?",
    images: ["/api/card"],
  },
  twitter: { card: "summary_large_image", images: ["/api/card"] },
};

export const viewport: Viewport = { themeColor: "#f3eee2", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${display.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
