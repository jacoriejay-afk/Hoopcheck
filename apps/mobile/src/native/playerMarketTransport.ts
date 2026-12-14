import { firstPartyJsonFetch } from "./firstPartyJsonFetch";
import {createMarketTransport} from "../../../../lib/player-market/player-market-transport.mjs";
import {supabase,supabaseConfigurationError} from "../lib/supabase";
const MARKET_CLIENT_ACCEPTED:boolean=false;
export function nativeMarketAvailability() {
 return !MARKET_CLIENT_ACCEPTED ? "held" : supabaseConfigurationError ? "unconfigured" : "ready";
}
export function nativeMarketTransport(ownerId:string){
 return createMarketTransport({enabled:nativeMarketAvailability()==="ready",ownerId,platform:"native",fetcher:firstPartyJsonFetch,getSession:async()=>{
  const {data,error}=await supabase.auth.getSession();
  if(error||!data.session)return null;
  return {userId:data.session.user.id,token:data.session.access_token};
 }});
}
