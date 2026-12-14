"use client";

import { useEffect, useRef, useState } from "react";

// Native share sheet where available, clipboard fallback elsewhere.
// This is the accessible alternative to gesture-only sharing.
export default function ProfileShareButton({ path, title }: { path: string; title: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function share() {
    const url = new URL(path, window.location.origin).href;
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        // User dismissed the share sheet: do not fall through to clipboard.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch { /* Clipboard unavailable; the profile URL remains in the address bar. */ }
  }

  return (
    <button type="button" className="btn" onClick={() => void share()} aria-live="polite">
      {copied ? "Link copied" : "Share"}
    </button>
  );
}
