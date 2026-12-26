import { nativeEnvironment } from "../lib/runtimeEnvironment.ts";
import { nativeCapabilityAllowed } from "../lib/reviewCapabilityBoundary";
import type { MarketTransport } from "../../../../lib/player-market/player-market-client";
import { firstPartyJsonFetch } from "./firstPartyJsonFetch";
import {createMarketTransport} from "../../../../lib/player-market/player-market-transport.mjs";
import {playerMarketQaOrigin} from "../../../../lib/player-market/player-market-qa.mjs";
import {supabase,supabaseConfigurationError} from "../lib/supabase";
// Production mobile rollout is explicit; the server and verified Premium gate remain authoritative.
const MARKET_CLIENT_ACCEPTED:boolean=process.env.EXPO_PUBLIC_HOOPCHECK_PLAYER_MARKET_ENABLED==="true";
function nativeQaConfig(){
 if(process.env.EXPO_PUBLIC_HOOPCHECK_PLAYER_MARKET_QA!=="true")return undefined;
 return {enabled:true,supabaseUrl:nativeEnvironment().supabaseUrl,apiOrigin:nativeEnvironment().apiOrigin};
}
export function nativeMarketAvailability() {
 // The established private Market QA route targets a DIFFERENT test project.
 // Review context must not reuse its credentials, production endpoint or flags.
 if(!nativeCapabilityAllowed(nativeEnvironment(),"player-market"))return "held";
 const qa=nativeQaConfig();
 const enabled=qa?Boolean(playerMarketQaOrigin(qa)):MARKET_CLIENT_ACCEPTED;
 return !enabled ? "held" : supabaseConfigurationError ? "unconfigured" : "ready";
}
export function nativeMarketTransport(ownerId:string):MarketTransport{
 if(!nativeCapabilityAllowed(nativeEnvironment(),"player-market"))return async()=>({ok:false,error:"Player Market is not available in the isolated review environment."});
 return createMarketTransport({enabled:nativeMarketAvailability()==="ready",ownerId,platform:"native",qa:nativeQaConfig(),fetcher:firstPartyJsonFetch,getSession:async()=>{
  const {data,error}=await supabase.auth.getSession();
  if(error||!data.session)return null;
  return {userId:data.session.user.id,token:data.session.access_token};
 }});
}
