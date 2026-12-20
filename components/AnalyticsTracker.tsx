"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { getCachedSession, supabase } from "../lib/supabase";
import { canonicalAnalyticsWebView } from "../lib/analytics/canonical-web-view";

export default function AnalyticsTracker(){
 const pathname=usePathname();
 useEffect(()=>{
   let active=true;
   const route=canonicalAnalyticsWebView(pathname);
   const timer = window.setTimeout(() => (async()=>{
     const {data:{session}}=await getCachedSession();
     const user=session?.user;
     if(!active||!user)return;
     await supabase.rpc("touch_last_seen");
     if(!active||!route)return;
     await supabase.from("analytics_events").insert({user_id:user.id,event_name:"page_view",path:route,metadata:{source:"web"}});
   })(), 1200);
   return()=>{active=false;window.clearTimeout(timer);};
 },[pathname]);
 return null;
}
