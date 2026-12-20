import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {verifiedMediaSessionState} from "../../../../lib/native2/media-session";
import {createMarketServerFetch,MarketBodyError,readMarketRequest} from "../../../../lib/server/player-market-http.mjs";
import {confirmedFanGroupPending,executeFanGroupCreditMutation,parseFanGroupPendingQuery} from "../../../../lib/team-hq/fan-group-credit-mutation.mjs";

export const runtime="nodejs";
export const dynamic="force-dynamic";
// No launch or caller-supplied override; reviewed scoped DB and signed acceptance first.
const FAN_GROUP_CREDITS_SERVER_ACCEPTED:boolean=false;
const headers={"Cache-Control":"private, no-store","Vary":"Authorization"};
const deny=(status:number,error:string)=>NextResponse.json({ok:false,error},{status,headers});

export async function POST(request:Request){
 if(!FAN_GROUP_CREDITS_SERVER_ACCEPTED)return deny(503,"Fan Group credits are not available yet.");
 const token=request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
 if(!token||token.length>8192)return deny(401,"Sign in to continue.");
 if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return deny(415,"JSON required.");
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key?.startsWith("sb_publishable_"))return deny(503,"Fan Group credits are not available yet.");
 const signal=AbortSignal.any([request.signal,AbortSignal.timeout(12000)]);
 let payload:unknown;
 try{payload=await readMarketRequest(request,signal);}
 catch(error){return error instanceof MarketBodyError&&error.status===413?deny(413,"Request too large."):deny(400,"Invalid Fan Group request.");}
 try{
  const client=createClient(url,key,{global:{headers:{Authorization:"Bearer "+token},fetch:createMarketServerFetch(url,signal)},auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}});
  const result=await executeFanGroupCreditMutation({
   enabled:FAN_GROUP_CREDITS_SERVER_ACCEPTED,token,payload,signal,
   authorize:async jwt=>{
    const {data,error}=await client.auth.getUser(jwt);
    return !signal.aborted&&!error&&!!data.user&&await verifiedMediaSessionState(client,jwt,data.user)==="allowed";
   },
   // The same verified bearer invokes one fixed RPC; membership/post/nonce and
   // actor are evaluated atomically in the DB. No privileged client or retry.
   rpc:(args,_jwt,rpcSignal)=>{
    if(args.p_action==="invite"){
     const {p_directory,p_club,p_group,p_post,p_recipient_capability}=args;
     // Review-only RPC contract: the signed resolver/consume/opt-in recheck
     // and invite write must be one transaction, with no raw-ID fallback.
     return client.rpc("fan_group_scoped_invite_by_capability",
      {p_directory,p_club,p_group,p_post,p_recipient_capability}).abortSignal(rpcSignal);
    }
    return client.rpc("fan_group_scoped_credit_mutate",args).abortSignal(rpcSignal);
   },
  });
  return NextResponse.json(result.body,{status:result.status,headers});
 }catch{return deny(503,"Fan Group request could not be confirmed.");}
}

export async function GET(request:Request){
 if(!FAN_GROUP_CREDITS_SERVER_ACCEPTED)return deny(503,"Fan Group credits are not available yet.");
 const token=request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
 if(!token||token.length>8192)return deny(401,"Sign in to continue.");
 const args=parseFanGroupPendingQuery(request.url);
 if(!args)return deny(400,"Invalid Fan Group request.");
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key?.startsWith("sb_publishable_"))return deny(503,"Fan Group credits are not available yet.");
 const signal=AbortSignal.any([request.signal,AbortSignal.timeout(12000)]);
 try{
  const client=createClient(url,key,{global:{headers:{Authorization:"Bearer "+token},fetch:createMarketServerFetch(url,signal)},auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}});
  const {data:auth,error:authError}=await client.auth.getUser(token);
  if(signal.aborted||authError||!auth.user||await verifiedMediaSessionState(client,token,auth.user)!=="allowed")return deny(403,"Fan Group action unavailable.");
  const {data,error}=await client.rpc("fan_group_scoped_pending_credit",args).abortSignal(signal);
  if(error?.code==="42501")return deny(403,"Fan Group action unavailable.");
  if(signal.aborted||error)return deny(503,"Fan Group request could not be confirmed.");
  const fresh=await client.auth.getUser(token);
  if(signal.aborted||fresh.error||fresh.data.user?.id!==auth.user.id||
    await verifiedMediaSessionState(client,token,fresh.data.user)!=="allowed"||signal.aborted)return deny(403,"Fan Group action unavailable.");
  const confirmed=confirmedFanGroupPending(data);
  return confirmed?NextResponse.json(confirmed,{headers}):deny(503,"Fan Group request could not be confirmed.");
 }catch{return deny(503,"Fan Group request could not be confirmed.");}
}
