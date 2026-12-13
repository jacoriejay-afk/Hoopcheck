import { fetch as expoFetch } from "expo/fetch";
import {createMarketTransport} from "../../../../lib/player-market/player-market-transport.mjs";
import {supabase,supabaseConfigurationError} from "../lib/supabase";
const MARKET_CLIENT_ACCEPTED:boolean=false;
export function nativeMarketTransport(ownerId:string){
 return createMarketTransport({enabled:MARKET_CLIENT_ACCEPTED&&!supabaseConfigurationError,ownerId,platform:"native",apiOrigin:process.env.EXPO_PUBLIC_HOOPCHECK_API_URL,fetcher:(url,init)=>expoFetch(url,{...init,credentials:"omit",redirect:"error",headers:{...init.headers,"Cache-Control":"no-store"}}),getSession:async()=>{
  const {data,error}=await supabase.auth.getSession();
  if(error||!data.session)return null;
  return {userId:data.session.user.id,token:data.session.access_token};
 }});
}
