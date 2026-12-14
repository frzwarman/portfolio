"use client";

import { useState } from "react";

/** Copies the address and says so in a polite live region; a refused clipboard says where to select it instead. */
export function CopyEmail({ address, className, statusClassName }: { address: string; className?: string; statusClassName?: string }) {
  const [status, setStatus] = useState("");
  const copy = async () => {
    setStatus(""); // cleared first so a second copy is announced again
    try {
      await navigator.clipboard.writeText(address);
      setStatus(`Copied ${address}. Paste it into any mail app.`);
    } catch {
      setStatus("Copying was blocked here. The address is written above, ready to select.");
    }
  };
  return (
    <>
      <button type="button" className={className} onClick={copy}>
        Copy the address
      </button>
      <p role="status" className={statusClassName}>
        {status}
      </p>
    </>
  );
}
