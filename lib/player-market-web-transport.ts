import {createMarketTransport} from "./player-market-transport.mjs";
import {supabase} from "./supabase";
// This is a hard release hold, not an environment-only switch.
export const MARKET_CLIENT_ACCEPTED:boolean=false;
export function webMarketTransport(ownerId:string){
 return createMarketTransport({enabled:MARKET_CLIENT_ACCEPTED,ownerId,platform:"web",fetcher:fetch,getSession:async()=>{
  const {data,error}=await supabase.auth.getSession();
  if(error||!data.session)return null;
  return {userId:data.session.user.id,token:data.session.access_token};
 }});
}
