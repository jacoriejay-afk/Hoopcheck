"use client";
import "../../components/player-market-court.css";
import {useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {supabase} from "../../lib/supabase";
import {PLAYER_MARKET_NAVIGATION_ACCEPTED,hasActiveMarketPremium,marketRole} from "../../lib/player-market-release";
import {webMarketAvailable,webMarketTransport} from "../../lib/player-market-web-transport";
import {marketDivision,type MarketDivision} from "../../lib/player-market/player-market-client";
import PlayerMarketPanel from "../../components/PlayerMarketPanel";
import RecruiterMarketPanel from "../../components/RecruiterMarketPanel";
import MarketAlertsPanel from "../../components/MarketAlertsPanel";
export default function Page(){
 const [marketAvailable,setMarketAvailable]=useState(false);
 useEffect(()=>setMarketAvailable(webMarketAvailable()),[]);
 if(!PLAYER_MARKET_NAVIGATION_ACCEPTED)return <main className="page-shell hc-unified-market hc-unified-pro"><div className="page-container"><section className="hero-card"><p className="eyebrow">GLOBAL RECRUITMENT</p><h1>Player Market</h1><p>Player Market is not available yet.</p><Link className="btn dark" href="/players">Return to player directory</Link></section></div></main>;
 if(!marketAvailable)return <main className="page-shell hc-unified-market hc-unified-pro"><div className="page-container"><section className="hero-card" aria-label="Player Market availability"><p className="eyebrow">GLOBAL RECRUITMENT</p><h1>Player Market</h1><p role="status">Recruiting is not available on the website yet. You can still browse the player directory.</p><Link className="btn dark" href="/players">Browse players</Link></section></div></main>;
 return <MarketAccount/>;
}
type MarketAccess = "checking" | "sign-in" | "ineligible" | "premium-required" | "unavailable" | "ready";
function MarketAccount(){
 const [account,setAccount]=useState<{id:string;role:"player"|"recruiter";division:MarketDivision}|null>(null);
 const [access,setAccess]=useState<MarketAccess>("checking");
 const [retry,setRetry]=useState(0);
 const [premiumBoardOwner,setPremiumBoardOwner]=useState<string|null>(null);
 useEffect(()=>{
  let live=true,revision=0;
  async function load(){
   const version=++revision;
   const current=()=>live&&version===revision;
   const finish=(next:MarketAccess)=>{if(current())setAccess(next);};
   setAccount(null);setPremiumBoardOwner(null);setAccess("checking");
   const deadline=window.setTimeout(()=>{if(current()){setAccess("unavailable");revision++;}},15_000);
   try{
    const {data,error}=await supabase.auth.getUser();
    if(!current())return;
    if(error){finish(error.name==="AuthSessionMissingError"?"sign-in":"unavailable");return;}
    if(!data.user||data.user.is_anonymous){finish("sign-in");return;}
    const [profile,{data:session,error:sessionError}]=await Promise.all([
     supabase.from("profiles").select("id,account_type,preferred_basketball_side").eq("id",data.user.id).maybeSingle(),
     supabase.auth.getSession(),
    ]);
    if(!current())return;
    if(profile.error||sessionError||session.session?.user.id!==data.user.id||profile.data?.id!==data.user.id){finish("unavailable");return;}
    const role=marketRole(profile.data.account_type);
    if(!role){finish("ineligible");return;}
    const membership=await supabase.from("membership_entitlements").select("plan,status,current_period_end")
     .eq("user_id",data.user.id).setHeader("Authorization","Bearer "+session.session.access_token).maybeSingle();
    const latest=await supabase.auth.getSession();
    if(!current())return;
    if(membership.error||latest.error||latest.data.session?.user.id!==data.user.id||
     latest.data.session.access_token!==session.session.access_token){finish("unavailable");return;}
    if(!hasActiveMarketPremium(membership.data)){finish("premium-required");return;}
    setAccount({id:data.user.id,role,division:marketDivision(profile.data.preferred_basketball_side)});finish("ready");
    if(process.env.NEXT_PUBLIC_HOOPCHECK_PREMIUM_RECRUITING_BOARD==="true"&&profile.data.account_type==="manager"){
     setPremiumBoardOwner(data.user.id);
    }
   }catch{finish("unavailable");}
   finally{window.clearTimeout(deadline);}
  }
  const {data:subscription}=supabase.auth.onAuthStateChange(event=>{
   if(event==="INITIAL_SESSION")return;
   revision++;setAccount(null);setPremiumBoardOwner(null);setAccess("checking");
   setTimeout(()=>{if(live)void load();},0);
  });
  void load();
  return()=>{live=false;revision++;subscription.subscription.unsubscribe();};
 },[retry]);
 const transport=useMemo(()=>account?webMarketTransport(account.id):null,[account]);
 return <main className="page-shell hc-unified-market hc-unified-pro"><div className="page-container">
  {access==="checking"?<p role="status">Checking market access…</p>:
   access==="ready"&&account&&transport?<div key={account.id}>{account.role==="player"&&<Link className="btn dark" href="/agents">Find agents &amp; scouts</Link>}<PlayerMarketPanel initialDivision={account.division} ownerId={account.id} transport={transport} canPlay={account.role==="player"} canRecruit={account.role==="recruiter"}/>{account.role==="recruiter"?<RecruiterMarketPanel transport={transport} showPremiumBoard={premiumBoardOwner===account.id}/>:<MarketAlertsPanel transport={transport}/>}</div>:
   <section className="hero-card" aria-label="Player Market access">
    <h1>Player Market</h1>
    {access==="sign-in"?<><p>Sign in to check whether your account can use Player Market.</p><Link className="btn" href="/login?returnTo=%2Fplayer-market">Sign in</Link></>:
     access==="ineligible"?<p>Player Market is not available for your account role.</p>:
     access==="premium-required"?<><p>Player Market is included with HoopCheck Premium.</p><Link href="/membership">View membership</Link></>:
     <><p role="alert">Player Market access could not be checked. Your account and applications are unchanged.</p><button type="button" className="btn" onClick={()=>setRetry(value=>value+1)}>Retry Player Market</button></>}
   </section>}
  <Link href="/players">Player directory</Link>
 </div></main>;
}
