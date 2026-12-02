import {requireOptionalNativeModule} from "expo-modules-core";
import {File, Paths} from "expo-file-system";
import {randomUUID} from "expo-crypto";
import {Platform} from "react-native";
import * as Sharing from "expo-sharing";
import {discardCameraFile,isCameraCacheFile,prepareCameraVideo} from "./cameraCapture";
import {highlightExportAllowed,nativeHighlightExportEnabled,parseHighlightRenderReceipt,type HighlightRenderReceipt} from "./highlightExportPolicy";

type NativeHighlightRenderer={render(inputUri:string,outputUri:string):Promise<unknown>};
const renderer=requireOptionalNativeModule<NativeHighlightRenderer>("HoopcheckHighlightRenderer");
const unavailable=()=>Error("Branded highlight export unavailable");
type Scope={owner:string;role:string;purpose:string;consent:boolean;stillCurrent:()=>Promise<boolean>};
const trustedReceipts=new WeakSet<HighlightRenderReceipt>();

async function allowed(scope:Scope){
 if(!scope.owner||!highlightExportAllowed({purpose:scope.purpose,role:scope.role,platform:Platform.OS,
 releaseEnabled:nativeHighlightExportEnabled,consent:scope.consent,rendererAvailable:!!renderer})||!await scope.stillCurrent())throw unavailable();
}
export function highlightRendererAvailable(){
 return nativeHighlightExportEnabled&&!!renderer&&(Platform.OS==="ios"||Platform.OS==="android");
}

/** Local-only native renderer bridge. The module is not yet bundled; missing
 * support fails closed. stillCurrent must verify exact active owner and session. */
export async function renderPrivateHighlight(sourceUri:string,scope:Scope):Promise<HighlightRenderReceipt>{
 await allowed(scope);
 const video=prepareCameraVideo(sourceUri);
 if(video.type!=="video/mp4"&&video.type!=="video/quicktime")throw unavailable();
 const destination=new File(Paths.cache,"hoopcheck-highlight-"+randomUUID()+".mp4");
 if(destination.exists||!isCameraCacheFile(destination.uri)||sourceUri===destination.uri)throw unavailable();
 try{
  const result=await renderer!.render(sourceUri,destination.uri);
  const receipt=parseHighlightRenderReceipt(result,sourceUri,destination.uri);
  if(!destination.exists||destination.size!==receipt.sizeBytes)throw unavailable();
  await allowed(scope);
  trustedReceipts.add(receipt);
  return receipt;
 }catch{discardCameraFile(destination.uri);throw unavailable();}
}

/** Only a receipt from this process can enter explicit system sharing.
 * Never publish, upload or save the unbranded original. */
export async function sharePrivateHighlight(receipt:HighlightRenderReceipt,scope:Scope){
 await allowed(scope);
 if(!trustedReceipts.has(receipt)||!isCameraCacheFile(receipt.uri)||receipt.uri===receipt.sourceUri)throw unavailable();
 const file=new File(receipt.uri);
 if(!file.exists||file.size!==receipt.sizeBytes||!await Sharing.isAvailableAsync())throw unavailable();
 await allowed(scope);
 await Sharing.shareAsync(receipt.uri,{mimeType:"video/mp4",UTI:"public.mpeg-4",dialogTitle:"Share HoopCheck highlight"});
}
export function discardPrivateHighlight(receipt:HighlightRenderReceipt){
 if(trustedReceipts.delete(receipt))discardCameraFile(receipt.uri);
}
