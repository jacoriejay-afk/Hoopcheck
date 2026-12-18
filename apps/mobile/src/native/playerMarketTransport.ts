import { firstPartyJsonFetch } from "./firstPartyJsonFetch";
import {createMarketTransport} from "../../../../lib/player-market/player-market-transport.mjs";
import {playerMarketQaOrigin} from "../../../../lib/player-market/player-market-qa.mjs";
import {supabase,supabaseConfigurationError} from "../lib/supabase";
// Production mobile rollout is explicit; the server and verified Premium gate remain authoritative.
const MARKET_CLIENT_ACCEPTED:boolean=process.env.EXPO_PUBLIC_HOOPCHECK_PLAYER_MARKET_ENABLED==="true";
function nativeQaConfig(){
 if(process.env.EXPO_PUBLIC_HOOPCHECK_PLAYER_MARKET_QA!=="true")return undefined;
 return {enabled:true,supabaseUrl:process.env.EXPO_PUBLIC_SUPABASE_URL,apiOrigin:process.env.EXPO_PUBLIC_HOOPCHECK_API_URL};
}
export function nativeMarketAvailability() {
 const qa=nativeQaConfig();
 const enabled=qa?Boolean(playerMarketQaOrigin(qa)):MARKET_CLIENT_ACCEPTED;
 return !enabled ? "held" : supabaseConfigurationError ? "unconfigured" : "ready";
}
export function nativeMarketTransport(ownerId:string){
 return createMarketTransport({enabled:nativeMarketAvailability()==="ready",ownerId,platform:"native",qa:nativeQaConfig(),fetcher:firstPartyJsonFetch,getSession:async()=>{
  const {data,error}=await supabase.auth.getSession();
  if(error||!data.session)return null;
  return {userId:data.session.user.id,token:data.session.access_token};
 }});
}
