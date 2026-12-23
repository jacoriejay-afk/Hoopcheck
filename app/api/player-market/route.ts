import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {executeMarketRequest} from "../../../lib/player-market-api.mjs";
import {MarketBodyError,readMarketRequest,createMarketServerFetch} from "../../../lib/server/player-market-http.mjs";
import {playerMarketQaDeployment} from "../../../lib/player-market/player-market-qa.mjs";
import {hasActiveMarketPremium} from "../../../lib/player-market/player-market-release";
import {verifiedMediaSessionState} from "../../../lib/native2/media-session";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};
const deny=(status:number,error:string,code?:string)=>NextResponse.json({ok:false,error,...(code?{code}:{})},{status,headers});
const failures = {
 "sign-in":[401,"Sign in to continue."],
 verify:[403,"Finish account verification or two-step authentication before using Player Market."],
 restricted:[403,"Player Market is not available for this account."],
 premium:[403,"Player Market requires an active HoopCheck Premium membership."],
 unavailable:[503,"Player Market access could not be verified. Try again."],
} as const;
type Failure=keyof typeof failures;
const denyAccess=(code:Failure)=>{const [status,error]=failures[code];return deny(status,error,code);};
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
 if(!enabled)return deny(503,"Player Market is not available yet.","held");
 const token=request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
 if(!token||token.length>8192)return deny(401,"Sign in to continue.");
 if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return deny(415,"JSON required.");
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return denyAccess("unavailable");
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
 const state:{failure:Failure|null;initiating:{authenticated:true;role:string;owner:string}|null}={failure:null,initiating:null};
 function accessDenied(reason:Failure){
  state.failure=reason;
  return null;
 }
 async function authorize(jwt:string){
  if(jwt!==token)return accessDenied("sign-in");
  if(signal.aborted)return accessDenied("unavailable");
  const {data,error}=await client.auth.getUser(jwt);
  if(error)return accessDenied(error.status===401||error.status===403||error.name==="AuthSessionMissingError"?"sign-in":"unavailable");
  if(!data.user)return accessDenied("sign-in");
  const session=await verifiedMediaSessionState(client,jwt,data.user);
  if(session!=="allowed")return accessDenied(session);
  const [profile,membership]=await Promise.all([
   client.from("profiles").select("id,account_type,is_adult,moderation_status").eq("id",data.user.id).maybeSingle(),
   client.from("membership_entitlements").select("plan,status,current_period_end").eq("user_id",data.user.id).maybeSingle(),
  ]);
  if(membership.error||profile.error)return accessDenied("unavailable");
  if(profile.data?.id!==data.user.id||profile.data.is_adult!==true||profile.data.moderation_status!=="normal"||typeof profile.data.account_type!=="string")return accessDenied("restricted");
  if(!hasActiveMarketPremium(membership.data))return accessDenied("premium");
  return {authenticated:true as const,role:profile.data.account_type,owner:data.user.id};
 }
 const scoutBoardEnabled=()=>process.env.PLAYER_MARKET_SCOUT_BOARD_ENABLED==="true";
 const result=await executeMarketRequest({
  enabled,scoutBoardEnabled:scoutBoardEnabled(),token,payload,
  authenticate:async (jwt:string)=>{
   state.initiating=await authorize(jwt);return state.initiating;
  },
  execute:async (jwt:string,operation:unknown)=>{
   const current=await authorize(jwt);
   if(signal.aborted||!state.initiating||!current||current.owner!==state.initiating.owner||current.role!==state.initiating.role)return {data:null,error:"Authorization changed"};
   if(operation&&typeof operation==="object"&&"action" in operation&&["discover_division","jobs_division"].includes(String(operation.action))&&process.env.PLAYER_MARKET_DIVISIONS_ENABLED!=="true")return {data:null,error:"Division filtering unavailable"};
   return client.rpc("player_market_execute",{p_operation:operation});
  },
  confirmScoutRead:async(jwt:string)=>{
   if(!scoutBoardEnabled()||signal.aborted||!state.initiating)return false;
   const current=await authorize(jwt);
   return scoutBoardEnabled()&&!signal.aborted&&!!current&&current.owner===state.initiating.owner&&current.role===state.initiating.role;
  },
 });
 if(signal.aborted)return deny(503,"Market request could not be confirmed. Refresh before retrying.","unconfirmed");
 if(state.failure)return denyAccess(state.failure);
 if(result.status===403)return denyAccess("restricted");
 if(result.status===503)return deny(503,"Player Market could not confirm this request. Refresh before retrying.","unconfirmed");
 return NextResponse.json(result.body,{status:result.status,headers});
}

