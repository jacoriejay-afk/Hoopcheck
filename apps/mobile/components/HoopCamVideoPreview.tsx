import {useEffect,useRef,useState} from "react";
import {StyleSheet,View,AppState,Platform} from "react-native";
import {createVideoPlayer,VideoView,type VideoPlayer} from "expo-video";
import {hoopCamPreviewLifetime,waitForHoopCamForeground} from "../src/native/hoopCamPreviewLifetime";

export type HoopCamPlayback={durationSeconds:number;currentSeconds:number};
export type HoopCamPreviewHandle={seek:(seconds:number)=>void;pause:()=>void};

export function HoopCamVideoPreview({uri,editing,onFailure,onPlayback,onHandle,hideControls=false,volume=1,fill=false}:{uri:string;editing:boolean;hideControls?:boolean;volume?:number;fill?:boolean;onFailure:()=>void;onPlayback:(value:HoopCamPlayback)=>void;onHandle:(handle:HoopCamPreviewHandle|null)=>void}){
 const [owned,setOwned]=useState<{uri:string;player:VideoPlayer}|null>(null);
 const volumeRef=useRef(volume);
 const activePlayer=useRef<{uri:string;player:VideoPlayer}|null>(null);
 useEffect(()=>{volumeRef.current=volume;const active=activePlayer.current;if(active?.uri===uri){try{active.player.volume=Number.isFinite(volume)?Math.max(0,Math.min(1,volume)):1;}catch{/* Inactive lease. */}}},[uri,volume]);
 const callbacks=useRef({onFailure,onPlayback,onHandle});
 useEffect(()=>{callbacks.current={onFailure,onPlayback,onHandle};},[onFailure,onPlayback,onHandle]);
 useEffect(()=>{
  let active=true,pause:(()=>void)|undefined;
  const owner=new AbortController();
  const waitForForeground=()=>waitForHoopCamForeground(
   ()=>AppState.currentState==="active",
   notify=>{const state=AppState.addEventListener("change",notify);return ()=>state.remove();},
   owner.signal,
  );
  const lease=hoopCamPreviewLifetime.run(uri,async detached=>{
   while(active&&AppState.currentState!=="active"){if(!await waitForForeground())return;}
   if(!active)return;
   const player=createVideoPlayer(null);
   const bound=()=>active&&AppState.currentState==="active";
   const report=()=>{
    if(!bound())return;
    try{
     const duration=player.duration,current=player.currentTime;
     callbacks.current.onPlayback({
      durationSeconds:Number.isFinite(duration)?Math.max(0,duration):0,
      currentSeconds:Number.isFinite(current)?Math.max(0,current):0,
     });
    }catch{if(bound())callbacks.current.onFailure();}
   };
   const remove:(()=>void)[]=[];
   let handedToView=false;
   try{
    player.loop=false;
    player.volume=Number.isFinite(volumeRef.current)?Math.max(0,Math.min(1,volumeRef.current)):1;
    player.timeUpdateEventInterval=.2;
    pause=()=>{try{player.pause();}catch{/* Native player already unavailable. */}};
    const state=AppState.addEventListener("change",value=>{if(value!=="active")pause?.();});
    remove.push(()=>state.remove());
    const progress=player.addListener("timeUpdate",report);
    remove.push(()=>progress.remove());
    const status=player.addListener("statusChange",value=>{if(!bound())return;if(value.status==="error")callbacks.current.onFailure();else report();});
    remove.push(()=>status.remove());
    const source=player.addListener("sourceLoad",report);
    remove.push(()=>source.remove());
    // iOS asset loading is asynchronous. Keep the native lease until
    // replaceAsync is settled even when the user navigates away immediately.
    await player.replaceAsync(uri);
    while(active&&AppState.currentState!=="active"){if(!await waitForForeground())return;}
    if(bound()){
     // From this point a VideoView may attach, even before this callback returns.
     handedToView=true;
     activePlayer.current={uri,player};
     setOwned({uri,player});
     report();
     callbacks.current.onHandle({pause:()=>{if(bound())pause?.();},seek:seconds=>{
      if(!bound()||!Number.isFinite(seconds))return;
      try{const duration=player.duration;if(!Number.isFinite(duration)||duration<=0)return;pause?.();player.currentTime=Math.max(0,Math.min(seconds,duration));report();}catch{if(bound())callbacks.current.onFailure();}
     }});
    }
   }catch{if(bound())callbacks.current.onFailure();}
   finally{
    // Only an installed player has a VideoView to detach. A failed source
    // load otherwise blocks every queued preview until its error UI unmounts.
    if(handedToView)await detached;
    for(const unsubscribe of remove)try{unsubscribe();}catch{/* Native emitter already unavailable. */}
    pause?.();
    try{player.release();}catch{/* Native player already unavailable. */}
    pause=undefined;
   }
  });
  void lease.result.catch(()=>{if(active)callbacks.current.onFailure();});
  return ()=>{active=false;owner.abort();activePlayer.current=null;callbacks.current.onHandle(null);pause?.();lease.detach();};
 },[uri]);
 const player=owned?.uri===uri?owned.player:null;
 return <View style={{flex:1,backgroundColor:"#111"}}>{player?<VideoView accessibilityLabel="HoopCam video preview" player={player} style={StyleSheet.absoluteFill} contentFit={fill?"cover":"contain"} nativeControls={!hideControls} surfaceType={Platform.OS==="android"&&editing?"textureView":"surfaceView"} allowsFullscreen={!editing} allowsPictureInPicture={false}/>:null}</View>;
}
