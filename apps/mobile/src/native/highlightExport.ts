import { guardNativeExternalAction, guardNativeFileAccess } from "./reviewRawEffects.ts";
import {requireOptionalNativeModule} from "expo-modules-core";
import {File, Paths} from "expo-file-system";
import {randomUUID} from "expo-crypto";
import {Platform} from "react-native";
import * as Sharing from "expo-sharing";
import type {Video} from "./mediaTypes";
import {discardCameraFile,isCameraCacheFile,prepareCameraVideo} from "./cameraCapture";
import {highlightExportAllowed,nativeHighlightExportEnabled,parseHighlightRenderReceipt,type HighlightRenderReceipt} from "./highlightExportPolicy";

import {legacyHoopCamOverlayText,validateHoopCamEdit,encodeHoopCamDrawing,encodeHoopCamFloatingText,encodeHoopCamSpotlight,type HoopCamEdit} from "./hoopCamEdit";
type NativeHighlightRenderer={supportsAdvancedOverlay?:()=>boolean;supportsUnicodeOverlay?:()=>boolean;supportsRotatedOverlay?:()=>boolean;render(inputUri:string,outputUri:string):Promise<unknown>;renderEdited?:(inputUri:string,outputUri:string,preset:string,caption:string)=>Promise<unknown>;renderStyled?:(inputUri:string,outputUri:string,preset:string,caption:string,filter:string)=>Promise<unknown>;renderTrimmed?:(inputUri:string,outputUri:string,preset:string,caption:string,filter:string,startMs:number,endMs:number)=>Promise<unknown>;renderRetimedOptions?:(inputUri:string,outputUri:string,options:string[])=>Promise<unknown>;renderRetimed?:(inputUri:string,outputUri:string,preset:string,caption:string,filter:string,startMs:number,endMs:number,speed:number)=>Promise<unknown>;renderDecorated?:(inputUri:string,outputUri:string,options:string[])=>Promise<unknown>;renderAnnotated?:(inputUri:string,outputUri:string,options:string[],drawing:string[])=>Promise<unknown>;renderTextOverlay?:(inputUri:string,outputUri:string,options:string[],drawing:string[],floatingText:string[])=>Promise<unknown>;renderSpotlight?:(inputUri:string,outputUri:string,options:string[],drawing:string[],floatingText:string[],spotlight:string[])=>Promise<unknown>};
const renderer=requireOptionalNativeModule<NativeHighlightRenderer>("HoopcheckHighlightRenderer");
const unavailable=()=>Error("Branded highlight export unavailable");
type Scope={owner:string;role:string;paidMembership:boolean;purpose:string;consent:boolean;stillCurrent:()=>Promise<boolean>;edit?:HoopCamEdit;signal?:AbortSignal};
const trustedReceipts=new WeakMap<HighlightRenderReceipt,string>();
const sharingReceipts=new WeakSet<HighlightRenderReceipt>();
// Every edit mode shares one in-flight native job. JS cancellation does not
// stop native rendering; late output is discarded before releasing the lock.
let rendering=false;
async function renderBounded(task:()=>Promise<unknown>,destination:string,signal?:AbortSignal){
 if(rendering||signal?.aborted)throw unavailable();
 rendering=true;
 let abandoned=false;
 let timer:ReturnType<typeof setTimeout>;
 let cancel:()=>void;
 const deadline=new Promise<never>((_,reject)=>{
  cancel=()=>{abandoned=true;reject(unavailable());};
  timer=setTimeout(cancel,120000);
  signal?.addEventListener("abort",cancel,{once:true});
  if(signal?.aborted)cancel();
 });
 const work=Promise.resolve().then(()=>{
  if(abandoned)throw unavailable();
  return task();
 }).finally(()=>{
  try{if(abandoned)discardCameraFile(destination);}finally{rendering=false;}
 });
 try{return await Promise.race([work,deadline]);}
 finally{clearTimeout(timer!);signal?.removeEventListener("abort",cancel!);}
}

async function allowed(scope:Scope){
 if(scope.signal?.aborted||!scope.owner||!highlightExportAllowed({purpose:scope.purpose,role:scope.role,paidMembership:scope.paidMembership,platform:Platform.OS,
 releaseEnabled:nativeHighlightExportEnabled,consent:scope.consent,rendererAvailable:!!renderer})||!await scope.stillCurrent()||scope.signal?.aborted)throw unavailable();
}
export function hoopCamAdvancedOverlayAvailable(){try{return hoopCamTextAvailable()&&renderer?.supportsAdvancedOverlay?.()===true;}catch{return false;}}
export function hoopCamUnicodeAvailable(){try{return highlightRendererAvailable()&&renderer?.supportsUnicodeOverlay?.()===true;}catch{return false;}}
export function hoopCamRotationAvailable(){try{return hoopCamTextAvailable()&&renderer?.supportsRotatedOverlay?.()===true;}catch{return false;}}
export function hoopCamEditorAvailable(){return highlightRendererAvailable()&&typeof renderer?.renderEdited==="function";}
export function hoopCamFiltersAvailable(){return hoopCamEditorAvailable()&&typeof renderer?.renderStyled==="function";}
export function hoopCamTrimAvailable(){return hoopCamFiltersAvailable()&&typeof renderer?.renderTrimmed==="function";}
export function hoopCamSpeedAvailable(){return hoopCamTrimAvailable()&&(typeof renderer?.renderRetimedOptions==="function"||typeof renderer?.renderRetimed==="function");}
export function hoopCamStickersAvailable(){return hoopCamSpeedAvailable()&&typeof renderer?.renderDecorated==="function";}
export function hoopCamDrawingAvailable(){return hoopCamStickersAvailable()&&typeof renderer?.renderAnnotated==="function";}
export function hoopCamTextAvailable(){return hoopCamDrawingAvailable()&&typeof renderer?.renderTextOverlay==="function";}
export function hoopCamSpotlightAvailable(){return hoopCamTextAvailable()&&typeof renderer?.renderSpotlight==="function";}
export function highlightRendererAvailable(){
 return nativeHighlightExportEnabled&&!!renderer&&(Platform.OS==="ios"||Platform.OS==="android");
}

/** Local-only native renderer bridge. Missing native module support fails
 * closed. stillCurrent must verify exact active owner and session. */
export async function renderPrivateHighlight(sourceUri:string,scope:Scope):Promise<HighlightRenderReceipt>{
 const owner=scope.owner;
 await allowed(scope);
 if(scope.owner!==owner)throw unavailable();
 const video=prepareCameraVideo(sourceUri);
 if(video.type!=="video/mp4"&&video.type!=="video/quicktime")throw unavailable();
 const destination=guardNativeFileAccess(()=>new File(Paths.cache,"hoopcheck-highlight-"+randomUUID()+".mp4"));
 if(destination.exists||!isCameraCacheFile(destination.uri)||sourceUri===destination.uri)throw unavailable();
 try{
  const edit=scope.edit?validateHoopCamEdit(scope.edit):null;
  if(edit&&!hoopCamEditorAvailable())throw unavailable();
  if(edit&&!hoopCamUnicodeAvailable()&&(!legacyHoopCamOverlayText(edit.caption)||(edit.floatingText&&!legacyHoopCamOverlayText(edit.floatingText.text))))throw unavailable();
  const filter=edit?.filter??"original";
  if(filter!=="original"&&!hoopCamFiltersAvailable())throw unavailable();
  const trim=edit?.trim;
  if(trim&&!hoopCamTrimAvailable())throw unavailable();
  const speed=edit?.speed??100;
  if(speed!==100&&!hoopCamSpeedAvailable())throw unavailable();
  const sticker=edit?.sticker;
  if(sticker&&!hoopCamStickersAvailable())throw unavailable();
  const drawing=edit?.drawing?.length?encodeHoopCamDrawing(edit.drawing):null;
  if(drawing&&!hoopCamDrawingAvailable())throw unavailable();
  const floatingText=edit?.floatingText?encodeHoopCamFloatingText(edit.floatingText):null;
  if(floatingText&&!hoopCamTextAvailable())throw unavailable();
  if(edit?.floatingText?.rotation&&!hoopCamRotationAvailable())throw unavailable();
  if((edit?.floatingText?.alignment||edit?.sticker?.position.startsWith("xy:")||edit?.sticker?.id.startsWith("emoji_"))&&!hoopCamAdvancedOverlayAvailable())throw unavailable();
  const spotlight=edit?.spotlight?encodeHoopCamSpotlight(edit.spotlight):null;
  if(spotlight&&!hoopCamSpotlightAvailable())throw unavailable();
  const result=await renderBounded(()=>edit&&spotlight?renderer!.renderSpotlight!(sourceUri,destination.uri,[edit.preset,edit.caption,filter,"0","-1","100",sticker?.id??"",sticker?.position??"middle"],drawing??[],floatingText??[],spotlight):edit&&floatingText?renderer!.renderTextOverlay!(sourceUri,destination.uri,[edit.preset,edit.caption,filter,String(trim?.startMs??0),String(trim?.endMs??-1),String(speed),sticker?.id??"",sticker?.position??"middle"],drawing??[],floatingText):edit&&drawing?renderer!.renderAnnotated!(sourceUri,destination.uri,[edit.preset,edit.caption,filter,String(trim?.startMs??0),String(trim?.endMs??-1),String(speed),sticker?.id??"",sticker?.position??"middle"],drawing):edit&&sticker?renderer!.renderDecorated!(sourceUri,destination.uri,[edit.preset,edit.caption,filter,String(trim?.startMs??0),String(trim?.endMs??-1),String(speed),sticker.id,sticker.position]):edit&&speed!==100?(renderer!.renderRetimedOptions?renderer!.renderRetimedOptions(sourceUri,destination.uri,[edit.preset,edit.caption,filter,String(trim?.startMs??0),String(trim?.endMs??-1),String(speed)]):renderer!.renderRetimed!(sourceUri,destination.uri,edit.preset,edit.caption,filter,trim?.startMs??0,trim?.endMs??-1,speed)):edit&&trim?renderer!.renderTrimmed!(sourceUri,destination.uri,edit.preset,edit.caption,filter,trim.startMs,trim.endMs):edit&&filter!=="original"?renderer!.renderStyled!(sourceUri,destination.uri,edit.preset,edit.caption,filter):edit?renderer!.renderEdited!(sourceUri,destination.uri,edit.preset,edit.caption):renderer!.render(sourceUri,destination.uri),destination.uri,scope.signal);
  if(filter!=="original"&&(!result||(result as Record<string,unknown>).editFilter!==filter))throw unavailable();
  if(edit){const details=result as Record<string,unknown>|null;if(!details||details.editPreset!==edit.preset||details.editCaption!==edit.caption)throw unavailable();}
  if(trim&&(!result||(result as Record<string,unknown>).trimStartMs!==trim.startMs||(result as Record<string,unknown>).trimEndMs!==trim.endMs))throw unavailable();
  if(sticker&&(!result||(result as Record<string,unknown>).stickerId!==sticker.id||(result as Record<string,unknown>).stickerPosition!==sticker.position))throw unavailable();
  if(drawing&&(!result||(result as Record<string,unknown>).drawingReceipt!==drawing.join("|")))throw unavailable();
  if(floatingText&&(!result||!Array.isArray((result as Record<string,unknown>).floatingTextReceipt)||JSON.stringify((result as Record<string,unknown>).floatingTextReceipt)!==JSON.stringify(floatingText)))throw unavailable();
  if(spotlight&&(!result||JSON.stringify((result as Record<string,unknown>).spotlightReceipt)!==JSON.stringify(spotlight)))throw unavailable();
  // Copy the validated native result so later mutations cannot redirect sharing.
  const receipt=Object.freeze({...parseHighlightRenderReceipt(result,sourceUri,destination.uri,trim,speed)});
  if(!destination.exists||destination.size!==receipt.sizeBytes)throw unavailable();
  await allowed(scope);
  if(scope.owner!==owner||!destination.exists||destination.size!==receipt.sizeBytes)throw unavailable();
  trustedReceipts.set(receipt,owner);
  return receipt;
 }catch{discardCameraFile(destination.uri);throw unavailable();}
}

/** Only a receipt from this process can enter explicit system sharing.
 * Never publish, upload or save the unbranded original. */
export async function sharePrivateHighlight(receipt:HighlightRenderReceipt,scope:Scope){
 const owner=scope.owner;
 function assertReceipt(){
  if(scope.owner!==owner||!trustedReceipts.has(receipt)||trustedReceipts.get(receipt)!==owner||!isCameraCacheFile(receipt.uri)||receipt.uri===receipt.sourceUri)throw unavailable();
  const file=guardNativeFileAccess(()=>new File(receipt.uri));
  if(!file.exists||file.size!==receipt.sizeBytes)throw unavailable();
 }
 await allowed(scope);
 assertReceipt();
 if(sharingReceipts.has(receipt))throw unavailable();
 sharingReceipts.add(receipt);
 try{
  if(!await Sharing.isAvailableAsync())throw unavailable();
  await allowed(scope);
  // Discard, account changes and file removal can happen during either await.
  assertReceipt();
  await guardNativeExternalAction(()=>Sharing.shareAsync(receipt.uri,{mimeType:"video/mp4",UTI:"public.mpeg-4",dialogTitle:"Share HoopCheck highlight"}));
 }finally{sharingReceipts.delete(receipt);}
}
/** Only an in-process, owner-bound branded receipt can enter an explicit composer.
 * This function itself never uploads or publishes anything. */
export async function privateHighlightPublicationVideo(receipt:HighlightRenderReceipt,scope:Scope):Promise<Video>{
 const owner=scope.owner;
 const assertReceipt=()=>{
  if(scope.owner!==owner||!trustedReceipts.has(receipt)||trustedReceipts.get(receipt)!==owner||!isCameraCacheFile(receipt.uri)||receipt.uri===receipt.sourceUri||sharingReceipts.has(receipt))throw unavailable();
  const file=guardNativeFileAccess(()=>new File(receipt.uri));
  if(!file.exists||file.size!==receipt.sizeBytes)throw unavailable();
 };
 await allowed(scope);assertReceipt();
 await allowed(scope);assertReceipt();
 return {uri:receipt.uri,type:"video/mp4",name:"hoopcam.mp4",size:receipt.sizeBytes,durationMs:Math.ceil(receipt.durationSeconds*1000)};
}
export function discardPrivateHighlight(receipt:HighlightRenderReceipt){
 if(trustedReceipts.delete(receipt))discardCameraFile(receipt.uri);
}
