import {useCallback,useEffect,useRef,useState} from "react";
import {AppState,Platform,ScrollView,Text,View} from "react-native";
import {useFocusEffect,useRouter} from "expo-router";
import {Button,GlassCard} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useNativeAccount} from "../src/native/useNativeAccount";
import {nativeCameraEnabled,discardCameraFile,isCameraCacheFile,prepareCameraVideo,type NativeCapture} from "../src/native/cameraCapture";
import {privateCaptureAllowed,createCaptureEpoch,type PrivateCapturePurpose} from "../src/native/privateVideoCapture";
import {HoopCheckCamera} from "./HoopCheckCamera";
import {FeedVideo} from "./FeedVideo";
import {supabase} from "../src/lib/supabase";
import {readWithDeadline} from "../src/native/readDeadline";

export function PrivateVideoCapture({purpose}:{purpose:PrivateCapturePurpose}){
 const t=useEntryTheme(),router=useRouter(),{account,loading,retry}=useNativeAccount();
 if(loading&&!account)return <View style={{flex:1,padding:20,backgroundColor:t.background}}><Text style={{color:t.foreground}}>Checking account…</Text><Button secondary onPress={retry}>Retry account access</Button></View>;
 if(!account||!privateCaptureAllowed(purpose,account.user.accountType,Platform.OS,nativeCameraEnabled))return <View style={{flex:1,padding:20,gap:12,backgroundColor:t.background}}><Text style={{color:t.foreground}}>Private video capture is unavailable for this account or release.</Text><Button secondary onPress={()=>router.replace("/account")}>Back to account</Button></View>;
 return <CaptureContent key={account.user.id+":"+purpose} owner={account.user.id} purpose={purpose}/>;
}
function CaptureContent({owner,purpose}:{owner:string;purpose:PrivateCapturePurpose}){
 const t=useEntryTheme();
 const [open,setOpen]=useState<number|null>(null),[uri,setUri]=useState<string|null>(null),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[invalid,setInvalid]=useState(false);
 const draft=useRef<string|null>(null),focused=useRef(false),generation=useRef(0),captureEpoch=useRef(createCaptureEpoch()),lock=useRef(false),invalidated=useRef(false),mounted=useRef(true);
 const discard=useCallback(()=>{const previous=draft.current;draft.current=null;if(previous)discardCameraFile(previous);},[]);
 const clear=useCallback(()=>{generation.current++;captureEpoch.current.invalidate();discard();setUri(null);setOpen(null);setMessage("");},[discard]);
 useFocusEffect(useCallback(()=>{focused.current=true;return()=>{focused.current=false;clear();};},[clear]));
 useEffect(()=>{
  mounted.current=true;
  const app=AppState.addEventListener("change",state=>{if(state==="background")clear();});
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{if(session?.user.id!==owner){invalidated.current=true;clear();setInvalid(true);}});
  return()=>{mounted.current=false;generation.current++;captureEpoch.current.invalidate();discard();app.remove();subscription.unsubscribe();};
 },[owner,clear,discard]);
 function current(epoch:number){return mounted.current&&focused.current&&!invalidated.current&&AppState.currentState==="active"&&generation.current===epoch;}
 async function start(){
  const epoch=generation.current;
  if(lock.current||!current(epoch))return;
  lock.current=true;setBusy(true);setMessage("");
  try{
   const {data,error}=await readWithDeadline(()=>supabase.auth.getSession());
   if(error||data.session?.user.id!==owner||!current(epoch))throw Error("Session changed");
   const verified=await readWithDeadline(()=>supabase.auth.getUser(data.session!.access_token));
   if(verified.error||verified.data.user?.id!==owner||!current(epoch))throw Error("Session changed");
   discard();setUri(null);setOpen(captureEpoch.current.begin());
  }catch{if(current(epoch))setMessage("Unable to verify account access. Try again.");}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 function accept(epoch:number,capture:NativeCapture){
  if(capture.kind!=="video"||!current(generation.current)||!captureEpoch.current.matches(epoch)||!isCameraCacheFile(capture.video.uri))return false;
  try{const video=prepareCameraVideo(capture.video.uri);discard();draft.current=video.uri;captureEpoch.current.invalidate();setUri(video.uri);setOpen(null);setMessage("");return true;}catch{return false;}
 }
 const failure=useCallback(()=>{setMessage("Preview unavailable. Discard and record again.");},[]);
 if(invalid)return <Text accessibilityRole="alert" style={{color:t.muted,padding:20}}>Your account changed. Reopen this screen.</Text>;
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:20,paddingBottom:120,gap:16}}>
  <Text accessibilityRole="header" style={{fontSize:26,fontWeight:"800",color:t.foreground}}>{purpose==="highlight"?"Highlight Camera":"Private verification video"}</Text>
  <GlassCard>
   <Text style={{color:t.muted}}>{purpose==="highlight"?"Record and review a basketball clip. This local preview is unbranded and cannot be exported or published.":"Record only when you choose. This local preview is not an official submission, proof of identity or verification approval. Do not record documents or other sensitive information."}</Text>
   <Text style={{color:t.muted}}>Up to 60 seconds and 50 MB. Nothing is automatically uploaded or saved to your photo library. Discard the recording when finished.</Text>
   {uri?<><FeedVideo uri={uri} enabled loop={false} onFailure={failure} height={220}/><Button secondary onPress={clear}>Discard recording</Button></>:<Button disabled={busy} onPress={()=>void start()}>{busy?"Checking access…":"Open video camera"}</Button>}
   {message?<Text accessibilityRole="alert" style={{color:t.foreground}}>{message}</Text>:null}
  </GlassCard>
  {open!==null?<HoopCheckCamera videoOnly key={open} onClose={()=>{if(captureEpoch.current.matches(open)){captureEpoch.current.invalidate();setOpen(null);}}} onCapture={capture=>accept(open,capture)}/>:null}
 </ScrollView>;
}
