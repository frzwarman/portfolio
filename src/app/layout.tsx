import type { Metadata, Viewport } from "next";
import { Footer } from "@/components/site/Footer";
import { HashHistory } from "@/components/site/HashHistory";
import { Header } from "@/components/site/Header";
import { contacts, owner, siteUrl } from "@/config/portfolio";
import { chunk, dirty, hand, mono, print, sans, serif, sitrus, sitrusItalic, soft, tall, wide } from "./fonts";
import "./globals.css";

const title = "Muhamad Fariz Warman, front-end engineer";
const description =
  "Front-end engineer in Jakarta. I build the software that replaces the paperwork: an event check-in system used at two government events, a restaurant system that works offline, a household finance app, a site builder for small shops, and a photo editor that runs on the GPU.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: title, template: "%s | Muhamad Fariz Warman" },
  description,
  alternates: { canonical: "/" },
  keywords: ["Muhamad Fariz Warman", "Front-end engineer", "React", "Next.js", "TypeScript", "Jakarta"],
  authors: [{ name: owner.name }],
  creator: owner.name,
  openGraph: { type: "website", url: "/", title, description, siteName: owner.name },
  twitter: { card: "summary_large_image", title, description },
  robots: { index: true, follow: true },
};

// the browser's own bar on a phone. A meta tag cannot read tokens.css: this is --soot
export const viewport: Viewport = { themeColor: "#0c0c10" };

const person = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: owner.name,
  jobTitle: "Front-end engineer",
  url: siteUrl,
  address: { "@type": "PostalAddress", addressLocality: "Jakarta", addressCountry: "ID" },
  sameAs: contacts.filter((contact) => /github|linkedin/.test(contact.href)).map((contact) => contact.href),
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${print.variable} ${hand.variable} ${tall.variable} ${wide.variable} ${serif.variable} ${chunk.variable} ${soft.variable} ${dirty.variable} ${sitrus.variable} ${sitrusItalic.variable}`}>
      <body>
        <HashHistory />
        <a className="skip-link" href="#main">Skip to content</a>
        <Header />
        {children}
        <Footer />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(person) }} />
      </body>
    </html>
  );
}
