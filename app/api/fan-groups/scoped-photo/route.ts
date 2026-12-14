import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {inspectEvidenceFile} from "../../../../lib/security/evidence-file";
import {submitScopedPhoto} from "../../../../lib/server/scoped-group-photo-boundary.mjs";
export const runtime="nodejs";
const max=4*1024*1024+16384;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const reply=(status:number,message:string)=>NextResponse.json({ok:false,message},{status,headers:{"Cache-Control":"no-store"}});
async function boundedForm(request:Request){
 const type=request.headers.get("content-type")??"",length=request.headers.get("content-length");
 if(!/^multipart\/form-data;/i.test(type)||type.length>300||(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))||!request.body)throw Error("Invalid photo form");
 const reader=request.body.getReader(),parts:Uint8Array[]=[];let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(request.signal.aborted||!(value instanceof Uint8Array)||value.length>max-n){await reader.cancel();throw Error("Photo request too large");}n+=value.length;parts.push(value);}}
 finally{reader.releaseLock();}
 const data=new Uint8Array(n);let offset=0;for(const part of parts){data.set(part,offset);offset+=part.length;}
 return new Response(data,{headers:{"Content-Type":type}}).formData();
}
export async function POST(request:Request){
 if(process.env.HOOPCHECK_SCOPED_PHOTO_UPLOAD_ACCEPTED!=="true"||process.env.HOOPCHECK_SCOPED_PHOTO_PROVIDER_ACCEPTED!=="true")return reply(503,"Group photo upload is unavailable.");
 const token=(request.headers.get("authorization")??"").match(/^Bearer ([^\s]+)$/i)?.[1];
 if(!token||token.length>8192)return reply(401,"Sign in is required.");
 const url=process.env.SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL,publicKey=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!publicKey||!service)return reply(503,"Group photo upload is unavailable.");
 try{
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}}),caller=createClient(url,publicKey,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+token}}});
  const auth=await admin.auth.getUser(token);
  if(auth.error||!auth.data.user||request.signal.aborted)return reply(401,"Session could not be verified.");
  const form=await boundedForm(request);
  const fields=["directory","clubId","groupId","requestId","caption","photo"];
  if(Array.from(form.keys()).length!==fields.length||fields.some(key=>form.getAll(key).length!==1))return reply(400,"Invalid photo request.");
  const directory=form.get("directory"),clubId=form.get("clubId"),groupId=form.get("groupId"),requestId=form.get("requestId"),caption=form.get("caption"),photo=form.get("photo");
  if((directory!=="men"&&directory!=="women")||typeof clubId!=="string"||!uuid.test(clubId)||typeof groupId!=="string"||!uuid.test(groupId)||typeof requestId!=="string"||!uuid.test(requestId)||typeof caption!=="string"||!caption.trim()||caption.length>2000||!(photo instanceof File)||photo.size<12||photo.size>4*1024*1024)return reply(400,"Choose a valid group, caption and photo up to 4 MB.");
  const inspected=await inspectEvidenceFile(photo);
  if(!inspected||inspected.mime!==photo.type||!["image/jpeg","image/png","image/webp"].includes(inspected.mime))return reply(400,"Choose a valid JPG, PNG or WebP photo.");
  const data=await submitScopedPhoto({admin,caller,actorId:auth.data.user.id,scope:{directory,clubId,groupId},requestId,caption,mime:photo.type,bytes:Buffer.from(await photo.arrayBuffer()),signal:request.signal});
  return NextResponse.json({ok:true,...data},{status:201,headers:{"Cache-Control":"no-store"}});
 }catch{return reply(409,"Photo upload was not confirmed. Do not retry with a new request until the previous attempt is reconciled.");}
}
