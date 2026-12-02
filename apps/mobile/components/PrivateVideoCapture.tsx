import {useCallback,useEffect,useRef,useState} from "react";
import {AppState,Platform,ScrollView,Text,View} from "react-native";
import {File} from "expo-file-system";
import {nativeVerificationSubmissionEnabled,requestVerificationUpload,verificationStagingBucket} from "../src/native/verificationVideoSubmission";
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
 const [consent,setConsent]=useState(false),[submitted,setSubmitted]=useState(false),[uploadAttempted,setUploadAttempted]=useState(false);
 const uploadAbort=useRef<AbortController|null>(null),attempted=useRef(false);
 const draft=useRef<string|null>(null),focused=useRef(false),generation=useRef(0),captureEpoch=useRef(createCaptureEpoch()),lock=useRef(false),invalidated=useRef(false),mounted=useRef(true);
 const discard=useCallback(()=>{const previous=draft.current;draft.current=null;if(previous)discardCameraFile(previous);},[]);
 const clear=useCallback(()=>{generation.current++;uploadAbort.current?.abort();captureEpoch.current.invalidate();discard();setUri(null);setOpen(null);setMessage("");setConsent(false);setSubmitted(false);attempted.current=false;setUploadAttempted(false);},[discard]);
 useFocusEffect(useCallback(()=>{focused.current=true;return()=>{focused.current=false;clear();};},[clear]));
 useEffect(()=>{
  mounted.current=true;
  const app=AppState.addEventListener("change",state=>{if(state==="background")clear();});
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{if(session?.user.id!==owner){invalidated.current=true;clear();setInvalid(true);}});
  return()=>{mounted.current=false;generation.current++;uploadAbort.current?.abort();captureEpoch.current.invalidate();discard();app.remove();subscription.unsubscribe();};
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
 async function submit(){
  const epoch=generation.current, local=draft.current;
  if(purpose!=="verification"||!nativeVerificationSubmissionEnabled||!consent||!local||!current(epoch)||lock.current||attempted.current)return;
  lock.current=true;setBusy(true);setMessage("");
  const controller=new AbortController();uploadAbort.current=controller;
  const timer=setTimeout(()=>controller.abort(),120000);
  const alive=()=>current(epoch)&&!controller.signal.aborted;
  try{
   const video=prepareCameraVideo(local);
   if(video.type!=="video/mp4"&&video.type!=="video/quicktime")throw Error("Unsupported verification video format");
   const initial=await readWithDeadline(()=>supabase.auth.getSession());
   const token=initial.data.session?.access_token;
   if(initial.error||initial.data.session?.user.id!==owner||!token||!alive())throw Error("Session changed");
   const verified=await readWithDeadline(()=>supabase.auth.getUser(token));
   if(verified.error||verified.data.user?.id!==owner||!alive())throw Error("Session changed");
   const sameSession=async()=>{
    const session=await readWithDeadline(()=>supabase.auth.getSession());
    if(session.error||session.data.session?.user.id!==owner||session.data.session?.access_token!==token||!alive())throw Error("Session changed");
   };
   const pending=await supabase.from("player_verification_requests").select("id").eq("user_id",owner).eq("status","pending").limit(2).abortSignal(controller.signal);
   if(pending.error||pending.data?.length!==1||!alive())throw Error("Pending request unavailable");
   const bytes=await new File(local).arrayBuffer();
   if(bytes.byteLength!==video.size||!alive())throw Error("Recording changed");
   await sameSession();
   // Once a reservation is attempted, never retry blindly with the same clip.
   attempted.current=true;setUploadAttempted(true);
   const grant=await requestVerificationUpload({owner,requestId:pending.data[0].id,contentType:video.type,size:video.size,consent:true,token,signal:controller.signal});
   await sameSession();
   const result=await supabase.storage.from(verificationStagingBucket).uploadToSignedUrl(grant.path,grant.token,bytes,{contentType:video.type,upsert:false});
   if(result.error||result.data?.path!==grant.path)throw Error("Upload unavailable");
   await sameSession();
   discard();setUri(null);setConsent(false);setSubmitted(true);setMessage("Video uploaded privately for processing. Verification has not been approved.");
  }catch{
   if(current(epoch))setMessage(attempted.current?"Unable to confirm the upload. Do not retry immediately; check your verification request later.":"Unable to submit. Check that you have one pending professional verification request and an active connection.");
  }finally{
   clearTimeout(timer);if(uploadAbort.current===controller)uploadAbort.current=null;
   lock.current=false;if(mounted.current)setBusy(false);
  }
 }
 function accept(epoch:number,capture:NativeCapture){
  if(capture.kind!=="video"||!current(generation.current)||!captureEpoch.current.matches(epoch)||!isCameraCacheFile(capture.video.uri))return false;
  try{const video=prepareCameraVideo(capture.video.uri);discard();setConsent(false);setSubmitted(false);attempted.current=false;setUploadAttempted(false);draft.current=video.uri;captureEpoch.current.invalidate();setUri(video.uri);setOpen(null);setMessage("");return true;}catch{return false;}
 }
 const failure=useCallback(()=>{setMessage("Preview unavailable. Discard and record again.");},[]);
 if(invalid)return <Text accessibilityRole="alert" style={{color:t.muted,padding:20}}>Your account changed. Reopen this screen.</Text>;
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:20,paddingBottom:120,gap:16}}>
  <Text accessibilityRole="header" style={{fontSize:26,fontWeight:"800",color:t.foreground}}>{purpose==="highlight"?"Highlight Camera":"Private verification video"}</Text>
  <GlassCard>
   <Text style={{color:t.muted}}>{purpose==="highlight"?"Record and review a basketball clip. This local preview is unbranded and cannot be exported or published.":"Record only when you choose. Record professional basketball evidence only. This is not proof of identity or verification approval. Do not record documents or other sensitive information."}</Text>
   <Text style={{color:t.muted}}>Up to 60 seconds and 50 MB. Nothing is automatically uploaded or saved to your photo library. Discard the recording when finished.</Text>
   {uri?<><FeedVideo uri={uri} enabled loop={false} onFailure={failure} height={220}/><Button secondary disabled={busy} onPress={clear}>Discard recording</Button>
   {purpose==="verification"&&nativeVerificationSubmissionEnabled?<><Text style={{color:t.muted}}>If you choose to submit, HoopCheck will upload this recording to private storage for processing and authorized review. It will not be published or automatically approve verification.</Text><Button secondary disabled={busy||uploadAttempted} onPress={()=>setConsent(value=>!value)}>{consent?"Consent confirmed — tap to revoke":"I consent to private processing and review"}</Button><Button disabled={busy||!consent||uploadAttempted} onPress={()=>void submit()}>{busy?"Uploading privately…":"Submit private video"}</Button></>:null}
   </>:submitted?<Text style={{color:t.foreground}}>Submission uploaded; verification decision pending.</Text>:<Button disabled={busy} onPress={()=>void start()}>{busy?"Checking access…":"Open video camera"}</Button>}
   {message?<Text accessibilityRole="alert" style={{color:t.foreground}}>{message}</Text>:null}
  </GlassCard>
  {open!==null?<HoopCheckCamera videoOnly key={open} onClose={()=>{if(captureEpoch.current.matches(open)){captureEpoch.current.invalidate();setOpen(null);}}} onCapture={capture=>accept(open,capture)}/>:null}
 </ScrollView>;
}
