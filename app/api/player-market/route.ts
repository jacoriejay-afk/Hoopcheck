import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {executeMarketRequest} from "../../../lib/player-market-api.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};
const deny=(status:number,error:string)=>NextResponse.json({ok:false,error},{status,headers});
// Hard hold until the actual-baseline authorization/role, MFA and quota gates
// pass. Environment variables alone cannot activate this candidate.
const MARKET_DATABASE_ACCEPTED:boolean=false;
export async function POST(request:Request){
 const enabled=MARKET_DATABASE_ACCEPTED&&process.env.PLAYER_MARKET_ENABLED==="true";
 if(!enabled)return deny(503,"Player Market is not available yet.");
 const token=request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
 if(!token||token.length>8192)return deny(401,"Sign in to continue.");
 if(!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return deny(415,"JSON required.");
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return deny(503,"Player Market is not available yet.");
 let payload:unknown;
 try{
  const reader=request.body?.getReader();if(!reader)return deny(400,"Invalid request.");
  const decoder=new TextDecoder("utf-8",{fatal:true});let raw="",bytes=0;
  while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>16384){await reader.cancel();return deny(413,"Request too large.");}raw+=decoder.decode(value,{stream:true});}
  raw+=decoder.decode();payload=JSON.parse(raw);
 }catch{return deny(400,"Invalid request.");}
 const client=createClient(url,key,{global:{headers:{Authorization:"Bearer "+token}},auth:{autoRefreshToken:false,persistSession:false}});
 const result=await executeMarketRequest({
  enabled,token,payload,
  authenticate:async (jwt:string)=>{
   const {data,error}=await client.auth.getUser(jwt);if(error||!data.user||data.user.is_anonymous)return null;
   const profile=await client.from("profiles").select("id,account_type").eq("id",data.user.id).maybeSingle();
   if(profile.error||profile.data?.id!==data.user.id)return null;
   return {authenticated:true,role:profile.data.account_type};
  },
  execute:async (_jwt:string,operation:unknown)=>client.rpc("player_market_execute",{p_operation:operation}),
 });
 return NextResponse.json(result.body,{status:result.status,headers});
}
