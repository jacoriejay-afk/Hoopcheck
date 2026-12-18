"use client";
import Link from "next/link";
import { useState } from "react";
import { useAuthState } from "../../components/AuthProvider";
import styles from "./links.module.css";

export function BioLinkControls() {
  const [status, setStatus] = useState("");
  async function share() {
    const url = new URL("/links", window.location.origin).href;
    setStatus("");
    try {
      if (navigator.share) {
        try { await navigator.share({ title: "HoopCheck™", url }); return; }
        catch (error) { if (error instanceof DOMException && error.name === "AbortError") return; }
      }
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(url);
      setStatus("Link copied.");
    } catch { setStatus("Copy this page’s address from your browser."); }
  }
  return <div className={styles.shareWrap}><button className={styles.share} type="button" onClick={share} aria-label="Share HoopCheck links"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m-4 4 4-4 4 4M5 11v9h14v-9"/></svg> Share</button><span role="status" className={styles.status}>{status}</span></div>;
}

// Match the app's dock order and accent. The middle action is the usable
// website community entry, not a fake browser version of the native camera.
const tabs = [
  { label: "Home", href: "/", path: "M3 10 12 3l9 7M5.5 9v11h13V9M9.5 20v-6h5v6" },
  { label: "Search", href: "/search", path: "M10.5 3.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 5 5" },
  { label: "HoopFeed", href: "/feed", primary: true, path: "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M3 12h18M12 3v18M5.6 5.6c5 3.5 5 9.3 0 12.8M18.4 5.6c-5 3.5-5 9.3 0 12.8" },
  { label: "HoopChat", href: "/messages", path: "M20.5 11.5a8.5 8.5 0 1 1-15.3-4.8 8.5 8.5 0 0 1 15.3 4.8Zm-15.6 4.2L3.5 20l4.7-1.8M8 11.5h.1m3.9 0h.1m3.9 0h.1" },
  { label: "Account", href: "/login", path: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 8a8 6 0 0 1 16 0H4Z" },
];
export function GuestBioNavigation() {
  const { signedIn } = useAuthState();
  if (signedIn) return null; // The global BottomNav already serves signed-in users.
  return <nav className={styles.guestNav} aria-label="Quick navigation">{tabs.map(tab => <Link key={tab.href} href={tab.href} data-primary={tab.primary || undefined}>
    <span className={styles.dockIcon}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={tab.path}/></svg></span><span>{tab.label}</span>
  </Link>)}</nav>;
}
