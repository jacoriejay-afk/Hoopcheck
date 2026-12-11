// Private source-upload authorization. No publication or Mux credentials.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,hash=/^[a-f0-9]{64}$/;
const fail=()=>Error("Video upload unavailable or requires reconciliation");
const exact=(v,keys)=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export const videoSourceBucket="fan-group-scoped-videos";
export function scopedVideoSourcePath(v){
 if(!v||!["men","women"].includes(v.directory)||![v.groupId,v.authorId,v.submissionId,v.mediaId].every(x=>typeof x==="string"&&uuid.test(x)))throw fail();
 return [v.directory,v.groupId,v.authorId,v.submissionId,v.mediaId+".mp4"].join("/");
}
export async function issueScopedVideoSource({admin,caller,actorId,scope,requestId,caption,byteCount,sha256,signal,env=process.env}){
 if(env.HOOPCHECK_SCOPED_VIDEO_UPLOAD_ACCEPTED!=="true"||env.HOOPCHECK_SCOPED_VIDEO_SOURCE_PROVIDER_ACCEPTED!=="true"||signal?.aborted||!scope||!["men","women"].includes(scope.directory)||![actorId,scope.clubId,scope.groupId,requestId].every(x=>typeof x==="string"&&uuid.test(x))||typeof caption!=="string"||!caption.trim()||caption.length>2000||/[\u0000-\u001f\u007f-\u009f]/.test(caption)||!Number.isSafeInteger(byteCount)||byteCount<12||byteCount>52428800||typeof sha256!=="string"||!hash.test(sha256))throw fail();
 const {directory,clubId,groupId}=scope,bucket=videoSourceBucket;
 const b=await admin.storage.getBucket(bucket),config=b.data;
 if(signal?.aborted||b.error||config?.id!==bucket||config.public!==false||!Number.isSafeInteger(config.file_size_limit)||config.file_size_limit<byteCount||config.file_size_limit>52428800||!Array.isArray(config.allowed_mime_types)||config.allowed_mime_types.length!==1||config.allowed_mime_types[0]!=="video/mp4")throw fail();
 const base={p_directory:directory,p_club:clubId,p_group:groupId};
 const r=await caller.rpc("fan_group_scoped_submit_video",{...base,p_request:requestId,p_caption:caption,p_bytes:byteCount,p_sha:sha256}),v=r.data;
 if(signal?.aborted||r.error||!exact(v,["directory","clubId","groupId","userId","submissionId","mediaId","status","requestId","byteCount","sha256","attemptState"])||v.directory!==directory||v.clubId!==clubId||v.groupId!==groupId||v.userId!==actorId||v.requestId!==requestId||v.status!=="reserved"||v.attemptState!=="reserved"||v.byteCount!==byteCount||v.sha256!==sha256||!uuid.test(v.submissionId??"")||!uuid.test(v.mediaId??""))throw fail();
 const proof=async state=>{if(signal?.aborted)return false;const r=await caller.rpc("fan_group_scoped_video_source_proof",{...base,p_submission:v.submissionId,p_media:v.mediaId,p_sha:sha256,p_state:state});return !signal?.aborted&&!r.error&&r.data===true;};
 const advance=async action=>{if(signal?.aborted)return false;const r=await admin.rpc("fan_group_scoped_video_source_ticket",{p_media:v.mediaId,p_group:groupId,p_author:actorId,p_submission:v.submissionId,p_sha:sha256,p_action:action});return !signal?.aborted&&!r.error&&r.data===true;};
 if(!await proof("unissued")||!await advance("begin")||!await proof("issuing"))throw fail();
 const path=scopedVideoSourcePath({...v,authorId:actorId});
 const grant=await admin.storage.from(bucket).createSignedUploadUrl(path,{upsert:false});
 if(signal?.aborted||grant.error||grant.data?.path!==path||typeof grant.data.token!=="string"||!grant.data.token||grant.data.token.length>8192||/\s/.test(grant.data.token))throw fail();
 if(!await proof("issuing")||!await advance("issued")||!await proof("issued"))throw fail();
 return {directory,clubId,groupId,userId:actorId,requestId,submissionId:v.submissionId,mediaId:v.mediaId,byteCount,sha256,bucket,path,token:grant.data.token,status:"upload_authorized",published:false};
}
