import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {readJsonBody,RequestBodyError} from "../../../../lib/server/read-json-body";
import {issueScopedVideoSource} from "../../../../lib/server/scoped-group-video-source.mjs";
import { downloadScopedGroupVideo } from "../../../../lib/server/scoped-group-video-worker.mjs";
import { readScopedGroupVideo, scopedVideoPlaybackEnabled } from "../../../../lib/server/scoped-group-video-playback.mjs";
export const runtime="nodejs";
const fail=(status:number)=>NextResponse.json({ok:false,message:"Group video upload unavailable or requires reconciliation."},{status,headers:{"Cache-Control":"private, no-store"}});
async function handleSourceRequest(request:Request, discard:boolean){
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
  if(Object.keys(v).length!==keys.length||!keys.every(k=>Object.hasOwn(v,k))||(v.directory!=="men"&&v.directory!=="women")||typeof v.clubId!=="string"||!uuid.test(v.clubId)||typeof v.groupId!=="string"||!uuid.test(v.groupId)||typeof v.requestId!=="string"||!uuid.test(v.requestId)||typeof v.caption!=="string"||typeof v.byteCount!=="number"||typeof v.sha256!=="string")return fail(400);
  if(discard){
   const result=await caller.rpc("fan_group_scoped_discard_video",{
    p_directory:v.directory,p_club:v.clubId,p_group:v.groupId,p_request:v.requestId,
    p_caption:v.caption,p_bytes:v.byteCount,p_sha:v.sha256,
   }).abortSignal(AbortSignal.any([request.signal,AbortSignal.timeout(10000)]));
   if(result.error||result.data!==true||request.signal.aborted)return fail(409);
   return NextResponse.json({
    ok:true,status:"discarded",directory:v.directory,clubId:v.clubId,groupId:v.groupId,
    requestId:v.requestId,userId:auth.data.user.id,
   },{headers:{"Cache-Control":"private, no-store"}});
  }
  const data=await issueScopedVideoSource({admin,caller,actorId:auth.data.user.id,scope:{directory:v.directory,clubId:v.clubId,groupId:v.groupId},requestId:v.requestId,caption:v.caption,byteCount:v.byteCount,sha256:v.sha256,signal:request.signal});
  return NextResponse.json({ok:true,...data},{status:201,headers:{"Cache-Control":"private, no-store"}});
 }catch(error){return fail(error instanceof RequestBodyError?error.status:409);}
}

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function POST(request:Request){return handleSourceRequest(request,false);}
export function DELETE(request:Request){return handleSourceRequest(request,true);}
export async function GET(request: Request) {
 if (!scopedVideoPlaybackEnabled(process.env)) return fail(404);
 try {
  const params = new URL(request.url).searchParams;
  const keys = ["directory","clubId","groupId","submissionId","mode"];
  if (Array.from(params.keys()).length !== keys.length || keys.some(key => params.getAll(key).length !== 1)) return fail(404);
  const directory=params.get("directory"),clubId=params.get("clubId"),groupId=params.get("groupId"),submissionId=params.get("submissionId"),mode=params.get("mode");
  if ((directory!=="men"&&directory!=="women") || !clubId || !uuid.test(clubId) || !groupId || !uuid.test(groupId) ||
    !submissionId || !uuid.test(submissionId) || (mode!=="member"&&mode!=="review")) return fail(404);
  const scope = {directory,clubId,groupId,submissionId,mode} as const;
  const token=(request.headers.get("authorization")??"").match(/^Bearer ([^\s]+)$/i)?.[1];
  const url=process.env.SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!token || token.length>8192 || !url || !key || request.signal.aborted) return fail(404);
  const caller=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+token}}});
  const identity=await caller.auth.getUser(token);
  const viewerId=identity.data.user?.id;
  if (identity.error || !viewerId) return fail(404);
  const signal=AbortSignal.any([request.signal,AbortSignal.timeout(60000)]);
  const bytes=await readScopedGroupVideo({
   scope,viewerId,signal,
   proof:async()=>{
    const result=await caller.rpc("fan_group_scoped_video_read_proof",{p_directory:directory,p_club:clubId,p_group:groupId,p_submission:submissionId,p_mode:mode}).abortSignal(signal);
    if (result.error) throw Error("Video unavailable");
    return result.data;
   },
   download:proof=>downloadScopedGroupVideo(proof,process.env,fetch,signal),
  });
  return new Response(new Blob([new Uint8Array(bytes)]).stream(),{headers:{
   "Content-Type":"video/mp4","Content-Length":String(bytes.byteLength),
   "Cache-Control":"private, no-store","Vary":"Authorization","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox",
  }});
 } catch { return fail(404); }
}
