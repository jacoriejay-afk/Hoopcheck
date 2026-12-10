import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {readScopedPhoto} from "../../../../lib/server/scoped-group-photo-provider.mjs";
export const runtime="nodejs";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const fail=()=>NextResponse.json({ok:false,message:"Group photo unavailable."},{status:404,headers:{"Cache-Control":"private, no-store"}});
const exact=(v:unknown,keys:string[])=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export async function GET(request:Request){
 if(process.env.HOOPCHECK_SCOPED_PHOTO_READ_ACCEPTED!=="true"||process.env.HOOPCHECK_SCOPED_PHOTO_PROVIDER_ACCEPTED!=="true")return fail();
 const token=(request.headers.get("authorization")??"").match(/^Bearer ([^\s]+)$/i)?.[1];
 if(!token||token.length>8192)return fail();
 const url=process.env.SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL,publicKey=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!publicKey||!service)return fail();
 try{
  const params=new URL(request.url).searchParams,keys=["directory","clubId","groupId","submissionId","mode"];
  if(Array.from(params.keys()).length!==keys.length||keys.some(k=>params.getAll(k).length!==1))return fail();
  const directory=params.get("directory"),clubId=params.get("clubId"),groupId=params.get("groupId"),submissionId=params.get("submissionId"),mode=params.get("mode");
  if((directory!=="men"&&directory!=="women")||!clubId||!uuid.test(clubId)||!groupId||!uuid.test(groupId)||!submissionId||!uuid.test(submissionId)||(mode!=="member"&&mode!=="review"))return fail();
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}}),caller=createClient(url,publicKey,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+token}}});
  const auth=await admin.auth.getUser(token),viewerId=auth.data.user?.id;
  if(auth.error||!viewerId||request.signal.aborted)return fail();
  async function proof(){
   if(request.signal.aborted)throw Error("Cancelled");
   const r=await caller.rpc("fan_group_scoped_photo_read_proof",{p_directory:directory,p_club:clubId,p_group:groupId,p_submission:submissionId,p_mode:mode}),v=r.data;
   if(r.error||request.signal.aborted||!exact(v,["directory","clubId","groupId","userId","submissionId","mediaId","authorId","mime","byteCount","sha256","mode"])||v.directory!==directory||v.clubId!==clubId||v.groupId!==groupId||v.submissionId!==submissionId||v.userId!==viewerId||v.mode!==mode||!uuid.test(v.authorId)||!uuid.test(v.mediaId)||!["image/jpeg","image/png","image/webp"].includes(v.mime)||!Number.isSafeInteger(v.byteCount)||v.byteCount<12||v.byteCount>4194304||typeof v.sha256!=="string"||!/^[a-f0-9]{64}$/.test(v.sha256))throw Error("Unavailable");
   return v;
  }
  const v=await proof();
  const result=await readScopedPhoto({admin,reservation:{directory,groupId,submissionId,mediaId:v.mediaId,authorId:v.authorId,mime:v.mime,byteCount:v.byteCount},viewerId,sha256:v.sha256,guards:{assertReadable:async()=>{const current=await proof();return Object.keys(v).every(k=>current[k]===v[k]);}}});
  if(request.signal.aborted)return fail();
  return new Response(new Uint8Array(result.bytes),{status:200,headers:{"Content-Type":result.mime,"Content-Length":String(result.bytes.length),"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox"}});
 }catch{return fail();}
}
