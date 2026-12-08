"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { usePathname } from "next/navigation";
import { useAuthState } from "./AuthProvider";
import { useLanguage } from "./LanguageProvider";

import { getWebTabOwner } from "../lib/web-tab-owner.mjs";

const items = [
  ["/", "home", "Home"],
  ["/feed", "hoopFeed", "HoopFeed"],
  ["/search", "search", "Search"],
  ["/notifications", "alerts", "Alerts"],
  ["/profile", "account", "Account"],
] as const;

type TabLabel = (typeof items)[number][2];

/* These icons are deliberately self-contained inline SVGs. They do not depend
   on icon fonts, external sprites, CSS masks, or runtime-fetched assets. */
function TabIcon({ label }: { label: TabLabel }) {
  const svgProps = {
    width: 24,
    height: 24,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    focusable: false,
    "aria-hidden": true as const,
    className: "hc-lm2f-tab-svg",
  };

  switch (label) {
    case "Home":
      return (
        <svg {...svgProps}>
          <path d="m3 10 9-7 9 7" />
          <path d="M5.5 9v11h13V9M9.5 20v-6h5v6" />
        </svg>
      );
    case "HoopFeed":
      return (
        <svg {...svgProps}>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3v18M5.6 5.6c5 3.5 5 9.3 0 12.8M18.4 5.6c-5 3.5-5 9.3 0 12.8" />
        </svg>
      );
    case "Search":
      return (
        <svg {...svgProps}>
          <circle cx="12" cy="12" r="9" />
          <path d="m15.7 8.3-2 5.4-5.4 2 2-5.4Z" />
        </svg>
      );
    case "Alerts":
      return (
        <svg {...svgProps}>
          <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
      );
    case "Account":
      return (
        <svg {...svgProps}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="9" r="3" />
          <path d="M5.5 18c.7-3 3-4.5 6.5-4.5s5.8 1.5 6.5 4.5" />
        </svg>
      );
  }
}

export default function BottomNav() {
  const pathname = usePathname();
  const { signedIn, userId } = useAuthState();
  const { t } = useLanguage();
  const [accountType, setAccountType] = useState<string | null>(null);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [accountTypeLoading, setAccountTypeLoading] = useState(true);
  useEffect(() => {
    let active = true;
    if (!userId) { setAccountType(null); setAccountTypeLoading(false); return; }
    setAccountTypeLoading(true);
    setAccountType(null);
    void supabase.from("profiles").select("account_type").eq("id", userId).maybeSingle().then(({ data, error }) => {
      if (active) {
        setAccountType(error ? null : data?.account_type || null);
        setAccountTypeLoading(false);
      }
    });
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    let active = true;
    if (!signedIn || !userId) { setUnreadAlerts(0); return; }
    const loadUnread = async () => {
      const { count, error } = await supabase.from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId).is("read_at", null);
      if (active) setUnreadAlerts(error ? 0 : (count ?? 0));
    };
    void loadUnread();
    const onFocus = () => { void loadUnread(); };
    const onVisibility = () => { if (!document.hidden) void loadUnread(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [signedIn, userId, pathname]);

  if (!signedIn || pathname.startsWith("/admin")) return null;

  const activeTab = getWebTabOwner(pathname);
  return (
    <nav className="bottom-nav hc-bottom-tab-bar hc-mobile-tabbar-repair hc-lm2f-bottom-nav hc-liquid-glass-nav" aria-label="Mobile navigation">
      {items.map(([href, translationKey, label]) => {
        const destination = href === "/" ? "/dashboard" : href === "/feed" && accountType === "fan" ? "/fan-feed" : href;
        const feedResolving = href === "/feed" && accountTypeLoading;
        const active = activeTab === label;
        return (
          <Link
            key={href}
            href={destination}
            className={active ? "hc-lm2f-tab hc-smooth-press active" : "hc-lm2f-tab hc-smooth-press"}
            aria-current={active ? "page" : undefined}
            aria-disabled={feedResolving ? true : undefined}
            onClick={feedResolving ? (event) => event.preventDefault() : undefined}
          >
            <span className="hc-lm2f-tab-icon" style={{ position: "relative" }}><TabIcon label={label} />{label === "Alerts" && unreadAlerts > 0 && <span className="hc-mobile-alert-unread" style={{ position: "absolute", top: -7, right: -14, minWidth: 18, height: 18, padding: "0 4px", borderRadius: 999, background: "#ff5a1f", color: "#0a0a0a", fontSize: 10, fontWeight: 800, lineHeight: "18px", textAlign: "center", whiteSpace: "nowrap" }} aria-label={`${unreadAlerts} unread alerts`}>{unreadAlerts > 99 ? "99+" : unreadAlerts}</span>}</span>
            <span className="hc-lm2f-tab-label">{translationKey === "hoopFeed" ? (accountType === "fan" ? "FAN HQ" : "HoopFeed") : t(translationKey)}</span>
            {active && <span className="hc-lm2f-active-indicator" aria-hidden="true" />}
          </Link>
        );
      })}
    </nav>
  );
}
