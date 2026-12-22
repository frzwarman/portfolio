"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** The lost esc key, a link home. The visitor's own Escape presses it too: down with the key, and away as it comes up. */
export function LostKey({ className }: { className: string }) {
  const router = useRouter();
  const [down, setDown] = useState(false);

  useEffect(() => {
    let held = false; // a key that was pressed somewhere else and is let go here does nothing
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (e.type === "keydown") e.preventDefault(); // the footer's esc key listens on the window; this one has it
      else if (held) router.push("/");
      held = e.type === "keydown";
      setDown(held);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("keyup", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("keyup", onKey);
    };
  }, [router]);

  return (
    <Link className={className} href="/" data-down={down || undefined}>
      {/* eslint-disable-next-line @next/next/no-img-element -- an already sized WebP; nothing for the optimiser to do */}
      <img src="/laptop/keys/esc.webp?v=3" width={700} height={428} alt="esc" draggable={false} />
      <span className="sr-only">, back to the home page</span>
    </Link>
  );
}
