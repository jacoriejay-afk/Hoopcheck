export const REEL_DRAFT_LIMIT=50*1024*1024;
export const reelDraftExtensions={"video/mp4":"mp4","video/quicktime":"mov","video/webm":"webm"} as const;
export type ReelDraftMetadata={version:1;owner:string;caption:string;type:keyof typeof reelDraftExtensions;size:number;durationMs:number;createdAt:string};
export function parseReelDraft(value:unknown,owner:string):ReelDraftMetadata{
 const v=value as ReelDraftMetadata;
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==7||v.version!==1||v.owner!==owner||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(owner)||typeof v.caption!=="string"||v.caption.length>2000||!Object.hasOwn(reelDraftExtensions,v.type)||!Number.isSafeInteger(v.size)||v.size<1||v.size>REEL_DRAFT_LIMIT||!Number.isSafeInteger(v.durationMs)||v.durationMs<1||v.durationMs>60000||typeof v.createdAt!=="string"||!Number.isFinite(Date.parse(v.createdAt)))throw Error("Private Reel draft unavailable.");
 return {version:1,owner,caption:v.caption,type:v.type,size:v.size,durationMs:v.durationMs,createdAt:v.createdAt};
}
