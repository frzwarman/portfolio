"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent, ReactNode } from "react";

// this TypeScript's DOM types predate the View Transitions API
type WithTransitions = Document & { startViewTransition?: (update: () => Promise<void>) => unknown };

/**
 * A link into a case study that morphs the card's product name into the study's title (both carry
 * view-transition-name: name-<slug>). Browsers without startViewTransition, reduced motion and modified clicks get
 * a plain navigation.
 */
export function CaseLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const router = useRouter();
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const doc = document as WithTransitions;
    if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    e.preventDefault();
    // the new snapshot is taken when this promise settles: once the router has committed the study (it sets the URL
    // as it commits). Rendering is paused meanwhile, so no animation frames run: poll on tasks. A navigation that
    // never lands is cut off by the browser's own view-transition timeout.
    doc.startViewTransition(
      () =>
        new Promise<void>((resolve) => {
          router.push(href);
          const end = Date.now() + 3000; // a navigation that never lands must not poll for ever
          const wait = () => (location.pathname === href || Date.now() > end ? resolve() : setTimeout(wait));
          wait();
        }),
    );
  };
  return (
    <Link className={className} href={href} onClick={onClick}>
      {children}
    </Link>
  );
}
