"use client";
import {useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {supabase} from "../../lib/supabase";
import {PLAYER_MARKET_NAVIGATION_ACCEPTED,marketRole} from "../../lib/player-market-release";
import {webMarketTransport} from "../../lib/player-market-web-transport";
import PlayerMarketPanel from "../../components/PlayerMarketPanel";
import RecruiterMarketPanel from "../../components/RecruiterMarketPanel";
import MarketAlertsPanel from "../../components/MarketAlertsPanel";
export default function Page(){
 if(!PLAYER_MARKET_NAVIGATION_ACCEPTED)return <main className="page-shell hc-unified-market hc-unified-pro"><div className="page-container"><section className="hero-card"><p className="eyebrow">GLOBAL RECRUITMENT</p><h1>Player Market</h1><p>Player Market is not available yet.</p><Link className="btn dark" href="/players">Return to player directory</Link></section></div></main>;
 return <MarketAccount/>;
}
function MarketAccount(){
 const [account,setAccount]=useState<{id:string;role:"player"|"recruiter"}|null>(null),[ready,setReady]=useState(false);
 useEffect(()=>{let live=true;let revision=0;
 async function load(){const version=++revision;setAccount(null);setReady(false);
 try{const {data,error}=await supabase.auth.getUser();if(error||!data.user||data.user.is_anonymous)return;
 const profile=await supabase.from("profiles").select("id,account_type").eq("id",data.user.id).maybeSingle();
 const {data:session}=await supabase.auth.getSession();const role=marketRole(profile.data?.account_type);
 if(live&&version===revision&&role&&!profile.error&&profile.data?.id===data.user.id&&session.session?.user.id===data.user.id)setAccount({id:data.user.id,role});
 }catch{}finally{if(live&&version===revision)setReady(true);}}
 const {data:subscription}=supabase.auth.onAuthStateChange(()=>{revision++;setAccount(null);setReady(false);setTimeout(()=>{if(live)void load();},0);});
 void load();return()=>{live=false;revision++;subscription.subscription.unsubscribe();};
 },[]);
 const transport=useMemo(()=>account?webMarketTransport(account.id):null,[account]);
 return <main className="page-shell hc-unified-market hc-unified-pro"><div className="page-container">{!ready?<p role="status">Checking market access…</p>:!account||!transport?<p role="alert">Sign in with an eligible account to use Player Market.</p>:<div key={account.id}><PlayerMarketPanel transport={transport} canPlay={account.role==="player"} canRecruit={account.role==="recruiter"}/>{account.role==="recruiter"?<RecruiterMarketPanel transport={transport}/>:<MarketAlertsPanel transport={transport}/>}</div>}<Link href="/players">Player directory</Link></div></main>;
}
