import {isReelId} from "./video-source.ts";

export type PlayerHighlight={id:string;caption:string};
const unavailable=()=>Error("Highlights unavailable.");

type SessionClient={auth:{getSession():Promise<{data:{session:{user:{id:string};access_token:string}|null};error?:unknown}>}};
type HighlightFetch=(url:string,init:{method:"GET";headers:Record<string,string>;cache:"no-store";redirect:"error";signal:AbortSignal})=>Promise<Pick<Response,"ok"|"url"|"redirected"|"json">>;

/** No signed URLs, no persistent cache, and exact owner/token continuity. */
export async function readPlayerHighlights({client,origin,player,owner,signal,fetcher=fetch}:{
 client:SessionClient;origin:string;player:string;owner?:string;signal:AbortSignal;fetcher?:HighlightFetch;
}):Promise<PlayerHighlight[]>{
 if(!isReelId(player)||signal.aborted)throw unavailable();
 const endpoint=new URL(origin);
 if(endpoint.protocol!=="https:"||endpoint.username||endpoint.password||endpoint.port||endpoint.pathname!=="/"||endpoint.search||endpoint.hash)throw unavailable();
 endpoint.pathname="/api/hoopreels/catalog";endpoint.searchParams.set("player",player.toLowerCase());
 const initial=await client.auth.getSession();
 const session=initial.data.session,token=session?.access_token;
 if(initial.error||!session||!token||token.length>16384||/\s/.test(token)||(owner!==undefined&&session.user.id!==owner)||signal.aborted)throw unavailable();
 const response=await fetcher(endpoint.href,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json","X-HoopCheck-Reel-Delivery":"storage-v1"},cache:"no-store",redirect:"error",signal});
 if(!response.ok||response.redirected||response.url!==endpoint.href||signal.aborted)throw unavailable();
 const result=await response.json();
 const after=await client.auth.getSession();
 if(after.error||after.data.session?.user.id!==session.user.id||after.data.session?.access_token!==token||signal.aborted)throw unavailable();
 if(result?.configured===false)return [];
 if(result?.configured!==true||!Array.isArray(result.highlights)||result.highlights.length>6)throw unavailable();
 const ids=new Set<string>();
 return result.highlights.map((row:unknown)=>{
  if(!row||typeof row!=="object")throw unavailable();
  const r=row as Record<string,unknown>;
  if(!isReelId(r.id)||typeof r.caption!=="string"||r.caption.length>120||Object.keys(r).length!==2||ids.has(r.id))throw unavailable();
  ids.add(r.id);return {id:r.id,caption:r.caption};
 });
}
