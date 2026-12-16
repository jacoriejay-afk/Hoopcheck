import {createMarketTransport} from "./player-market-transport.mjs";
import {playerMarketQaOrigin} from "./player-market/player-market-qa.mjs";
import {supabase} from "./supabase";
// This is a hard release hold, not an environment-only switch.
export const MARKET_CLIENT_ACCEPTED:boolean=false;
function webQaConfig(){
 if(process.env.NEXT_PUBLIC_HOOPCHECK_PLAYER_MARKET_QA!=="true")return undefined;
 return {enabled:true,supabaseUrl:process.env.NEXT_PUBLIC_SUPABASE_URL,apiOrigin:globalThis.location?.origin};
}
export function webMarketAvailable(){
 const qa=webQaConfig();
 return qa?Boolean(playerMarketQaOrigin(qa)):MARKET_CLIENT_ACCEPTED;
}
export function webMarketTransport(ownerId:string){
 const qa=webQaConfig();
 return createMarketTransport({enabled:webMarketAvailable(),qa,ownerId,platform:"web",fetcher:fetch,getSession:async()=>{
  const {data,error}=await supabase.auth.getSession();
  if(error||!data.session)return null;
  return {userId:data.session.user.id,token:data.session.access_token};
 }});
}
