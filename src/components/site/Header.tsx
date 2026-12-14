"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { owner } from "@/config/portfolio";
import styles from "./Header.module.css";

const links = [
  { href: "/#work", label: "Work" },
  { href: "/lab", label: "Lab" },
  { href: "/#about", label: "About" },
  { href: "/#contact", label: "Contact" },
] as const;

/** The home page opens on the work index, and case studies are work, so both mark Work. */
function currentHref(pathname: string | null) {
  if (pathname === "/" || pathname?.startsWith("/projects/")) return "/#work";
  if (pathname === "/lab") return "/lab";
  return undefined;
}

/** The current item is underlined by hand: a ballpoint stroke in carbon, a shape and not only a colour. */
function Scrawl() {
  return (
    <svg className={styles.scrawl} viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
      <path
        d="M2 6.5C20 4 38 7.5 56 5.2S88 3.6 98 5.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function Header() {
  const current = currentHref(usePathname());
  return (
    <header className={styles.header}>
      <Link className={styles.name} href="/">
        <span className={styles.full}>{owner.name}</span>
        <span className={styles.short} aria-hidden="true">
          {owner.name.split(" ")[1]}
        </span>
      </Link>
      <nav aria-label="Main">
        <ul className={styles.list}>
          {links.map(({ href, label }) => (
            <li key={href}>
              <Link className={styles.item} href={href} aria-current={href === current ? "true" : undefined}>
                {label}
                {href === current && <Scrawl />}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
