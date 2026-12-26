import { guardNativeDeviceAction, guardNativeExternalAction, guardNativeRawHttp, guardNativeFileAccess } from "../../src/native/reviewRawEffects";
import {useForegroundHomeResetProtection} from "../../src/native/useForegroundHomeResetProtection";
import {nativeEnvironment} from "../../src/lib/runtimeEnvironment";
import {useNativeLanguage} from "../../src/native/NativeLanguageProvider";
import {privateGroupMediaText} from "../../../../lib/mobile-copy/private-group-media-copy";
import {useEffect,useRef,useState} from "react";
import {Text,View} from "react-native";
import {fetch as expoFetch} from "expo/fetch";
import {File,Paths} from "expo-file-system";
import {randomUUID} from "expo-crypto";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";
import {useAudioPlayer,useAudioPlayerStatus} from "expo-audio";
import {Button} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {supabase} from "../../src/lib/supabase";
import {preparePhoto} from "../../src/native/mediaSelection";
import {hoopChatVoiceEnabled} from "../../src/native/hoopChatVoice";
import {VoiceMessageControls} from "./VoiceMessageControls";
import {downloadPrivateGroupMedia,listPrivateGroupMedia,privateGroupMediaLimit,uploadPrivateGroupMedia,type PrivateGroupMedia,type PrivateGroupMediaMime} from "../../../../lib/hoopgroups/private-chat";

const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()??"";
const nativeFetch=(url:string,init:RequestInit)=>{
 if(nativeEnvironment().mode!=="ordinary")throw Error("Isolated private media unavailable.");
 if(init.body!=null&&!(init.body instanceof ArrayBuffer))throw Error("Invalid media body.");
 return guardNativeRawHttp(()=>expoFetch(url,{...init,signal:init.signal??undefined,body:init.body instanceof ArrayBuffer?init.body:undefined}));
};
const discard=(file:File|null)=>{try{if(file?.exists)file.delete();}catch{/* Temporary app cache; no provider call. */}};
export function PrivateGroupMediaPanel({owner,group,message,mine}:{owner:string;group:string;message:string;mine:boolean}){
 const {language}=useNativeLanguage();const text=(key:Parameters<typeof privateGroupMediaText>[1])=>privateGroupMediaText(language,key);
 const [draft,setDraft]=useState<{bytes:ArrayBuffer;id:string;mime:PrivateGroupMediaMime}|null>(null);
 const [asset,setAsset]=useState<PrivateGroupMedia|null>(null);
 const [audio,setAudio]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 useForegroundHomeResetProtection(Boolean(draft||busy));
 const [notice,setNotice]=useState("");
 const reqRef=useRef<AbortController|null>(null),fileRef=useRef<File|null>(null),mountedRef=useRef(true);
 const theme=useEntryTheme();
 const player=useAudioPlayer(audio?{uri:audio}:null);
 const status=useAudioPlayerStatus(player);
 useEffect(()=>{mountedRef.current=true;return()=>{mountedRef.current=false;reqRef.current?.abort();discard(fileRef.current);};},[]);
 async function task(run:(signal:AbortSignal)=>Promise<void>){
  if(nativeEnvironment().mode!=="ordinary"||!mountedRef.current||reqRef.current||!origin)return;
  const c=new AbortController();reqRef.current=c;setBusy(true);setNotice("");
  const timeout=setTimeout(()=>c.abort(),25000);
  try{await run(c.signal);}catch{if(mountedRef.current&&reqRef.current===c)setNotice(text("retry"));}
  finally{clearTimeout(timeout);if(reqRef.current===c){reqRef.current=null;if(mountedRef.current)setBusy(false);}}
 }
 async function stage(uri:string,mime:PrivateGroupMediaMime,signal:AbortSignal){
  const f=guardNativeFileAccess(()=>new File(uri));
  if(!uri.startsWith("file://")||!f.size||f.size>privateGroupMediaLimit)throw Error("Attachment unavailable.");
  const bytes=await f.arrayBuffer();
  if(!signal.aborted&&mountedRef.current&&bytes.byteLength<=privateGroupMediaLimit)setDraft({bytes,mime,id:randomUUID()});
 }
 function pick(){return task(async signal=>{
  const result=await guardNativeDeviceAction(()=>ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],exif:false,base64:false}));
  if(signal.aborted||result.canceled)return;
  const picked=result.assets[0],photo=await preparePhoto(picked);
  try { await stage(photo.uri,"image/jpeg",signal); } finally { if(photo.uri!==picked.uri&&photo.uri.startsWith("file:"))discard(guardNativeFileAccess(()=>new File(photo.uri))); }
 });}
 const submit=()=>draft&&task(async signal=>{
  await uploadPrivateGroupMedia(supabase,owner,group,message,draft.id,origin,draft.bytes,draft.mime,signal,nativeFetch);
  if(!signal.aborted){setDraft(null);setNotice(text("pending"));}
 });
 const refresh=()=>task(async signal=>{
  const x=await listPrivateGroupMedia(supabase,owner,group,message,signal);
  if(signal.aborted)return;
  if(asset?.id!==x?.id){player.pause();setAudio(null);discard(fileRef.current);fileRef.current=null;}
  setAsset(x);if(!x)setNotice(text("empty"));
 });
 const open=()=>asset&&task(async signal=>{
   const bytes=await downloadPrivateGroupMedia(supabase,owner,group,asset,origin,signal,nativeFetch);
   if(signal.aborted)return;
   const f=guardNativeFileAccess(()=>new File(Paths.cache,"group-preview-"+randomUUID()+"."+(asset.mime==="audio/mp4"?"m4a":asset.mime==="image/jpeg"?"jpg":"pdf")));
   f.create();f.write(new Uint8Array(bytes));
   discard(fileRef.current);fileRef.current=f;
   if(asset.mime==="audio/mp4"){setAudio(f.uri);return;}
   try{if(!await Sharing.isAvailableAsync()||signal.aborted)throw Error("Opening attachment unsupported.");
    await guardNativeExternalAction(()=>Sharing.shareAsync(f.uri,{mimeType:asset.mime}));}
   finally{discard(f);if(fileRef.current===f)fileRef.current=null;}
 });
 return <View style={{gap:8}}>
  <Button secondary disabled={busy} onPress={()=>void refresh()}>{text("check")}</Button>
  {asset?<Button secondary disabled={busy} onPress={()=>void open()}>{text("open")}</Button>:null}
  {audio?<Button secondary onPress={()=>{if(status.playing)player.pause();else player.play();}}>{status.playing?text("pause"):text("play")}</Button>:null}
  {mine&&!asset?<><Button secondary disabled={busy} onPress={()=>void pick()}>{text("pick")}</Button>
  {hoopChatVoiceEnabled?<VoiceMessageControls labels={{record:text("record"),stop:text("stop")}} disabled={busy} onSend={(_,uri)=>void task(async signal=>{try{await stage(uri,"audio/mp4",signal);}finally{discard(guardNativeFileAccess(()=>new File(uri)));}})} onError={()=>setNotice(text("retry"))}/>:null}
  {draft?<Button secondary disabled={busy} onPress={()=>void submit()}>{text("submit")}</Button>:null}</>:null}
  {notice?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{notice}</Text>:null}
 </View>;
}
