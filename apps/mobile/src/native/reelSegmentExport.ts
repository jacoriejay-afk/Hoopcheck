import { guardNativeFileAccess } from "./reviewRawEffects.ts";
import {requireOptionalNativeModule} from "expo-modules-core";
import {File,Paths} from "expo-file-system";
import {randomUUID} from "expo-crypto";
import {Platform} from "react-native";
import {discardCameraFile,isCameraCacheFile} from "./cameraCapture";
import {parseReelJoinReceipt,parseMutedReelReceipt,validateReelSegments,type ReelSegment} from "./reelSegmentPolicy";
type Renderer={muteReelSource?:(input:string,output:string)=>Promise<unknown>;joinReelSegments?:(inputs:string[],output:string)=>Promise<unknown>};
const renderer=requireOptionalNativeModule<Renderer>("HoopcheckHighlightRenderer");
export function reelSegmentRendererAvailable(){return (Platform.OS==="ios"||Platform.OS==="android")&&typeof renderer?.joinReelSegments==="function";}
export async function joinLocalReelSegments(segments:readonly ReelSegment[],stillCurrent:()=>boolean){
 if(!reelSegmentRendererAvailable()||!stillCurrent())throw Error("Local Reel editor unavailable.");
 const snapshot=validateReelSegments(segments.map(s=>({...s})),2);
 for(const s of snapshot){if(!isCameraCacheFile(s.uri)||!/[.](mp4|mov)$/i.test(s.uri))throw Error("Choose a locally cached MP4 or MOV.");const file=guardNativeFileAccess(()=>new File(s.uri));if(!file.exists||file.size!==s.size)throw Error("A clip changed. Select it again.");}
 const destination=guardNativeFileAccess(()=>new File(Paths.cache,"hoopcheck-reel-"+randomUUID()+".mp4"));
 if(destination.exists||!isCameraCacheFile(destination.uri))throw Error("Local Reel export unavailable.");
 try{
  const video=parseReelJoinReceipt(await renderer!.joinReelSegments!(snapshot.map(s=>s.uri),destination.uri),snapshot,destination.uri);
  if(!stillCurrent()||!destination.exists||destination.size!==video.size)throw Error("Reel export cancelled.");
  return video;
 }catch(error){discardCameraFile(destination.uri);throw error;}
}

export function reelMuteAvailable(){return (Platform.OS==="ios"||Platform.OS==="android")&&typeof renderer?.muteReelSource==="function";}
export async function muteLocalReel(source:ReelSegment,stillCurrent:()=>boolean){
 if(!reelMuteAvailable()||!stillCurrent())throw Error("Local audio export unavailable.");
 const clip=validateReelSegments([{...source}])[0];
 if(!isCameraCacheFile(clip.uri)||!/[.](mp4|mov)$/i.test(clip.uri))throw Error("Choose a locally cached MP4 or MOV.");
 const file=guardNativeFileAccess(()=>new File(clip.uri));if(!file.exists||file.size!==clip.size)throw Error("Clip changed.");
 const destination=guardNativeFileAccess(()=>new File(Paths.cache,"hoopcheck-reel-"+randomUUID()+".mp4"));
 if(destination.exists||!isCameraCacheFile(destination.uri))throw Error("Local export unavailable.");
 try{const video=parseMutedReelReceipt(await renderer!.muteReelSource!(clip.uri,destination.uri),clip,destination.uri);if(!stillCurrent()||!destination.exists||destination.size!==video.size)throw Error("Silent export cancelled.");return video;}
 catch(error){discardCameraFile(destination.uri);throw error;}
}
