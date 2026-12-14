"use client";

import { useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useLanguage } from "./LanguageProvider";
import { navigationDrawerText } from "../lib/navigation-drawer-copy";

function getFallbackPath(pathname: string): string {
  if (pathname === "/") return "/dashboard";
  if (pathname === "/dashboard") return "/";
  // Signed-out authentication pages must never fall back to a protected dashboard.
  if (pathname === "/login" || pathname.startsWith("/login/") || pathname === "/signup" || pathname.startsWith("/signup/") || pathname === "/forgot-password" || pathname === "/reset-password" || pathname.startsWith("/auth/") || pathname === "/links") return "/";
  if (pathname.startsWith("/team-hub/groups/")) return "/team-hub/groups";
  if (pathname.startsWith("/team-hub/")) return "/team-hub";
  if (pathname.startsWith("/teams/")) return "/teams";
  if (pathname.startsWith("/players/")) return "/players";
  if (pathname.startsWith("/coaches/")) return "/coaches";
  if (pathname.startsWith("/leagues/")) return "/leagues";
  if (pathname.startsWith("/womens/")) return "/womens";
  if (pathname.startsWith("/fans/")) return "/fans";
  if (pathname.startsWith("/reviews/")) return "/reviews";
  if (pathname.startsWith("/profile/")) return "/profile";
  // Avoid sending a direct-entry admin/users page back to itself.
  if (pathname === "/admin/users" || pathname === "/admin/users/") return "/dashboard";
  // There is no /admin landing route; use a real, permission-checked admin page.
  if (pathname.startsWith("/admin/")) return "/admin/users";
  if (pathname.startsWith("/search/")) return "/search";
  return "/dashboard";
}

/**
 * Universal back control. Next App Router's history index distinguishes an
 * in-app navigation from a direct entry; direct entries use a valid local
 * parent route rather than relying on an unrelated browser-history entry.
 */
export default function GlobalBackButton() {
  const router = useRouter();
  const pathname = usePathname();
  const { language } = useLanguage();
  const label = navigationDrawerText(language,"back");

  const goBack = useCallback(() => {
    if (typeof window === "undefined") return;

    const historyIndex = window.history.state?.idx;
    if (typeof historyIndex === "number" && historyIndex > 0) {
      router.back();
      return;
    }

    router.push(getFallbackPath(pathname));
  }, [pathname, router]);

  // The public landing page is a navigation root, not a detail view.
  if (["/", "/dashboard", "/feed", "/search", "/account", "/profile", "/team-hub/groups"].includes(pathname)) return null;

  return (
    <div className="global-back-wrap">
    <button
      type="button"
      className="global-back-button"
      onClick={goBack}
      aria-label={label}
    >
      <svg className="hc-back-direction" aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 12H4m7-7-7 7 7 7"/></svg> {label}
    </button>
    </div>
  );
}
