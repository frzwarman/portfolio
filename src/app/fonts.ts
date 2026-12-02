import { Barlow_Condensed, Kalam } from "next/font/google";
import localFont from "next/font/local";

// Four families, each with one job (see src/styles/tokens.css). Geist is self-hosted from
// src/fonts because this Next version's Google font list predates it; its licence sits beside it.

/** The site's voice and all software. The only preloaded face. */
export const sans = localFont({
  src: "../fonts/Geist-latin-var.woff2",
  weight: "400 700",
  variable: "--font-sans",
  display: "swap",
});

/** Figures and data only. */
export const mono = localFont({
  src: "../fonts/GeistMono-latin-var.woff2",
  weight: "400 500",
  variable: "--font-mono",
  display: "swap",
  preload: false,
});

/** Print on paper only: form titles and field labels. */
export const print = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-print",
  display: "swap",
  preload: false,
});

/** Handwriting on paper only, always in carbon. */
export const hand = Kalam({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-hand",
  display: "swap",
  preload: false,
});
