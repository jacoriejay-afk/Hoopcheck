import { ACCOUNT_EXPORT_SCOPE_HEADER, COMMENT_MEDIA_EXPORT_SCOPE } from "./accountExport.ts";
import type { ExportMediaFetch } from "./accountExportMedia.ts";

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const types={"image/jpeg":"jpg","image/png":"png","image/gif":"gif"} as const;
const limit=2*1024*1024;
export type CommentOriginalType=keyof typeof types;
export type CommentOriginal={id:string;media_type:CommentOriginalType;bytes:number};
export type CommentOriginals={version:"inline-comment-media-v1";job_id:string;complete:false;items:CommentOriginal[];next_after:string|null};
type BinaryResponse=Awaited<ReturnType<ExportMediaFetch>>&{body?:Response["body"]};
const browserFetch:ExportMediaFetch=(url,init)=>fetch(url,{...init,credentials:"omit"});

function object(value:unknown):value is Record<string,unknown> {
 return !!value&&typeof value==="object"&&!Array.isArray(value);
}
function mediaType(value:unknown):value is CommentOriginalType {
 return value==="image/jpeg"||value==="image/png"||value==="image/gif";
}
function item(value:unknown):CommentOriginal {
 if(!object(value)||Object.keys(value).length!==3||typeof value.id!=="string"||!uuid.test(value.id)||
    !mediaType(value.media_type)||typeof value.bytes!=="number"||!Number.isSafeInteger(value.bytes)||value.bytes<6||value.bytes>limit)throw Error("Comment original unavailable.");
 return {id:value.id,media_type:value.media_type,bytes:value.bytes};
}

export function validateCommentOriginals(value:unknown,job:string,after:string|null):CommentOriginals {
 if(!uuid.test(job)||(after!==null&&!uuid.test(after))||!object(value)||Object.keys(value).length!==5||
    value.version!=="inline-comment-media-v1"||value.job_id!==job||value.complete!==false||
    !Array.isArray(value.items)||value.items.length>50)throw Error("Comment originals unavailable.");
 const items=value.items.map(item);
 if(items.some((row,index)=>row.id<=(index?items[index-1].id:after??""))||
    !(value.next_after===null||(items.length===50&&value.next_after===items.at(-1)?.id)))throw Error("Comment originals unavailable.");
 return {version:"inline-comment-media-v1",job_id:job,complete:false,items,next_after:value.next_after as string|null};
}

export function commentOriginalFilename(value:CommentOriginal){
 const safe=item(value);
 return "hoopcheck-comment-"+safe.id+"."+types[safe.media_type];
}

async function request(origin:string,token:string,job:string,body:Record<string,unknown>,signal:AbortSignal,fetcher:ExportMediaFetch):Promise<BinaryResponse> {
 const url=new URL(origin);
 if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash||
    !/^\S{1,16384}$/.test(token)||!uuid.test(job)||signal.aborted)throw Error("Comment originals unavailable.");
 url.pathname="/api/account/export-comment-media";
 const response=await fetcher(url.toString(),{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token,
    [ACCOUNT_EXPORT_SCOPE_HEADER]:COMMENT_MEDIA_EXPORT_SCOPE},body:JSON.stringify({...body,job}),redirect:"error",cache:"no-store",signal});
 if(!response.ok||response.status!==200||response.redirected||response.url!==url.toString()||signal.aborted||
    !/(?:^|,)\s*no-store(?:\s*(?:,|$))/i.test(response.headers.get("cache-control")??""))throw Error("Comment originals unavailable.");
 return response;
}

export async function loadCommentOriginals(origin:string,token:string,job:string,after:string|null,signal:AbortSignal,fetcher:ExportMediaFetch=browserFetch) {
 if(after!==null&&!uuid.test(after))throw Error("Comment originals unavailable.");
 const response=await request(origin,token,job,{action:"manifest",after},signal,fetcher);
 if(response.headers.get("content-type")?.split(";")[0].trim()!=="application/json")throw Error("Comment originals unavailable.");
 const value:unknown=await response.json();
 if(signal.aborted)throw Error("Comment originals unavailable.");
 return validateCommentOriginals(value,job,after);
}

async function readExact(response:BinaryResponse,length:number,signal:AbortSignal) {
 if(!response.body?.getReader){
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(signal.aborted||bytes.length!==length)throw Error("Comment original unavailable.");
  return bytes;
 }
 const reader=response.body.getReader(),bytes=new Uint8Array(length);
 let offset=0,finished=false;
 try {
  while(!signal.aborted){
   const piece=await reader.read();
   if(piece.done){finished=true;break;}
   if(!(piece.value instanceof Uint8Array)||piece.value.length>length-offset)throw Error("Comment original unavailable.");
   bytes.set(piece.value,offset);offset+=piece.value.length;
  }
  if(signal.aborted||!finished||offset!==length)throw Error("Comment original unavailable.");
  return bytes;
 }finally{if(!finished)void reader.cancel().catch(()=>{});reader.releaseLock();}
}

export async function downloadCommentOriginal(origin:string,token:string,job:string,value:CommentOriginal,signal:AbortSignal,fetcher:ExportMediaFetch=browserFetch) {
 const expected=item(value);
 const response=await request(origin,token,job,{action:"download",item:expected.id},signal,fetcher);
 if(response.headers.get("content-type")!==expected.media_type||response.headers.get("content-length")!==String(expected.bytes))throw Error("Comment original unavailable.");
 const bytes=await readExact(response,expected.bytes,signal);
 const header=String.fromCharCode(...bytes.subarray(0,6));
 const matches=expected.media_type==="image/jpeg"?bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff:
    expected.media_type==="image/png"?[137,80,78,71,13,10,26,10].every((value,index)=>bytes[index]===value):
    header==="GIF87a"||header==="GIF89a";
 if(!matches||signal.aborted)throw Error("Comment original unavailable.");
 return bytes;
}
