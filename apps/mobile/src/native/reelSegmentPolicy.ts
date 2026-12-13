export type ReelSegment={uri:string;size:number;durationMs:number};
export const MAX_REEL_BYTES=50*1024*1024,MAX_REEL_MS=60000,MAX_REEL_SEGMENTS=6;
const valid=(s:ReelSegment)=>typeof s.uri==="string"&&s.uri.startsWith("file:///")&&Number.isSafeInteger(s.size)&&s.size>0&&Number.isSafeInteger(s.durationMs)&&s.durationMs>0;
export function validateReelSegments(segments:readonly ReelSegment[],min=1){
 if(segments.length<min||segments.length>MAX_REEL_SEGMENTS||segments.some(s=>!valid(s))||new Set(segments.map(s=>s.uri)).size!==segments.length||segments.reduce((n,s)=>n+s.durationMs,0)>MAX_REEL_MS||segments.reduce((n,s)=>n+s.size,0)>MAX_REEL_BYTES)throw Error("Choose up to six distinct clips totaling at most 60 seconds and 50 MB.");
 return segments;
}
export function moveReelSegment<T>(segments:readonly T[],index:number,direction:-1|1):T[]{
 if(!Number.isInteger(index)||index<0||index>=segments.length||index+direction<0||index+direction>=segments.length)return [...segments];
 const next=[...segments];[next[index],next[index+direction]]=[next[index+direction],next[index]];return next;
}
export function parseReelJoinReceipt(value:unknown,sources:readonly ReelSegment[],output:string){
 validateReelSegments(sources,2);
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Reel export not confirmed.");
 const r=value as Record<string,unknown>;
 if(Object.keys(r).length!==5||r.uri!==output||r.contentType!=="video/mp4"||!Array.isArray(r.sources)||r.sources.length!==sources.length||r.sources.some((v,i)=>v!==sources[i].uri)||typeof r.sizeBytes!=="number"||!Number.isSafeInteger(r.sizeBytes)||r.sizeBytes<1||r.sizeBytes>MAX_REEL_BYTES||typeof r.durationMs!=="number"||!Number.isSafeInteger(r.durationMs)||r.durationMs<1||r.durationMs>MAX_REEL_MS||Math.abs(r.durationMs-sources.reduce((n,s)=>n+s.durationMs,0))>350)throw Error("Reel export not confirmed.");
 return {uri:output,size:r.sizeBytes,durationMs:r.durationMs,type:"video/mp4" as const,name:"video.mp4"};
}

export function parseMutedReelReceipt(value:unknown,source:ReelSegment,output:string){
 validateReelSegments([source]);
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Silent Reel export not confirmed.");
 const r=value as Record<string,unknown>;
 if(Object.keys(r).length!==6||r.audioRemoved!==true||r.uri!==output||output===source.uri||r.contentType!=="video/mp4"||!Array.isArray(r.sources)||r.sources.length!==1||r.sources[0]!==source.uri||typeof r.sizeBytes!=="number"||!Number.isSafeInteger(r.sizeBytes)||r.sizeBytes<1||r.sizeBytes>MAX_REEL_BYTES||typeof r.durationMs!=="number"||!Number.isSafeInteger(r.durationMs)||r.durationMs<1||r.durationMs>MAX_REEL_MS||Math.abs(r.durationMs-source.durationMs)>350)throw Error("Silent Reel export not confirmed.");
 return {uri:output,size:r.sizeBytes,durationMs:r.durationMs,type:"video/mp4" as const,name:"video.mp4"};
}
