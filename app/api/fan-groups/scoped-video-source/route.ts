import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {readJsonBody,RequestBodyError} from "../../../../lib/server/read-json-body";
import {issueScopedVideoSource} from "../../../../lib/server/scoped-group-video-source.mjs";
export const runtime="nodejs";
const fail=(status:number)=>NextResponse.json({ok:false,message:"Group video upload unavailable or requires reconciliation."},{status,headers:{"Cache-Control":"private, no-store"}});
export async function POST(request:Request){
 if(process.env.HOOPCHECK_SCOPED_VIDEO_UPLOAD_ACCEPTED!=="true"||process.env.HOOPCHECK_SCOPED_VIDEO_SOURCE_PROVIDER_ACCEPTED!=="true")return fail(503);
 const token=(request.headers.get("authorization")??"").match(/^Bearer ([^\s]+)$/i)?.[1];
 if(!token||token.length>8192)return fail(401);
 const url=process.env.SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL,publicKey=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!publicKey||!service)return fail(503);
 try{
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}}),caller=createClient(url,publicKey,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+token}}});
  const auth=await admin.auth.getUser(token);if(auth.error||!auth.data.user||request.signal.aborted)return fail(401);
  const raw=await readJsonBody(request,16384);
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return fail(400);
  const v=raw as Record<string,unknown>,keys=["directory","clubId","groupId","requestId","caption","byteCount","sha256"];
  if(Object.keys(v).length!==keys.length||!keys.every(k=>Object.hasOwn(v,k))||(v.directory!=="men"&&v.directory!=="women")||typeof v.clubId!=="string"||typeof v.groupId!=="string"||typeof v.requestId!=="string"||typeof v.caption!=="string"||typeof v.byteCount!=="number"||typeof v.sha256!=="string")return fail(400);
  const data=await issueScopedVideoSource({admin,caller,actorId:auth.data.user.id,scope:{directory:v.directory,clubId:v.clubId,groupId:v.groupId},requestId:v.requestId,caption:v.caption,byteCount:v.byteCount,sha256:v.sha256,signal:request.signal});
  return NextResponse.json({ok:true,...data},{status:201,headers:{"Cache-Control":"private, no-store"}});
 }catch(error){return fail(error instanceof RequestBodyError?error.status:409);}
}
