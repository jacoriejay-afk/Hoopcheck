import { guardNativeDeviceAction, guardNativeFileAccess } from "../../src/native/reviewRawEffects";
import {useForegroundHomeResetProtection} from "../../src/native/useForegroundHomeResetProtection";
import {checkedDmBytes,createDmUploadLedger,dmMediaSendArguments} from "../../../../lib/hoopchat/dm-media-transport";
import {useEffect,useRef,useState} from "react";
import {Modal,Pressable,ScrollView,View,useWindowDimensions} from "react-native";
import {Image} from "expo-image";
import * as ImagePicker from "expo-image-picker";
import {ImageManipulator,SaveFormat} from "expo-image-manipulator";
import {File} from "expo-file-system";
import {randomUUID} from "expo-crypto";
import {Ionicons} from "@expo/vector-icons";
import {useAudioPlayer,useAudioPlayerStatus,useAudioRecorder,useAudioRecorderState,RecordingPresets,requestRecordingPermissionsAsync,setAudioModeAsync} from "expo-audio";
import {useVideoPlayer,VideoView} from "expo-video";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {directMessagesClient} from "../../../../lib/hoopchat/dm1-client";
import type {DmAttachment as ContractAttachment} from "../../../../lib/hoopchat/dm1-contract";
import type {EntryTheme} from "../../src/theme";
import {Button} from "../../src/primitives";
import {AppText as Text} from "../AppText";
import {
 DM_PHOTO_LONG_EDGE,DM_PHOTO_RENDITION_LONG_EDGE,VOICE_MAX_SECONDS,
 dmMediaFileName,dmMediaRenditionPath,dmMediaStoragePath,formatMediaDuration,
 localVoiceWaveforms,nextPlaybackRate,normalizeWaveform,resolveDmMediaSignedUrl,
 uploadDmMediaFile,voicePlaybackMemory,voiceTiming,
 type DmAttachment,type DmMediaDescriptor,type DmStagedMedia,
} from "../../src/native/dmMedia";

type MediaApi=ReturnType<typeof directMessagesClient>;

// ---------------------------------------------------------------------------
// Staging: capture (the app's camera entry, as in mediaSelection) + gallery.
// Photos are resized with the app's image tooling (expo-image-manipulator)
// so the long edge is at most DM_PHOTO_LONG_EDGE, plus a small rendition.
// ---------------------------------------------------------------------------

async function renderResized(uri:string,width:number,height:number,longEdge:number){
 const context=ImageManipulator.manipulate(uri);
 try{
  if(Math.max(width,height)>longEdge){
   if(width>=height)context.resize({width:longEdge});else context.resize({height:longEdge});
  }
  const rendered=await context.renderAsync();
  try{return await rendered.saveAsync({format:SaveFormat.JPEG,compress:0.85,base64:false});}
  finally{rendered.release();}
 }finally{context.release();}
}

function fileSize(uri:string):number|null{
 try{const size=guardNativeFileAccess(()=>new File(uri)).size;return Number.isSafeInteger(size)&&size>0?size:null;}catch{return null;}
}

function normalizedDmMime(type:string){return type==="audio/m4a"||type==="audio/x-m4a"?"audio/mp4":type;}
function validateLocalMedia(uri:string,size:number|null,kind:string,mime:string){
 if(!/^(file:|content:)/.test(uri))throw Error("Choose a local media file.");
 const f=guardNativeFileAccess(()=>new File(uri));
 checkedDmBytes(f.exists?f.size:0,size,kind,mime);
 const reported=normalizedDmMime(f.type||"");
 if(reported&&reported!=="application/octet-stream"&&reported!==mime)throw Error("Media type changed.");
 return f;
}
async function fileArrayBuffer(uri:string,size:number|null,kind:string,mime:string):Promise<ArrayBuffer>{
 const f=validateLocalMedia(uri,size,kind,mime);
 const bytes=await f.bytes();
 checkedDmBytes(bytes.byteLength,size,kind,mime);
 validateLocalMedia(uri,size,kind,mime);
 // Avoid a second full-file allocation when the native byte view is exact.
 if(bytes.buffer instanceof ArrayBuffer&&bytes.byteOffset===0&&bytes.byteLength===bytes.buffer.byteLength)return bytes.buffer;
 return bytes.slice().buffer as ArrayBuffer;
}

async function stagePhoto(asset:ImagePicker.ImagePickerAsset):Promise<DmStagedMedia>{
 const prepared=await renderResized(asset.uri,asset.width,asset.height,DM_PHOTO_LONG_EDGE);
 const scale=Math.min(1,DM_PHOTO_LONG_EDGE/Math.max(asset.width,asset.height));
 const width=Math.round(asset.width*scale),height=Math.round(asset.height*scale);
 const rendition=await renderResized(prepared.uri,width,height,DM_PHOTO_RENDITION_LONG_EDGE);
 return {id:randomUUID(),kind:"photo",uri:prepared.uri,fileName:dmMediaFileName("photo","image/jpeg"),contentType:"image/jpeg",width,height,durationSeconds:null,sizeBytes:fileSize(prepared.uri),renditionUri:rendition.uri,renditionSizeBytes:fileSize(rendition.uri),waveform:null,state:"staged",error:null};
}

function stageVideo(asset:ImagePicker.ImagePickerAsset):DmStagedMedia{
 const mime=asset.mimeType||(/\.mov$/i.test(asset.fileName||asset.uri)?"video/quicktime":/\.mp4$/i.test(asset.fileName||asset.uri)?"video/mp4":/\.webm$/i.test(asset.fileName||asset.uri)?"video/webm":"");
 const size=fileSize(asset.uri);validateLocalMedia(asset.uri,size,"video",mime);
 const extension=mime==="video/quicktime"?"mov":mime==="video/webm"?"webm":"mp4";
 return {id:randomUUID(),kind:"video",uri:asset.uri,fileName:"video."+extension,contentType:mime,width:asset.width||null,height:asset.height||null,durationSeconds:typeof asset.duration==="number"&&asset.duration>0?Math.round(asset.duration/1000):null,sizeBytes:size,renditionUri:null,waveform:null,state:"staged",error:null};
}

export async function pickDmPhoto():Promise<DmStagedMedia|null>{
 const result=await guardNativeDeviceAction(()=>ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],exif:false,base64:false,quality:1}));
 if(result.canceled||!result.assets[0])return null;
 return stagePhoto(result.assets[0]);
}

export async function captureDmPhoto():Promise<DmStagedMedia|null>{
 const permission=await guardNativeDeviceAction(()=>ImagePicker.requestCameraPermissionsAsync());
 if(!permission.granted)throw Error("Camera permission is needed to take a photo.");
 const result=await guardNativeDeviceAction(()=>ImagePicker.launchCameraAsync({mediaTypes:["images"],exif:false,base64:false,quality:1}));
 if(result.canceled||!result.assets[0])return null;
 return stagePhoto(result.assets[0]);
}

export async function pickDmVideo():Promise<DmStagedMedia|null>{
 const result=await guardNativeDeviceAction(()=>ImagePicker.launchImageLibraryAsync({mediaTypes:["videos"],exif:false,base64:false}));
 if(result.canceled||!result.assets[0])return null;
 return stageVideo(result.assets[0]);
}

export async function captureDmVideo():Promise<DmStagedMedia|null>{
 const permission=await guardNativeDeviceAction(()=>ImagePicker.requestCameraPermissionsAsync());
 if(!permission.granted)throw Error("Camera permission is needed to record a video.");
 const result=await guardNativeDeviceAction(()=>ImagePicker.launchCameraAsync({mediaTypes:["videos"],videoMaxDuration:VOICE_MAX_SECONDS,exif:false,base64:false}));
 if(result.canceled||!result.assets[0])return null;
 return stageVideo(result.assets[0]);
}

// ---------------------------------------------------------------------------
// Send: upload every staged file to hoop-dm-media, then hoop_dm_send_media.
// Any failure throws; the caller keeps the staged items in a failed state
// with a one-tap retry — nothing is silently dropped.
// ---------------------------------------------------------------------------

export async function sendStagedDmMedia(input:{
 client:SupabaseClient;api:MediaApi;conversationId:string;senderId:string;
 clientMessageId:string;body:string;items:DmStagedMedia[];replyToId:string|null;ledger:ReturnType<typeof createDmUploadLedger>;
}){
 // Validate the complete RPC descriptor set and every exact file before any transfer.
 const descriptors:DmMediaDescriptor[]=input.items.map(item=>{
  validateLocalMedia(item.uri,item.sizeBytes,item.kind,item.contentType);
  if(item.renditionUri)validateLocalMedia(item.renditionUri,item.renditionSizeBytes??null,"photo","image/jpeg");
  const path=dmMediaStoragePath(input.conversationId,input.senderId,item.id,item.fileName);
  return {id:item.id,kind:item.kind,storage_path:path,rendition_path:item.renditionUri?dmMediaRenditionPath(path):null,duration_seconds:item.durationSeconds,width:item.width,height:item.height,size_bytes:item.sizeBytes};
 });
 dmMediaSendArguments(input.conversationId,input.senderId,input.clientMessageId,input.body,descriptors,input.replyToId);
 const currentOwner=async()=>{const session=await input.client.auth.getSession();if(session.error||session.data.session?.user.id!==input.senderId)throw Error("Your session changed.");};
 for(let index=0;index<input.items.length;index++){
  const item=input.items[index],descriptor=descriptors[index],path=descriptor.storage_path;
  await currentOwner();
  await input.ledger.upload(path,async()=>{const bytes=await fileArrayBuffer(item.uri,item.sizeBytes,item.kind,item.contentType);await currentOwner();await uploadDmMediaFile(input.client,{path,bytes,contentType:item.contentType});});
  if(item.renditionUri&&descriptor.rendition_path){
   const target=descriptor.rendition_path;
   await currentOwner();
   await input.ledger.upload(target,async()=>{const bytes=await fileArrayBuffer(item.renditionUri!,item.renditionSizeBytes??null,"photo","image/jpeg");await currentOwner();await uploadDmMediaFile(input.client,{path:target,bytes,contentType:"image/jpeg"});});
  }
  if(item.kind==="voice"&&item.waveform)localVoiceWaveforms.set(input.clientMessageId,item.waveform);
 }
 await currentOwner();
 return input.api.sendMedia(input.conversationId,input.clientMessageId,input.body,descriptors,undefined,input.replyToId);
}

// ---------------------------------------------------------------------------
// Voice recorder: press-and-hold OR tap-to-lock, visible timer, cancel,
// hard cap 5:00 (auto-stop) with a warning state from 4:30. Recording uses
// expo-audio, the audio module already in this app (see hoopChatVoice.ts).
// ---------------------------------------------------------------------------

export function DmVoiceRecorder({theme,disabled,onStage,onError}:{
 theme:EntryTheme;disabled?:boolean;
 onStage:(item:DmStagedMedia)=>void;onError:(message:string)=>void;
}){
 const recorder=useAudioRecorder({...RecordingPresets.HIGH_QUALITY,isMeteringEnabled:true});
 const state=useAudioRecorderState(recorder,100);
 useForegroundHomeResetProtection(state.isRecording);
 const samplesRef=useRef<number[]>([]),lockedRef=useRef(false),finishingRef=useRef(false);
 const [locked,setLocked]=useState(false);
 const seconds=Math.floor((state.durationMillis??0)/1000);
 const timing=voiceTiming(seconds);

 useEffect(()=>{if(state.isRecording&&typeof state.metering==="number")samplesRef.current.push(state.metering);},[state.isRecording,state.metering]);
 useEffect(()=>{if(state.isRecording&&timing.capped&&!finishingRef.current)void finish();},[state.isRecording,timing.capped]); // eslint-disable-line react-hooks/exhaustive-deps

 async function start(){
  if(disabled||state.isRecording)return;
  try{
   if(!(await guardNativeDeviceAction(()=>requestRecordingPermissionsAsync())).granted)throw Error("Microphone permission is needed to record a voice message.");
   samplesRef.current=[];lockedRef.current=false;setLocked(false);finishingRef.current=false;
   await setAudioModeAsync({allowsRecording:true,playsInSilentMode:true});
   await recorder.prepareToRecordAsync();
   recorder.record();
  }catch(failure){onError(failure instanceof Error?failure.message:"Voice recording failed.");}
 }
 async function finish(){
  if(!state.isRecording||finishingRef.current)return;
  finishingRef.current=true;
  try{
   const durationSeconds=Math.max(1,Math.round((recorder.getStatus().durationMillis||0)/1000));
   await recorder.stop();
   const uri=recorder.uri;
   if(!uri)throw Error("The recording could not be read. Nothing was sent.");
   onStage({id:randomUUID(),kind:"voice",uri,fileName:dmMediaFileName("voice","audio/m4a"),contentType:"audio/mp4",width:null,height:null,durationSeconds,sizeBytes:fileSize(uri),renditionUri:null,waveform:normalizeWaveform(samplesRef.current),state:"staged",error:null});
  }catch(failure){onError(failure instanceof Error?failure.message:"Voice recording failed.");}
  finally{try{await setAudioModeAsync({allowsRecording:false});}catch{/* OS releases the recorder. */}}
 }
 async function cancel(){
  if(!state.isRecording)return;
  finishingRef.current=true;
  try{await recorder.stop();if(recorder.uri){const uri=recorder.uri;const file=guardNativeFileAccess(()=>new File(uri));if(file.exists)file.delete();}}catch{/* Already stopped. */}
  try{await setAudioModeAsync({allowsRecording:false});}catch{/* OS releases the recorder. */}
 }

 if(!state.isRecording){
  return <Pressable accessibilityRole="button" accessibilityLabel="Record a voice message — press and hold, or tap the lock while recording to go hands-free" disabled={disabled}
   onPressIn={()=>void start()} onPressOut={()=>{if(!lockedRef.current)void finish();}}
   style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}>
   <Ionicons name="mic-outline" size={22} color={theme.accentText}/>
  </Pressable>;
 }
 return <View style={{flexDirection:"row",alignItems:"center",gap:8,flex:1}}>
  <Ionicons name="mic" size={20} color={timing.warning?theme.error:theme.accentText}/>
  <Text accessibilityLiveRegion="polite" style={{color:timing.warning?theme.error:theme.foreground,fontWeight:"700"}}>{formatMediaDuration(seconds)}{timing.warning?" — wrapping up, 5:00 max":""}</Text>
  <Button secondary onPress={()=>{lockedRef.current=!lockedRef.current;setLocked(lockedRef.current);}}>{locked?"Locked":"Lock"}</Button>
  <Button secondary onPress={()=>void cancel()}>Cancel</Button>
  <Button disabled={disabled} onPress={()=>void finish()}>Stop</Button>
 </View>;
}

// ---------------------------------------------------------------------------
// Staged tray
// ---------------------------------------------------------------------------

export function DmStagedTray({items,theme,onRemove}:{
 items:DmStagedMedia[];theme:EntryTheme;onRemove:(id:string)=>void;
}){
 if(!items.length)return null;
 return <View style={{gap:6}}>
  {items.map(item=><View key={item.id} style={{flexDirection:"row",alignItems:"center",gap:8,backgroundColor:theme.surface,borderRadius:12,padding:10}}>
   <Ionicons name={item.kind==="photo"?"image-outline":item.kind==="video"?"videocam-outline":"mic-outline"} size={18} color={theme.accentText}/>
   <Text style={{color:theme.foreground,flex:1}} numberOfLines={1}>{item.kind==="photo"?"Photo":item.kind==="video"?"Video":"Voice message · "+formatMediaDuration(item.durationSeconds)}</Text>
   {item.state==="failed"?<Text style={{color:theme.error,fontSize:12}}>Couldn't send — kept here to retry</Text>:null}
   {item.state==="sending"?<Text style={{color:theme.muted,fontSize:12}}>Sending…</Text>:null}
   <Pressable accessibilityRole="button" accessibilityLabel="Remove staged media" onPress={()=>onRemove(item.id)} style={{width:36,height:36,alignItems:"center",justifyContent:"center"}}><Ionicons name="close" size={18} color={theme.muted}/></Pressable>
  </View>)}
 </View>;
}

// ---------------------------------------------------------------------------
// Rendering: two-stage media (placeholder -> pre-sized rendition; the full
// original only loads in the full-screen viewer), voice with waveform.
// ---------------------------------------------------------------------------

function frameFor(attachment:DmAttachment|ContractAttachment){
 const width=attachment.width??0,height=attachment.height??0;
 const frameWidth=230;
 const frameHeight=width>0&&height>0?Math.max(120,Math.min(300,Math.round(frameWidth*height/width))):160;
 return {width:frameWidth,height:frameHeight};
}

export function DmAttachmentBubble({attachment,messageId,client,theme,onOpen}:{
 attachment:DmAttachment;messageId:string;client:SupabaseClient;theme:EntryTheme;
 onOpen:(attachment:DmAttachment)=>void;
}){
 const [url,setUrl]=useState<string|null>(null),[failed,setFailed]=useState(false);
 useEffect(()=>{
  if(attachment.kind!=="photo")return;
  let live=true;
  void resolveDmMediaSignedUrl(client,attachment,true).then(value=>{if(live)setUrl(value);}).catch(()=>{if(live)setFailed(true);});
  return ()=>{live=false;};
 },[client,attachment]);
 const frame=frameFor(attachment);
 if(attachment.kind==="voice")return <DmVoicePlayer attachment={attachment} messageId={messageId} client={client} theme={theme}/>;
 if(attachment.kind==="video"){
  return <Pressable accessibilityRole="button" accessibilityLabel="Play video message" onPress={()=>onOpen(attachment)} style={{...frame,backgroundColor:theme.surface,borderRadius:12,alignItems:"center",justifyContent:"center",gap:6}}>
   <Ionicons name="play-circle" size={40} color={theme.accentText}/>
   <Text style={{color:theme.muted,fontSize:12}}>Video{attachment.duration_seconds?" · "+formatMediaDuration(attachment.duration_seconds):""}</Text>
  </Pressable>;
 }
 return <Pressable accessibilityRole="button" accessibilityLabel="Open photo" onPress={()=>onOpen(attachment)} style={{...frame,backgroundColor:theme.surface,borderRadius:12,overflow:"hidden"}}>
  {url?<Image source={{uri:url}} style={{width:"100%",height:"100%"}} contentFit="cover"/>:<Text style={{color:theme.muted,padding:12}}>{failed?"Photo unavailable":"Loading photo…"}</Text>}
 </Pressable>;
}

export function DmVoicePlayer({attachment,messageId,client,theme}:{
 attachment:DmAttachment;messageId:string;client:SupabaseClient;theme:EntryTheme;
}){
 const [source,setSource]=useState<string|null>(null),[failed,setFailed]=useState(false),[rate,setRate]=useState(1),[seekedFor,setSeekedFor]=useState<string|null>(null);
 const player=useAudioPlayer(source?{uri:source}:null);
 const status=useAudioPlayerStatus(player);
 const bars=attachment.waveform??localVoiceWaveforms.get(messageId)??normalizeWaveform([]);
 const duration=status.duration||attachment.duration_seconds||0;
 const progress=duration>0?Math.min(1,status.currentTime/duration):0;

 useEffect(()=>{
  if(!status.playing)return;
  const timer=setInterval(()=>voicePlaybackMemory.set(messageId,status.currentTime),500);
  return ()=>clearInterval(timer);
 },[status.playing,status.currentTime,messageId]);
 useEffect(()=>{if(status.didJustFinish)voicePlaybackMemory.clear(messageId);},[status.didJustFinish,messageId]);

 async function toggle(){
  try{
   if(!source){
    const signed=await resolveDmMediaSignedUrl(client,attachment,false);
    setSource(signed);return; // Playback starts in the effect below once loaded.
   }
   if(status.playing){player.pause();voicePlaybackMemory.set(messageId,status.currentTime);return;}
   const saved=voicePlaybackMemory.get(messageId);
   if(seekedFor!==messageId&&saved>0&&(!duration||saved<duration-1)){await player.seekTo(saved);setSeekedFor(messageId);}
   player.play();
  }catch{setFailed(true);}
 }
 useEffect(()=>{if(source&&seekedFor===null){void toggle();}},[source]); // eslint-disable-line react-hooks/exhaustive-deps

 if(failed)return <Text style={{color:theme.muted}}>Voice message unavailable.</Text>;
 return <View style={{gap:6,minWidth:210}}>
  <View style={{flexDirection:"row",alignItems:"center",gap:8}}>
   <Pressable accessibilityRole="button" accessibilityLabel={status.playing?"Pause voice message":"Play voice message"} onPress={()=>void toggle()} style={{width:40,height:40,alignItems:"center",justifyContent:"center"}}>
    <Ionicons name={status.playing?"pause-circle":"play-circle"} size={30} color={theme.accentText}/>
   </Pressable>
   <View style={{flexDirection:"row",alignItems:"flex-end",gap:2,flex:1,height:32}}>
    {bars.map((bar,index)=>{
     const filled=index/bars.length<=progress;
     return <Pressable key={index} accessibilityRole="button" accessibilityLabel={"Seek to "+Math.round(index/bars.length*100)+" percent"} onPress={()=>{if(duration>0)void player.seekTo(duration*index/bars.length);}} style={{flex:1,height:Math.max(4,Math.round(bar*28)),backgroundColor:filled?theme.accentText:theme.muted,borderRadius:2}}/>;
    })}
   </View>
   <Pressable accessibilityRole="button" accessibilityLabel={"Playback speed "+rate+" times. Tap to change speed."} onPress={()=>{
     const next=nextPlaybackRate(rate);setRate(next);
     const candidate=player as unknown as {setPlaybackRate?:(value:number)=>void};
     try{candidate.setPlaybackRate?.(next);}catch{/* Older binaries keep 1x. */}
    }} style={{minWidth:40,height:36,alignItems:"center",justifyContent:"center"}}>
    <Text style={{color:theme.accentText,fontWeight:"700"}}>{rate}×</Text>
   </Pressable>
  </View>
  <Text style={{color:theme.muted,fontSize:11}}>{formatMediaDuration(status.currentTime||voicePlaybackMemory.get(messageId))} / {formatMediaDuration(duration)}</Text>
 </View>;
}

// ---------------------------------------------------------------------------
// Full-screen viewer: swipe between the conversation's media.
// ---------------------------------------------------------------------------

function DmViewerPage({attachment,client,theme,width,height}:{
 attachment:DmAttachment;client:SupabaseClient;theme:EntryTheme;width:number;height:number;
}){
 const [url,setUrl]=useState<string|null>(null),[failed,setFailed]=useState(false);
 useEffect(()=>{
  let live=true;
  void resolveDmMediaSignedUrl(client,attachment,false).then(value=>{if(live)setUrl(value);}).catch(()=>{if(live)setFailed(true);});
  return ()=>{live=false;};
 },[client,attachment]);
 if(failed)return <View style={{width,height,alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff"}}>Media unavailable.</Text></View>;
 if(!url)return <View style={{width,height,alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff"}}>Loading…</Text></View>;
 if(attachment.kind==="video")return <DmVideoPage uri={url} width={width} height={height}/>;
 if(attachment.kind==="voice")return <View style={{width,height,alignItems:"center",justifyContent:"center",padding:20}}><DmVoicePlayer attachment={attachment} messageId={attachment.id??url} client={client} theme={theme}/></View>;
 return <View style={{width,height}}><Image source={{uri:url}} style={{width,height}} contentFit="contain"/></View>;
}

function DmVideoPage({uri,width,height}:{uri:string;width:number;height:number}){
 const player=useVideoPlayer(uri,value=>{value.loop=false;});
 return <View style={{width,height,alignItems:"center",justifyContent:"center"}}>
  <VideoView player={player} style={{width,height:Math.min(height,width*16/9||height)}} nativeControls contentFit="contain"/>
 </View>;
}

export function DmMediaViewer({items,initialIndex,client,theme,onClose}:{
 items:DmAttachment[];initialIndex:number;client:SupabaseClient;theme:EntryTheme;onClose:()=>void;
}){
 const {width,height}=useWindowDimensions();
 const [index,setIndex]=useState(initialIndex);
 if(!items.length)return null;
 return <Modal visible animationType="fade" onRequestClose={onClose}>
  <View style={{flex:1,backgroundColor:"#000"}}>
   <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}
    contentOffset={{x:initialIndex*width,y:0}}
    onMomentumScrollEnd={event=>setIndex(Math.round(event.nativeEvent.contentOffset.x/width))}>
    {items.map(attachment=><DmViewerPage key={attachment.id??attachment.storage_path} attachment={attachment} client={client} theme={theme} width={width} height={height}/>)}
   </ScrollView>
   <Pressable accessibilityRole="button" accessibilityLabel="Close media viewer" onPress={onClose} style={{position:"absolute",top:48,right:16,width:44,height:44,alignItems:"center",justifyContent:"center"}}>
    <Ionicons name="close" size={26} color="#fff"/>
   </Pressable>
   {items.length>1?<Text style={{position:"absolute",bottom:36,alignSelf:"center",color:"#fff"}}>{index+1} / {items.length}</Text>:null}
  </View>
 </Modal>;
}
