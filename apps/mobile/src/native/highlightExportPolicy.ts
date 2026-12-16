/** Held native local export contract. Raw recordings are never shareable. */
export const HIGHLIGHT_MAX_BYTES = 50 * 1024 * 1024;
export const HIGHLIGHT_MAX_SECONDS = 60;
export const HIGHLIGHT_END_SECONDS = 2;
export const HIGHLIGHT_BRAND_REVISION = "hoopcheck-wordmark-20261124";
export const nativeHighlightExportEnabled = process.env.EXPO_PUBLIC_HOOPCHECK_HIGHLIGHT_EXPORT_ENABLED === "true";

export function highlightExportAllowed(input:{purpose:unknown;role:unknown;paidMembership:boolean;platform:string;releaseEnabled:boolean;consent:boolean;rendererAvailable:boolean}) {
  return input.purpose==="highlight" && input.paidMembership===true && ["player","fan","coach","agent","scout","manager","club_admin"].includes(String(input.role)) && ["ios","android"].includes(input.platform) &&
    input.releaseEnabled===true && input.consent===true && input.rendererAvailable===true;
}

export type HighlightRenderReceipt = {uri:string;sourceUri:string;brandRevision:string;watermarkApplied:true;endCardApplied:true;width:720;height:1280;durationSeconds:number;sourceDurationSeconds:number;sizeBytes:number;contentType:"video/mp4"};
export function parseHighlightRenderReceipt(value:unknown, sourceUri:string, expectedUri:string, trim?:{startMs:number;endMs:number},speed=100):HighlightRenderReceipt {
  if(!value||typeof value!=="object"||Array.isArray(value)||!sourceUri||sourceUri===expectedUri)throw Error("Branded export unavailable");
  const r=value as Record<string,unknown>;
  if(trim&&(!Number.isSafeInteger(trim.startMs)||!Number.isSafeInteger(trim.endMs)||trim.startMs<0||trim.endMs>60000||trim.endMs-trim.startMs<500||r.trimStartMs!==trim.startMs||r.trimEndMs!==trim.endMs||typeof r.sourceDurationSeconds!=="number"||trim.endMs>r.sourceDurationSeconds*1000+.01))throw Error("Invalid trimmed highlight");
  if(![50,100,150,200].includes(speed)|| (speed!==100&&r.editSpeed!==speed))throw Error("Invalid highlight speed");
  if(r.uri!==expectedUri||r.sourceUri!==sourceUri||!expectedUri.endsWith(".mp4")||
    r.brandRevision!==HIGHLIGHT_BRAND_REVISION||r.watermarkApplied!==true||r.endCardApplied!==true||
    r.width!==720||r.height!==1280||r.contentType!=="video/mp4"||
    typeof r.sourceDurationSeconds!=="number"||!Number.isFinite(r.sourceDurationSeconds)||r.sourceDurationSeconds<=0||r.sourceDurationSeconds>HIGHLIGHT_MAX_SECONDS||
    typeof r.durationSeconds!=="number"||!Number.isFinite(r.durationSeconds)||r.durationSeconds>HIGHLIGHT_MAX_SECONDS+HIGHLIGHT_END_SECONDS+.35||Math.abs(r.durationSeconds-((trim?(trim.endMs-trim.startMs)/1000:r.sourceDurationSeconds)*100/speed+HIGHLIGHT_END_SECONDS))>.35||
    typeof r.sizeBytes!=="number"||!Number.isSafeInteger(r.sizeBytes)||r.sizeBytes<1||r.sizeBytes>HIGHLIGHT_MAX_BYTES)throw Error("Branded export unavailable");
  return r as HighlightRenderReceipt;
}
