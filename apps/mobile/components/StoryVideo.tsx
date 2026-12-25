import {boundedResumePosition} from "../src/native/mediaResumePosition";
import {useEffect,useRef} from "react";
import {AppState,Platform} from "react-native";
import {VideoView,useVideoPlayer} from "expo-video";
import {storyExpiryRemaining,storyFraction} from "../src/native/storyPlayback";

export type StoryVideoControls={playing:boolean;expiresAt:string;muted:boolean;initialPosition?:number;onPosition?:(seconds:number)=>void;onReady:()=>void;onProgress:(fraction:number)=>void;onEnd:()=>void};

export function StoryVideo({uri,height,controls,onDisplay,onFailure}:{uri:string;height:number;controls:StoryVideoControls;onDisplay:()=>void;onFailure:()=>void}) {
  const player=useVideoPlayer(uri,value=>{value.loop=false;value.muted=true;value.timeUpdateEventInterval=.15;});
  const latest=useRef(controls),seekApplied=useRef(false);
  useEffect(()=>{latest.current=controls;},[controls]);
  useEffect(()=>{
    // eslint-disable-next-line react-hooks/immutability -- native player mute is imperative.
    player.muted=controls.muted;
  },[controls.muted,player]);
  useEffect(()=>{
    const sync=()=>{if(controls.playing&&AppState.currentState==="active"&&storyExpiryRemaining(controls.expiresAt,Date.now())>0) player.play();else player.pause();};
    sync();
    const sub=AppState.addEventListener("change",sync);
    // useVideoPlayer owns native disposal. Do not call into a potentially released
    // shared object from an effect cleanup during foreground changes or route teardown.
    return ()=>sub.remove();
  },[controls.playing,controls.expiresAt,player]);
  useEffect(()=>{
    const ready=()=>{
      if(!seekApplied.current){
        seekApplied.current=true;
        const target=boundedResumePosition(latest.current.initialPosition??0,player.duration);
        if(target!==null&&target>0&&storyExpiryRemaining(latest.current.expiresAt,Date.now())>0){try{player.seekBy(target-player.currentTime);}catch{/* Stay paused if seeking is unavailable. */}}
      }
      latest.current.onReady();
    };
    const status=player.addListener("statusChange",event=>{
      if(event.status==="readyToPlay") ready();
      else if(event.status==="error")onFailure();
    });
    const time=player.addListener("timeUpdate",event=>{latest.current.onProgress(storyFraction(event.currentTime,player.duration));const position=boundedResumePosition(event.currentTime,player.duration);if(position!==null)latest.current.onPosition?.(position);});
    const end=player.addListener("playToEnd",()=>{if(AppState.currentState==="active"&&latest.current.playing&&storyExpiryRemaining(latest.current.expiresAt,Date.now())>0)latest.current.onEnd();});
    if(player.status==="readyToPlay")ready();
    else if(player.status==="error")onFailure();
    return ()=>{status.remove();time.remove();end.remove();};
  },[onFailure,player]);
  return <VideoView accessible accessibilityLabel="HoopStories video" player={player} onFirstFrameRender={onDisplay} style={{width:"100%",height}} contentFit="contain" surfaceType={Platform.OS==="android"?"textureView":"surfaceView"} nativeControls={false} allowsFullscreen={false} allowsPictureInPicture={false}/>;
}
