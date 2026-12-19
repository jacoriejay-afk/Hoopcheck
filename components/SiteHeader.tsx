"use client";
import { showPublicScheduleLink } from "../lib/game-schedule/release";


import { navigationDrawerText } from "../lib/navigation-drawer-copy";
import { nativeNavigationText } from "../apps/mobile/src/native/navigationCopy";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuthState } from "./AuthProvider";
import { useLanguage } from "./LanguageProvider";
import { supabase } from "../lib/supabase";
import Logo from "./Logo";
import {HeaderAlertsLink} from "./BottomNav";

function SearchIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.4" /><path d="m16 16 4.5 4.5" /></svg>; }
function UserIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.5" r="3.5" /><path d="M4.5 21c.4-4.4 3-6.7 7.5-6.7s7.1 2.3 7.5 6.7Z" /></svg>; }

export default function SiteHeader() {
  const pathname=usePathname();const {signedIn,userId}=useAuthState();const {t,language}=useLanguage();const [accountType,setAccountType]=useState("");const [isAdmin,setIsAdmin]=useState(false);
  useEffect(()=>{let live=true;if(!userId){setAccountType("");setIsAdmin(false);return;}setAccountType("");setIsAdmin(false);void Promise.all([supabase.from("profiles").select("account_type").eq("id",userId).maybeSingle(),supabase.rpc("get_current_user_admin_role")]).then(([profile,role])=>{if(live){setAccountType(profile.data?.account_type||"");setIsAdmin(role.data==="admin"||role.data==="moderator");}});return()=>{live=false};},[userId]);
  const header = useRef<HTMLElement>(null);
  const mobileDisclosure = useRef<HTMLDetailsElement>(null);
  const menuToggle = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname);
  // Don't undo a native disclosure opened before this component hydrated.
  useEffect(() => {
    if (previousPath.current !== pathname) {
      const drawer = mobileDisclosure.current;
      if (drawer) drawer.open = false;
    }
    previousPath.current = pathname;
  }, [pathname]);
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const node = header.current;
      if (!node || node.contains(event.target as Node)) return;
      node.querySelectorAll<HTMLDetailsElement>(".hc-mobile-menu-disclosure[open],.hc-header-more[open]").forEach(detail => { detail.open = false; });
    };
    const desktop = window.matchMedia("(min-width:768px)");
    const closeOnResize = () => {
      const drawer = mobileDisclosure.current;
      const more = header.current?.querySelector<HTMLDetailsElement>(".hc-header-more");
      if (desktop.matches && drawer) drawer.open = false;
      if (!desktop.matches && more) more.open = false;
    };
    document.addEventListener("pointerdown", closeOutside);
    desktop.addEventListener("change", closeOnResize);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      desktop.removeEventListener("change", closeOnResize);
    };
  }, []);
  if(pathname.startsWith("/admin"))return null;
  const onHoopFeed = ["/feed", "/fan-feed"].some(route => pathname === route || pathname.startsWith(`${route}/`));
  const closeMenu=()=>{
    if (mobileDisclosure.current) mobileDisclosure.current.open=false;
    const more=header.current?.querySelector<HTMLDetailsElement>(".hc-header-more[open]");
    if(more)more.open=false;
  };const active=(href:string)=>pathname===href||pathname.startsWith(href+"/");
  const feedHome="/feed";
  const roleHome=!signedIn?{href:"/",label:"Home"}:accountType==="fan"?{href:"/team-hub",label:"Fan HQ"}:accountType==="agent"||accountType==="scout"?{href:"/agents-hq",label:"Agents HQ"}:accountType==="manager"||accountType==="club_admin"?{href:"/team-dashboard",label:"Team HQ"}:{href:"/dashboard",label:"Home"};
  const links=[roleHome,...(signedIn && roleHome.href !== "/dashboard" ? [{href:"/dashboard",label:"Dashboard"}] : []),{href:"/search",label:"Search"},{href:"/directory",label:"Explore"},{href:"/teams",label:"Men’s Teams"},{href:"/womens",label:"Women’s Teams"},{href:"/coaches",label:"Coaches"},{href:"/agents",label:"Agents & Scouts"},{href:"/creators",label:"Creators"},{href:"/leagues",label:"Leagues"},{href:"/players",label:"Players"},{href:"/reviews",label:"Reviews"},{href:"/about",label:"About"},{href:"/founder",label:"Founder"},{href:"/company",label:"Company"},{href:"/partners",label:"Partnerships"},{href:"/live-games",label:"Game Schedule"},{href:"/feed",label:"HoopFeed"},...(signedIn?[{href:"/hoopgroups",label:"HoopGroups"},...(accountType==="fan"?[{href:"/fans",label:"Find Fan"},{href:"/team-hub/groups",label:"Team Fan Groups"}]:[]),...(accountType==="player"||accountType==="scout"||accountType==="agent"?[{href:"/connections",label:"Connections"}]:[]),...(accountType==="coach"?[{href:"/coach-placement",label:"Coach Placement"}]:[]),...(accountType==="coach"?[{href:"/team-dashboard",label:"Manage Team"}]:[]),{href:"/messages",label:"HoopChat"},{href:"/notifications",label:"Alerts"},{href:"/profile",label:"Profile"},{href:"/account",label:"Account"},...(isAdmin?[{href:"/admin/directory",label:"Admin"}]:[])]:[{href:"/notifications",label:"Alerts"}])];
  const desktopPrimary = new Set([roleHome.href, "/search", "/directory", "/feed", "/messages", "/live-games", "/fan-live"]);
  const isLiveLink = (href: string) => href === "/live-games" || href === "/fan-live";
  const visibleLinks = links.filter(item => showPublicScheduleLink(item.href) && (item.href !== "/players" || !signedIn || (accountType !== "" && accountType !== "fan")));
  const directoryPaths = new Set(["/teams", "/womens", "/coaches", "/agents", "/creators", "/leagues", "/players", "/reviews"]);
  const companyPaths = new Set(["/founder", "/company", "/partners"]);
  const mobilePrimary = visibleLinks.filter(item => !directoryPaths.has(item.href) && !companyPaths.has(item.href));
  const mobileTabPaths = new Set(["/dashboard", "/feed", "/fan-feed", "/search", "/notifications", "/messages", "/account", "/profile"]);
  const mobileMenuLinks = signedIn ? mobilePrimary.filter(item => !mobileTabPaths.has(item.href)) : mobilePrimary;
  const drawerText=(key:Parameters<typeof navigationDrawerText>[1])=>navigationDrawerText(language,key);
  const directoryLabels:Record<string,string>={
    "Men’s Teams":"mensTeams","Women’s Teams":"womensTeams","Coaches":"coaches","Leagues":"leagues",
    "Players":"players","Reviews":"reviews","Dashboard":"dashboard",
  };
  const labelText=(label:string)=>directoryLabels[label]?t(directoryLabels[label]):nativeNavigationText(language,label);
  const navigationLink = (item: { href: string; label: string }, extraClass = "") => (
    <Link key={item.href} href={item.href}
      className={`${extraClass} ${active(item.href) ? "is-active" : ""}`.trim()}
      aria-current={pathname === item.href ? "page" : undefined}
      onClick={closeMenu}>
      {labelText(item.label)}
    </Link>
  );
  return <header ref={header} onKeyDown={event=>{
    if (event.key !== "Escape") return;
    if (mobileDisclosure.current?.open && menuToggle.current?.getClientRects().length) {
      event.preventDefault();
      closeMenu();
      menuToggle.current.focus();
      return;
    }
    const openMore=event.currentTarget.querySelector<HTMLDetailsElement>(".hc-header-more[open]");
    if (openMore?.contains(event.target as Node)) {
      event.preventDefault();
      openMore.open=false;
      openMore.querySelector("summary")?.focus();
    }
  }} className={`site-header-global hc-template-header hc-liquid-glass-header${signedIn ? " hc-build25-member-header" : ""}`}>
    <Link href={onHoopFeed ? feedHome : signedIn ? roleHome.href : "/"} className="site-header-brand" aria-label={onHoopFeed ? "HoopFeed™" : "HoopCheck™ home"}>{onHoopFeed ? <span className="hc-header-feed-lockup"><svg className="hc-header-feed-artwork" viewBox="0 0 560 128" width={560} height={128} aria-hidden="true" focusable="false"><use href="/hoopfeed-header-lettering.svg#hoopfeed-artwork" /></svg></span> : <Logo variant="full" size={42} title="HoopCheck™"/>}</Link>
    {signedIn&&<HeaderAlertsLink/>}
    <details ref={mobileDisclosure} className="hc-mobile-menu-disclosure" suppressHydrationWarning>
      <summary ref={menuToggle} className="hc-mobile-menu-toggle" aria-controls="hoopcheck-primary-navigation" aria-label={drawerText("menu")}><span aria-hidden="true"/><span aria-hidden="true"/><span aria-hidden="true"/></summary>
    </details>
    <nav id="hoopcheck-primary-navigation" className="hc-header-nav" aria-label={drawerText("navigation")}>
      <div className="hc-header-links">
        <div className="hc-header-mobile-links">
          {mobileMenuLinks.map(item => navigationLink(item))}
          <details className="hc-header-mobile-group" key={`directory-${pathname}`}>
            <summary>{drawerText("directories")}</summary>
            <div className="hc-header-mobile-group-links">{visibleLinks.filter(item => directoryPaths.has(item.href)).map(item => navigationLink(item))}</div>
          </details>
          <details className="hc-header-mobile-group" key={`company-${pathname}`}>
            <summary>{drawerText("company")}</summary>
            <div className="hc-header-mobile-group-links">{visibleLinks.filter(item => companyPaths.has(item.href)).map(item => navigationLink(item))}</div>
          </details>
        </div>
        <div className="hc-header-desktop-links">
          {visibleLinks.filter(item => desktopPrimary.has(item.href)).map(item =>
            navigationLink(item, isLiveLink(item.href) ? "hc-header-wide-link" : ""))}
          <details key={pathname} className="hc-header-more">
            <summary>{drawerText("more")} <span aria-hidden="true">▾</span></summary>
            <div className="hc-header-more-panel">
              {visibleLinks.filter(item => !desktopPrimary.has(item.href)).map(item =>
                navigationLink(item, isLiveLink(item.href) ? "hc-header-compact-link" : ""))}
            </div>
          </details>
        </div>
      </div>
      <div className="hc-header-actions">
        <Link href="/search" className="hc-header-icon hc-header-mobile-action" aria-label={t("search")} onClick={closeMenu}><SearchIcon /></Link>
        {!signedIn && <Link href="/login" className="hc-signin-button" onClick={closeMenu}>{drawerText("signIn")} <span aria-hidden="true">↗</span></Link>}
        <Link href={signedIn ? "/profile" : "/login"} className={signedIn ? "hc-header-icon" : "hc-header-icon hc-header-mobile-action"} aria-label={signedIn ? nativeNavigationText(language,"Profile") : drawerText("signIn")} onClick={closeMenu}><UserIcon /></Link>
      </div>
    </nav>
  </header>;
}
