"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * A plain link to a place on the page (the Touch Bar's keys, "Skip to content") makes a history entry without the
 * router's state, and Next does nothing on Back to such an entry: jump with the bar, open a case study, press Back,
 * and the study stayed on screen under the home address. So a new place on the page is given the state of the entry
 * it was reached from (the same page, so the same state), and Back to an entry that still has none, while another
 * page is showing, sends the router there.
 */
export function HashHistory() {
  const router = useRouter();
  const shown = useRef<string | null>(null);
  shown.current = usePathname();
  useEffect(() => {
    let kept: { state: unknown; page: string } | undefined;
    const page = () => location.pathname + location.search;
    // read before the click can leave the entry: a browser fires popstate as it moves to the new place
    const keep = () => {
      if (history.state) kept = { state: history.state, page: page() };
    };
    const mend = (e: PopStateEvent) => {
      if (e.state || history.state) return; // an entry the router knows
      if (location.pathname !== shown.current) router.replace(page() + location.hash);
      else if (kept?.page === page()) history.replaceState(kept.state, "", location.href);
    };
    document.addEventListener("click", keep, true);
    window.addEventListener("popstate", mend);
    return () => {
      document.removeEventListener("click", keep, true);
      window.removeEventListener("popstate", mend);
    };
  }, [router]);
  return null;
}
