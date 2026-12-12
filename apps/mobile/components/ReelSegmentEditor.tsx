import {useEffect,useRef,useState} from "react";
import {Text,View} from "react-native";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {captureVideo,chooseVideo,type Video} from "../src/native/mediaSelection";
import {discardCameraFile,isCameraCacheFile} from "../src/native/cameraCapture";
import {joinLocalReelSegments} from "../src/native/reelSegmentExport";
import {moveReelSegment,validateReelSegments,type ReelSegment} from "../src/native/reelSegmentPolicy";
import {FeedVideo} from "./FeedVideo";

export function ReelSegmentEditor({enabled,onComplete,onClose}:{enabled:boolean;onComplete:(video:Video)=>boolean;onClose:()=>void}){
 const t=useEntryTheme(),[clips,setClips]=useState<ReelSegment[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[preview,setPreview]=useState<string|null>(null);
 const alive=useRef(false),active=useRef(enabled),lock=useRef(false);
 useEffect(()=>{active.current=enabled;},[enabled]);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const current=()=>alive.current&&active.current;
 async function add(camera:boolean){
  if(lock.current||!current())return;
  lock.current=true;setBusy(true);setMessage("");
  try{
   const v=await (camera?captureVideo():chooseVideo(60));
   if(!v||!current())return;
   if(!isCameraCacheFile(v.uri)||!/[.](mp4|mov)$/i.test(v.uri)||typeof v.durationMs!=="number")throw Error("Choose an MP4 or MOV available in the app cache.");
   const next=[...clips,{uri:v.uri,size:v.size,durationMs:v.durationMs}];
   validateReelSegments(next);setClips(next);setPreview(v.uri);
  }catch(error){if(current())setMessage(error instanceof Error?error.message:"Clip unavailable.");}
  finally{lock.current=false;if(current())setBusy(false);}
 }
 async function join(){
  if(lock.current||!current()||clips.length<2)return;
  lock.current=true;setBusy(true);setMessage("Exporting your ordered clips locally…");
  try{
   const video=await joinLocalReelSegments(clips,current);
   if(!current()||!onComplete(video)){discardCameraFile(video.uri);if(current())setMessage("Export was not accepted.");}
  }catch(error){if(current())setMessage(error instanceof Error?error.message:"Export failed. Your clips are kept.");}
  finally{lock.current=false;if(current())setBusy(false);}
 }
 return <View style={{gap:10,padding:12,borderWidth:1,borderColor:t.border,borderRadius:12}}>
  <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800"}}>Arrange your Reel clips</Text>
  <Text style={{color:t.muted}}>Up to six clips, 60 seconds and 50 MB in total. Record or trim each clip, rearrange it and export one local video. Nothing is uploaded here.</Text>
  <Text style={{color:t.foreground}}>{clips.length} clips · {(clips.reduce((n,c)=>n+c.durationMs,0)/1000).toFixed(1)} / 60 seconds</Text>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><Button secondary disabled={busy||!enabled||clips.length>=6} onPress={()=>void add(true)}>Record clip</Button><Button secondary disabled={busy||!enabled||clips.length>=6} onPress={()=>void add(false)}>Choose / trim clip</Button></View>
  {clips.map((c,i)=><View key={c.uri} style={{gap:6,padding:8,borderWidth:1,borderColor:t.border,borderRadius:10}}>
   <Text style={{color:t.foreground}}>Clip {i+1} · {(c.durationMs/1000).toFixed(1)}s</Text>
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
    <Button secondary disabled={busy} onPress={()=>setPreview(c.uri)}>Preview {i+1}</Button>
    <Button secondary disabled={busy||i===0} onPress={()=>setClips(old=>moveReelSegment(old,i,-1))}>Move earlier</Button>
    <Button secondary disabled={busy||i===clips.length-1} onPress={()=>setClips(old=>moveReelSegment(old,i,1))}>Move later</Button>
    <Button secondary disabled={busy} onPress={()=>{setClips(old=>old.filter(v=>v.uri!==c.uri));if(preview===c.uri)setPreview(null);}}>Remove clip</Button>
   </View>
  </View>)}
  {preview&&!busy?<FeedVideo key={preview} uri={preview} enabled={false} loop={false} height={220} onFailure={()=>setMessage("Clip preview unavailable.")}/>:null}
  <Button disabled={busy||!enabled||clips.length<2} onPress={()=>void join()}>Export combined video</Button>
  <Button secondary onPress={onClose}>Close editor</Button>
  {message?<Text accessibilityRole="alert" style={{color:t.foreground}}>{message}</Text>:null}
 </View>;
}
