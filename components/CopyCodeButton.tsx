'use client';

import { useState } from 'react';

/** Small copy-to-clipboard button placed inside the Order ID pill. */
export function CopyCodeButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable (insecure context / blocked permission) — stay quiet.
    }
  }

  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label={copied ? 'Order code copied' : `Copy order code ${code}`}
      className="inline-grid size-6 shrink-0 place-items-center rounded-md text-gink-80 transition hover:bg-black/5 active:scale-90"
    >
      {copied ? (
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
          <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <rect x="9" y="9" width="11" height="11" rx="2" strokeLinejoin="round" />
          <path d="M5 15H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 3h9A1.5 1.5 0 0 1 14.5 4.5V6" strokeLinecap="round" />
        </svg>
      )}
    </button>
  );
}
