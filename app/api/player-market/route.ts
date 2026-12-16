import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {executeMarketRequest} from "../../../lib/player-market-api.mjs";
import {MarketBodyError,readMarketRequest,createMarketServerFetch} from "../../../lib/server/player-market-http.mjs";
import {playerMarketQaDeployment} from "../../../lib/player-market/player-market-qa.mjs";
import {hasActiveMarketPremium} from "../../../lib/player-market/player-market-release";
import {native2MediaSessionAllowed} from "../../../lib/native2/media-session";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};
const deny=(status:number,error:string)=>NextResponse.json({ok:false,error},{status,headers});
// Production restricted executor accepted on 2026-12-09. The runtime
// environment switch remains an independent emergency stop.
const MARKET_DATABASE_ACCEPTED:boolean=true;
export async function POST(request:Request){
 const privateQa=process.env.PLAYER_MARKET_PRIVATE_QA==="true";
 const qaMatches=()=>playerMarketQaDeployment({
  enabled:process.env.VERCEL_ENV==="preview",
  supabaseUrl:process.env.NEXT_PUBLIC_SUPABASE_URL,
  deployment:process.env.VERCEL_URL,
  requestUrl:request.url,
 });
 const preview=process.env.VERCEL_ENV==="preview";
 const enabled=MARKET_DATABASE_ACCEPTED&&process.env.PLAYER_MARKET_ENABLED==="true"&&(preview||privateQa?privateQa&&qaMatches():true);
 if(!enabled)return deny(503,"Player Market is not available yet.");
 const token=request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
 if(!token||token.length>8192)return deny(401,"Sign in to continue.");
 if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return deny(415,"JSON required.");
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return deny(503,"Player Market is not available yet.");
 const signal=AbortSignal.any([request.signal,AbortSignal.timeout(14000)]);
 let payload:unknown;
 try{payload=await readMarketRequest(request,signal);}
 catch(error){
  if(error instanceof MarketBodyError&&error.status===413)return deny(413,"Request too large.");
  return deny(400,"Invalid or expired request.");
 }
 if(signal.aborted)return deny(400,"Invalid or expired request.");
 const client=createClient(url,key,{global:{headers:{Authorization:"Bearer "+token},fetch:createMarketServerFetch(url,signal)},auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}});
 // Defense in depth: the private dispatcher remains authoritative. A
 // revoked session, unconfirmed identity or ineligible profile must never
 // reach it through this HTTP boundary.
 async function authorize(jwt:string){
  if(jwt!==token||signal.aborted)return null;
  const {data,error}=await client.auth.getUser(jwt);
  if(error||!data.user||!await native2MediaSessionAllowed(client,jwt,data.user))return null;
  const [profile,membership]=await Promise.all([
   client.from("profiles").select("id,account_type,is_adult,moderation_status").eq("id",data.user.id).maybeSingle(),
   client.from("membership_entitlements").select("plan,status,current_period_end").eq("user_id",data.user.id).maybeSingle(),
  ]);
  if(membership.error||!hasActiveMarketPremium(membership.data))return null;
  if(profile.error||profile.data?.id!==data.user.id||profile.data.is_adult!==true||profile.data.moderation_status!=="normal"||typeof profile.data.account_type!=="string")return null;
  return {authenticated:true as const,role:profile.data.account_type,owner:data.user.id};
 }
 let initiating:Awaited<ReturnType<typeof authorize>>=null;
 const result=await executeMarketRequest({
  enabled,token,payload,
  authenticate:async (jwt:string)=>{
   initiating=await authorize(jwt);return initiating;
  },
  execute:async (jwt:string,operation:unknown)=>{
   const current=await authorize(jwt);
   if(signal.aborted||!initiating||!current||current.owner!==initiating.owner||current.role!==initiating.role)return {data:null,error:"Authorization changed"};
   return client.rpc("player_market_execute",{p_operation:operation});
  },
 });
 if(signal.aborted)return deny(503,"Market request could not be confirmed. Refresh before retrying.");
 return NextResponse.json(result.body,{status:result.status,headers});
}
