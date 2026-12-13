export const REEL_DRAFT_LIMIT=50*1024*1024;
export const reelDraftExtensions={"video/mp4":"mp4","video/quicktime":"mov","video/webm":"webm"} as const;
export type ReelDraftMetadata={version:1;owner:string;caption:string;type:keyof typeof reelDraftExtensions;size:number;durationMs:number;createdAt:string;coverMs?:number;playerTags?:ReelPlayerTag[]};
export function parseReelDraft(value:unknown,owner:string):ReelDraftMetadata{
 const v=value as ReelDraftMetadata;
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(key=>!["version","owner","caption","type","size","durationMs","createdAt","coverMs","playerTags"].includes(key))||v.version!==1||v.owner!==owner||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(owner)||typeof v.caption!=="string"||v.caption.length>2000||!Object.hasOwn(reelDraftExtensions,v.type)||!Number.isSafeInteger(v.size)||v.size<1||v.size>REEL_DRAFT_LIMIT||!Number.isSafeInteger(v.durationMs)||v.durationMs<1||v.durationMs>60000||typeof v.createdAt!=="string"||!Number.isFinite(Date.parse(v.createdAt)))throw Error("Private Reel draft unavailable.");
 if(v.coverMs!==undefined&&!validReelCover(v.coverMs,v.durationMs))throw Error("Invalid Reel cover.");
 return {version:1,owner,caption:v.caption,type:v.type,size:v.size,durationMs:v.durationMs,createdAt:v.createdAt,...(v.coverMs!==undefined?{coverMs:v.coverMs}:{}),...(v.playerTags!==undefined?{playerTags:parseReelPlayerTags(v.playerTags,owner)}:{})};
}

export function validReelCover(ms:unknown,durationMs:unknown):ms is number{
 return typeof ms==="number"&&Number.isSafeInteger(ms)&&ms>=0&&typeof durationMs==="number"&&Number.isSafeInteger(durationMs)&&durationMs>0&&durationMs<=60000&&ms<durationMs;
}
export function reelCoverCandidates(durationMs:number):number[]{
 if(!Number.isSafeInteger(durationMs)||durationMs<1||durationMs>60000)return [];
 return [...new Set([0,.2,.4,.6,.8,.95].map(f=>Math.min(durationMs-1,Math.floor(durationMs*f))))];
}

export type ReelPlayerTag={id:string;username:string};
export function parseReelPlayerTags(value:unknown,owner:string):ReelPlayerTag[]{
 if(!Array.isArray(value)||value.length>5)throw Error("Invalid draft player tags.");
 const seen=new Set<string>();return value.map(row=>{if(!row||typeof row!=="object"||Object.keys(row).length!==2||typeof row.id!=="string"||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(row.id)||row.id.toLowerCase()===owner.toLowerCase()||seen.has(row.id.toLowerCase())||typeof row.username!=="string"||!/^[a-z0-9_]{3,20}$/i.test(row.username))throw Error("Invalid draft player tags.");seen.add(row.id.toLowerCase());return {id:row.id,username:row.username};});
}
