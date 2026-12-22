import { Anton, Barlow_Condensed, Caprasimo, Gloock, Kalam, Shrikhand, Syne } from "next/font/google";
import localFont from "next/font/local";

// Four families, each with one job (see src/styles/tokens.css). Geist is self-hosted from
// src/fonts because this Next version's Google font list predates it; its licence sits beside it.

/** The site's voice and all software. Preloaded, with Anton below. */
export const sans = localFont({
  src: "../fonts/Geist-latin-var.woff2",
  weight: "400 700",
  variable: "--font-sans",
  display: "swap",
});

/** Figures, data, and everything drawn in characters: those need the face from its thinnest to its blackest. */
export const mono = localFont({
  src: "../fonts/GeistMono-latin-var.woff2",
  weight: "100 900",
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

// The laptop hero's display faces, free lookalikes (SIL Open Font Licence) for the owner's picks. Only Anton is
// preloaded: it sets the statement, the first view's largest text; the rest show after first paint.
// next/font needs literal options, so each face spells them out.
/** Tall heavy condensed, for the big words (stands in for Emotions Condensed). */
export const tall = Anton({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--font-tall" });
/** Wide, art-school and extra bold: buttons, labels and stickers (stands in for Against). */
export const wide = Syne({ subsets: ["latin"], display: "swap", preload: false, weight: ["700", "800"], variable: "--font-wide" });
/** High-contrast display serif (stands in for Wolfgang Regular). */
export const serif = Gloock({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--font-serif" });
/** Loud retro italic for the big headings (stands in for Pincoya Black). One weight, italic only. */
export const chunk = Shrikhand({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--font-chunk" });
/** Soft playful serif (stands in for Felicidad). */
export const soft = Caprasimo({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--font-soft" });

// The owner's own picks, from Dirtyline Studio (licences beside the files in src/fonts). They lead the display stacks in
// tokens.css; the faces above stay behind them for any character these do not draw.
/** Dirtyline 36daysoftype 2022: the big words (the statement, the closing line). Capitals and figures. */
export const dirty = localFont({ src: "../fonts/Dirtyline36daysoftype2022.woff2", display: "swap", preload: false, variable: "--font-dirty" });
/** Dx Sitrus Expanded: buttons, labels and stickers. */
export const sitrus = localFont({ src: "../fonts/DxSitrus-Expanded.otf", display: "swap", preload: true, variable: "--font-sitrus" });
/** Dx Sitrus Expanded Italic: the section headings. */
export const sitrusItalic = localFont({ src: "../fonts/DxSitrus-ExpandedItalic.otf", display: "swap", preload: false, variable: "--font-sitrus-italic" });
