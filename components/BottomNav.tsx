"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { usePathname } from "next/navigation";
import { useAuthState } from "./AuthProvider";
import { useLanguage } from "./LanguageProvider";

import {readUnreadNotificationCount,verifiedAlertSession,withAlertDeadline} from "../apps/mobile/src/native/notifications";
import {PRIVATE_GROUP_ALERTS_CHANGED} from "../lib/mobile-copy/private-group-notification-copy";
import { getWebTabOwner } from "../lib/web-tab-owner.mjs";

const items = [
  ["/", "home", "Home"],
  ["/feed", "hoopFeed", "HoopFeed"],
  ["/search", "search", "Search"],
  ["/notifications", "alerts", "Alerts"],
  ["/profile", "account", "Account"],
] as const;

const feedItems = [items[0],items[1],["/feed#hoopcam","hoopFeed","HoopCam"] as const,items[3],items[4]] as const;
type TabLabel = (typeof items)[number][2] | "HoopCam";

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
    case "HoopCam":
      return <svg {...svgProps}><path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="3.5"/></svg>;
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
  const [identity,setIdentity]=useState<{owner:string;role:string|null}|null>(null);
  const [badge,setBadge]=useState<{owner:string;count:number}|null>(null);
  const accountType=signedIn&&identity?.owner===userId?identity.role:null;
  const accountTypeLoading=Boolean(userId&&identity?.owner!==userId);
  const unread=signedIn&&badge?.owner===userId?badge.count:0;
  useEffect(()=>{
    let active=true;
    setIdentity(null);
    if(!userId||!signedIn)return;
    void supabase.from("profiles").select("account_type").eq("id",userId).maybeSingle().then(({data,error})=>{
      if(active)setIdentity({owner:userId,role:error?null:data?.account_type||null});
    });
    return ()=>{active=false;};
  },[signedIn,userId]);
  useEffect(()=>{
    let active=true,revision=0;
    // Preserve the current owner's verified badge while refreshing on route changes.
    // The render-time owner fence still hides other accounts' data immediately.
    if(!signedIn||!userId){setBadge(null);return;}
    const uid=userId;
    async function refresh(){
      if(document.visibilityState!=="visible")return;
      const current=++revision;
      try{
        const count=await withAlertDeadline(async signal=>{
          const scope=await verifiedAlertSession(supabase,signal,uid);
          return readUnreadNotificationCount(supabase,scope);
        });
        if(active&&current===revision)setBadge({owner:uid,count});
      }catch{if(active&&current===revision)setBadge(null);}
    }
    void refresh();
    window.addEventListener("focus",refresh);
    window.addEventListener(PRIVATE_GROUP_ALERTS_CHANGED,refresh);
    window.addEventListener("hoopcheck:alerts-changed",refresh);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{
      active=false;revision++;
      window.removeEventListener("focus",refresh);
      window.removeEventListener(PRIVATE_GROUP_ALERTS_CHANGED,refresh);
      window.removeEventListener("hoopcheck:alerts-changed",refresh);
      document.removeEventListener("visibilitychange",refresh);
    };
  },[signedIn,userId,pathname]);

  if (!signedIn || pathname.startsWith("/admin")) return null;

  const activeTab = getWebTabOwner(pathname);
  const socialDock=pathname==="/feed"&&accountType==="player";
  return (
    <nav className="bottom-nav hc-bottom-tab-bar hc-mobile-tabbar-repair hc-lm2f-bottom-nav hc-liquid-glass-nav hc-unified-tabbar" aria-label="Mobile navigation">
      {(socialDock?feedItems:items).map(([href, translationKey, label]) => {
        const destination = href === "/" ? "/dashboard" : href === "/feed" && accountType === "fan" ? "/fan-feed" : href;
        const feedResolving = href === "/feed" && accountTypeLoading;
        const active = activeTab === label;
        return (
          <Link
            key={href}
            href={destination}
            className={"hc-lm2f-tab hc-smooth-press"+(active?" active":"")+(label==="HoopCam"?" hc-social-camera-tab":"")}
            aria-current={active ? "page" : undefined}
            aria-disabled={feedResolving ? true : undefined}
            onClick={label==="HoopCam"?(event)=>{event.preventDefault();window.dispatchEvent(new Event("hoopcheck:open-feed-camera"));}:feedResolving ? (event) => event.preventDefault() : undefined}
          >
            <span className="hc-lm2f-tab-icon" style={{position:"relative"}}><TabIcon label={label} />{label==="Alerts"&&unread>0?<span aria-label={String(unread)+" "+t("alerts")} style={{position:"absolute",insetInlineEnd:-12,top:-6,minWidth:18,height:18,borderRadius:999,padding:"0 4px",background:"#ff5a1f",color:"#171717",fontSize:10,fontWeight:800,lineHeight:"18px",textAlign:"center"}}>{unread>99?"99+":unread}</span>:null}</span>
            <span className="hc-lm2f-tab-label">{label==="HoopCam"?"HoopCam":translationKey === "hoopFeed" ? (accountType === "fan" ? "FAN HQ" : "HoopFeed") : t(translationKey)}</span>
            {active && <span className="hc-lm2f-active-indicator" aria-hidden="true" />}
          </Link>
        );
      })}
    </nav>
  );
}
