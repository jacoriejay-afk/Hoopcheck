import type {NativeJsonFetch} from "./firstPartyJsonTypes.ts";
import {awaitAbortable} from "./awaitAbortable.ts";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type PendingGroupPost={id:string;space_id:string;channel_id:string;body:string;moderation_status:"pending";created_at?:string};
export type GroupModerationAction={id:string;status:"approved"|"rejected"};
export async function groupModeration(origin:string,token:string,spaceId:string,action?:GroupModerationAction,request:NativeJsonFetch=fetch,signal?:AbortSignal){
  const url=new URL(origin);
  if(url.protocol!=="https:"||url.username||url.password||url.port||url.pathname!=="/"||url.search||url.hash||!token||token.length>16384||/\s/.test(token)||!uuid.test(spaceId))throw Error("Moderation access could not be verified.");
  if(action&&(!uuid.test(action.id)||!["approved","rejected"].includes(action.status)))throw Error("Invalid moderation action.");
  const controller=new AbortController();const cancel=()=>controller.abort();
  signal?.addEventListener("abort",cancel,{once:true});if(signal?.aborted)cancel();
  const timer=setTimeout(cancel,15000);
  const bound=<T,>(task:()=>PromiseLike<T>)=>awaitAbortable(task,controller.signal,"Moderation could not be verified. Refresh the queue.");
  try{
    url.pathname="/api/hoopgroups/moderate";const scope=spaceId.toLowerCase();url.searchParams.set("spaceId",scope);
    const expected=url.toString();
    const response=await bound(()=>request(expected,{method:action?"PATCH":"GET",headers:{Authorization:"Bearer "+token,...(action?{"Content-Type":"application/json"}:{})},...(action?{body:JSON.stringify(action)}:{}),redirect:"error",cache:"no-store",signal:controller.signal}));
    if(response.redirected||response.url!==expected)throw Error("Moderation response could not be verified.");
    if(!response.ok)throw Error(response.status===503?"Community moderation is not active yet.":"Moderation could not be verified.");
    const value=await bound(()=>response.json());
    if(controller.signal.aborted)throw Error("Moderation canceled.");
    if(action){if(value?.post?.id!==action.id||value.post.moderation_status!==action.status||value.post.space_id!==scope)throw Error("Moderation action could not be confirmed.");return [];}
    if(!Array.isArray(value?.posts)||value.posts.length>100)throw Error("Moderation queue could not be verified.");
    const seen=new Set<string>();
    for(const p of value.posts){
      if(!p||!uuid.test(p.id)||seen.has(p.id.toLowerCase())||p.space_id!==scope||!uuid.test(p.channel_id)||typeof p.body!=="string"||p.body.length>1200||p.moderation_status!=="pending"||(p.created_at!==undefined&&(typeof p.created_at!=="string"||!Number.isFinite(Date.parse(p.created_at)))))throw Error("Moderation queue could not be verified.");
      seen.add(p.id.toLowerCase());
    }
    return (value.posts as PendingGroupPost[]).map(p=>({id:p.id,space_id:p.space_id,channel_id:p.channel_id,body:p.body,moderation_status:p.moderation_status,...(p.created_at?{created_at:p.created_at}:{})}));
  }finally{clearTimeout(timer);signal?.removeEventListener("abort",cancel);controller.abort();}
}
