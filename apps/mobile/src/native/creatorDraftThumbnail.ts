import {hoopCamPreviewLifetime,waitForHoopCamForeground} from "./hoopCamPreviewLifetime.ts";

type ThumbnailPlayer<T>={
 replaceAsync:(uri:string)=>Promise<void>;
 generateThumbnailsAsync:(seconds:number,options:{maxWidth:number;maxHeight:number})=>Promise<readonly T[]>;
 release:()=>void;
};
type ThumbnailScope<T>={
 current:()=>boolean;
 signal:AbortSignal;
 isForeground:()=>boolean;
 subscribe:(notify:()=>void)=>()=>void;
 createPlayer:()=>ThumbnailPlayer<T>;
 lifetime?:typeof hoopCamPreviewLifetime;
};

/** Local cover generation shares HoopCam's decoder lease. A shelf never starts
 * native work in the background or competes with the editor's playback.
 * Native replace/generate promises must settle before releasing their player. */
export async function readCreatorDraftThumbnail<T>(uri:string,scope:ThumbnailScope<T>):Promise<T|null>{
 const bound=()=>scope.current()&&!scope.signal.aborted;
 const foreground=()=>waitForHoopCamForeground(scope.isForeground,scope.subscribe,scope.signal);
 const lifetime=scope.lifetime??hoopCamPreviewLifetime;
 while(bound()){
  if(!await foreground()||!bound())return null;
  const lease=lifetime.run(uri,async():Promise<{deferred:true}|{deferred:false;thumbnail:T|null}>=>{
   if(!bound())return {deferred:false,thumbnail:null};
   if(!scope.isForeground())return {deferred:true};
   const player=scope.createPlayer();
   try{
    await player.replaceAsync(uri);
    if(!bound())return {deferred:false,thumbnail:null};
    if(!scope.isForeground())return {deferred:true};
    const [first]=await player.generateThumbnailsAsync(0,{maxWidth:220,maxHeight:300});
    return {deferred:false,thumbnail:bound()?first??null:null};
   }finally{
    try{player.release();}catch{/* Native player already unavailable. */}
   }
  });
  const result=await lease.result;
  if(result.deferred)continue;
  if(result.thumbnail===null||!bound())return null;
  // If the app was suspended during generation, keep the result without
  // retaining its decoder. Publish to the same shelf only on foreground.
  while(bound()&&!scope.isForeground()){if(!await foreground())return null;}
  return bound()?result.thumbnail:null;
 }
 return null;
}
