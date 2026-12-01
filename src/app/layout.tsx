import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Courier_Prime, Reenie_Beanie } from "next/font/google";
import "./globals.css";

// Three voices, like a real form: printed condensed caps (the form), a typewriter (what was filled in),
// and ballpoint handwriting (the officer's remarks).
const cond = Barlow_Condensed({ subsets: ["latin"], weight: ["500", "600", "700", "800"], variable: "--font-cond" });
const typeface = Courier_Prime({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-type" });
const pen = Reenie_Beanie({ subsets: ["latin"], weight: "400", variable: "--font-pen" });

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "I'm Not a Robot: the voice CAPTCHA",
  description: "Bots beat humans at CAPTCHAs. So the checkbox now interviews you. About 2 minutes, 4 checks, one humanity score.",
  openGraph: {
    title: "I'm Not a Robot: the voice CAPTCHA",
    description: "An AI officer interviews you for about 2 minutes and decides if you're human. Can you pass?",
    images: ["/api/card"],
  },
  twitter: { card: "summary_large_image", images: ["/api/card"] },
};

export const viewport: Viewport = { themeColor: "#b9b4a2", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${cond.variable} ${typeface.variable} ${pen.variable}`}>
      <body>
        {/* Ink effects: wobbly, speckled edges for the rubber stamp. */}
        <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
          <filter id="ink-rough" x="-5%" y="-10%" width="110%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" result="warp" />
            <feDisplacementMap in="SourceGraphic" in2="warp" scale="3.5" result="w" />
            <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="3" result="grain" />
            <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3.2 2.3" result="holes" />
            <feComposite in="w" in2="holes" operator="in" />
          </filter>
        </svg>
        {children}
      </body>
    </html>
  );
}
