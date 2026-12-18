import type {NativeJsonFetch} from "./firstPartyJsonTypes.ts";
import {readVideoStoryStatus,type VideoStoryPhase} from "./storyVideoReview.ts";

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const extensions={"video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov"} as const;
export type StoryVideoInput={id:string;content_type:keyof typeof extensions;size:number;duration_ms:number};
export function validateStoryVideoInput(value:unknown):StoryVideoInput{
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid video.");
 const v=value as Record<string,unknown>;
 if(Object.keys(v).some(k=>!["id","content_type","size","duration_ms"].includes(k))||typeof v.id!=="string"||!uuid.test(v.id)||typeof v.content_type!=="string"||!Object.hasOwn(extensions,v.content_type)||typeof v.size!=="number"||!Number.isSafeInteger(v.size)||v.size<1||v.size>50*1024*1024||typeof v.duration_ms!=="number"||!Number.isSafeInteger(v.duration_ms)||v.duration_ms<1||v.duration_ms>60000)throw Error("Choose a video up to 60 seconds and 50 MB.");
 return {id:v.id,content_type:v.content_type as StoryVideoInput["content_type"],size:v.size,duration_ms:v.duration_ms};
}
export function storyVideoPath(owner:string,input:StoryVideoInput){
 if(!uuid.test(owner))throw Error("Invalid account.");
 const v=validateStoryVideoInput(input);
 return "story-quarantine/"+owner+"/"+v.id+"."+extensions[v.content_type];
}
export function storyVideoMetadataMatches(metadata:unknown,input:StoryVideoInput){
 if(!metadata||typeof metadata!=="object")return false;
 const m=metadata as Record<string,unknown>;
 return m.size===input.size&&m.mimetype===input.content_type;
}

/** Stage a private draft only. Retrying the same input ID first reconciles
 * an existing complete object. No publication, signed playback or approval. */
export async function uploadStoryDraft(api:string,project:string,owner:string,token:string,input:StoryVideoInput,signal:AbortSignal,upload:(url:string,headers:Record<string,string>,signal:AbortSignal)=>Promise<{status:number}>,request:NativeJsonFetch=fetch){
 const metadata=validateStoryVideoInput(input),path=storyVideoPath(owner,metadata);
 function origin(value:string){const url=new URL(value);if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash)throw Error("Invalid media service.");return url;}
 const endpoint=origin(api);endpoint.pathname="/api/hoopfeed/story-video-upload";
 const storage=origin(project);
 if(!token||/\s/.test(token)||signal.aborted)throw Error("Verify your account.");
 async function reserve(){
  if(signal.aborted)throw Error("Upload cancelled.");
  const r=await request(endpoint.toString(),{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(metadata),cache:"no-store",redirect:"error",signal});
  const result=await r.json().catch(()=>null);
  if(signal.aborted||!r.ok||result?.id!==metadata.id)throw Error("Private staging could not be confirmed. Retry the same draft.");
  return result;
 }
 const first=await reserve();
 if(first.state==="awaiting_moderation")return "awaiting_moderation" as const;
 if(first.state!=="awaiting_upload"||first.bucket!=="hoopfeed-private-videos"||first.path!==path||typeof first.token!=="string"||!first.token||first.token.length>8192)throw Error("Invalid staging ticket.");
 storage.pathname="/storage/v1/object/upload/sign/hoopfeed-private-videos/"+path;storage.searchParams.set("token",first.token);
 try {
  await upload(storage.toString(), {"Content-Type":metadata.content_type,"x-upsert":"false","cache-control":"no-store"}, signal);
 } catch {
  // A transport error can arrive after storage accepted the complete PUT.
  // Confirm the same ID through the authenticated API before offering retry.
 }
 if (signal.aborted) throw Error("Upload cancelled. Retry the same draft to check its status.");
 const done = await reserve();
 if (done.state !== "awaiting_moderation") throw Error("Upload confirmation unavailable. Retry the same draft.");
 return "awaiting_moderation" as const;
}

type ReconciledPhase=Extract<VideoStoryPhase,"inspecting"|"transcoding"|"awaiting_review"|"review_approved">;
function confirmsStaged(phase:VideoStoryPhase):phase is ReconciledPhase{
 return phase==="inspecting"||phase==="transcoding"||phase==="awaiting_review"||phase==="review_approved";
}
/** A lost upload response can race the worker claiming the job. An exact, owner-scoped
 * processing status proves that private bytes arrived without another storage write.
 * It never grants publication and the caller must still reverify its session. */
export async function stageVideoStoryDraft(api:string,project:string,owner:string,token:string,input:StoryVideoInput,signal:AbortSignal,upload:Parameters<typeof uploadStoryDraft>[6],reviewStatusEnabled:boolean,request:NativeJsonFetch=fetch):Promise<{phase:ReconciledPhase|null}>{
 // Validate before any recovery so an invalid draft never causes a status request.
 const metadata=validateStoryVideoInput(input);
 storyVideoPath(owner,metadata);
 let attempted=false;
 const requestStaging:NativeJsonFetch=(url,options)=>{attempted=true;return request(url,options);};
 try {
  await uploadStoryDraft(api,project,owner,token,metadata,signal,upload,requestStaging);
  return {phase:null};
 } catch (error) {
  if(!attempted||!reviewStatusEnabled||signal.aborted)throw error;
  let phase:VideoStoryPhase|null=null;
  try{phase=await readVideoStoryStatus(api,token,metadata.id,signal,request);}catch{/* Do not infer a receipt. */}
  if(signal.aborted||!phase||!confirmsStaged(phase))throw error;
  return {phase};
 }
}
