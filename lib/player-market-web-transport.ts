import {createMarketTransport} from "./player-market-transport.mjs";
import {playerMarketQaOrigin} from "./player-market/player-market-qa.mjs";
import {supabase} from "./supabase";
// Signed web acceptance is separate from the private native release.
export const MARKET_CLIENT_ACCEPTED:boolean=true;
const canonicalMarketOrigin = "https://hoopcheck.online";
function webQaConfig(){
 if(process.env.NEXT_PUBLIC_HOOPCHECK_PLAYER_MARKET_QA!=="true")return undefined;
 return {enabled:true,supabaseUrl:process.env.NEXT_PUBLIC_SUPABASE_URL,apiOrigin:globalThis.location?.origin};
}
export function webMarketAvailable(){
 const qa=webQaConfig();
 if(qa)return Boolean(playerMarketQaOrigin(qa));
 return MARKET_CLIENT_ACCEPTED&&process.env.NEXT_PUBLIC_HOOPCHECK_PLAYER_MARKET_WEB_ENABLED==="true"&&
  globalThis.location?.origin===canonicalMarketOrigin;
}
export function webMarketTransport(ownerId:string){
 const qa=webQaConfig();
 return createMarketTransport({enabled:webMarketAvailable(),qa,ownerId,platform:"web",fetcher:(input:RequestInfo|URL,init?:RequestInit)=>globalThis.fetch(input,init),getSession:async()=>{
  const {data,error}=await supabase.auth.getSession();
  if(error||!data.session)return null;
  return {userId:data.session.user.id,token:data.session.access_token};
 }});
}
