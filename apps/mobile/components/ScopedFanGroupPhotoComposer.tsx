import { guardNativeDeviceAction, guardNativeFileAccess } from "../src/native/reviewRawEffects";
import {firstPartyMediaFetch} from "../src/native/firstPartyJsonFetch";
import {useEffect,useRef,useState} from "react";
import {Text,TextInput,View,Platform} from "react-native";
import * as Crypto from "expo-crypto";
import * as ImagePicker from "expo-image-picker";
import {File} from "expo-file-system";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {preparePhoto,expoPhotoBody,type Photo} from "../src/native/mediaSelection";
import {scopedMembershipAuthTransition,type GroupMembership} from "../../../lib/team-hq/scoped-group-membership.mjs";
import {validSubmissionText} from "../../../lib/team-hq/scoped-group-submission.mjs";
import {requestScopedPhoto,validScopedPhotoFile} from "../../../lib/team-hq/scoped-group-photo.mjs";
const enabled=process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_HISTORY_ACCEPTED==="true"&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_SUBMISSION_ACCEPTED==="true"&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_PHOTO_ACCEPTED==="true";
function discard(photo:Photo,source:string){if(photo.uri===source)return;try{if(Platform.OS==="web"&&photo.uri.startsWith("blob:"))URL.revokeObjectURL(photo.uri);else if(Platform.OS!=="web"&&photo.uri.startsWith("file:")){const f=guardNativeFileAccess(()=>new File(photo.uri));if(f.exists)f.delete();}}catch{/* Best effort temporary cache cleanup. */}}
export default function ScopedFanGroupPhotoComposer({membership}:{membership:GroupMembership}){
 const theme=useEntryTheme(),[caption,setCaption]=useState(""),[photo,setPhoto]=useState<Photo|null>(null),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[message,setMessage]=useState("");
 const selected=useRef<{photo:Photo;source:string}|null>(null),pending=useRef<AbortController|null>(null),owner=useRef(membership.userId),generation=useRef(0),active=useRef(true),picking=useRef(false);
 function clearPhoto(){const previous=selected.current;selected.current=null;if(previous)discard(previous.photo,previous.source);}
 useEffect(()=>{if(!enabled)return;active.current=true;const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(!active.current)return;const next=scopedMembershipAuthTransition(event,owner.current,session?.user.id);owner.current=next.owner;if(next.reset){generation.current++;pending.current?.abort();pending.current=null;clearPhoto();setPhoto(null);setCaption("");setBusy(false);setUncertain(false);setMessage("");}});return()=>{active.current=false;generation.current++;pending.current?.abort();pending.current=null;clearPhoto();subscription.unsubscribe();};},[]);
 async function choose(){
  if(!enabled||!active.current||owner.current!==membership.userId||!membership.member||picking.current||pending.current||uncertain)return;
  const epoch=generation.current;picking.current=true;setBusy(true);setMessage("");
  try{const result=await guardNativeDeviceAction(()=>ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],quality:1,exif:false,base64:false}));
   if(result.canceled||!active.current||epoch!==generation.current)return;
   const asset=result.assets[0],next=await preparePhoto(asset);
   if(!active.current||epoch!==generation.current||!validScopedPhotoFile(next)){discard(next,asset.uri);return;}
   clearPhoto();selected.current={photo:next,source:asset.uri};setPhoto(next);
  }catch{if(active.current&&epoch===generation.current)setMessage("Photo could not be prepared. Choose another image.");}
  finally{picking.current=false;if(active.current&&epoch===generation.current)setBusy(false);}
 }
 async function submit(){
  if(!enabled||!active.current||!membership.member||owner.current!==membership.userId||pending.current||picking.current||uncertain||!photo||!validScopedPhotoFile(photo)||!validSubmissionText(caption))return;
  let requestId:string;try{requestId=Crypto.randomUUID();}catch{setMessage("Secure request creation unavailable.");return;}
  const c=new AbortController();pending.current=c;setBusy(true);setMessage("");
  try{await requestScopedPhoto({enabled,membership,requestId,caption,file:photo,signal:c.signal,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;},send:async({directory,clubId,groupId,requestId,caption,file,signal})=>{
    const target=new URL(process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online");
    if(target.protocol!=="https:"||target.username||target.password||target.search||target.hash||target.pathname!=="/")throw Error("Invalid media service");
    target.pathname="/api/fan-groups/scoped-photo";
    const body=await expoPhotoBody(file);if(signal.aborted||!active.current||owner.current!==membership.userId||selected.current?.photo!==file)throw Error("Cancelled");
    const latest=await supabase.auth.getSession();if(signal.aborted||latest.error||latest.data.session?.user.id!==membership.userId||!active.current||owner.current!==membership.userId||selected.current?.photo!==file)throw Error("Session changed");
    const currentToken=latest.data.session.access_token;if(!currentToken||currentToken.length>8192||/\s/.test(currentToken))throw Error("Session unavailable");
    const form=new FormData();form.append("directory",directory);form.append("clubId",clubId);form.append("groupId",groupId);form.append("requestId",requestId);form.append("caption",caption);form.append("photo",body,"photo.jpg");
    const response=await firstPartyMediaFetch(target.toString(),{method:"POST",headers:{Authorization:"Bearer "+currentToken},body:form,signal,redirect:"error",cache:"no-store"});
    if(response.status!==201||response.url!==target.toString()||response.redirected===true)throw Error("Photo not confirmed");return response.json();
   }});
   if(pending.current===c&&!c.signal.aborted){clearPhoto();setPhoto(null);setCaption("");setMessage("Photo staged for review. Not published.");}
  }catch{if(pending.current===c&&!c.signal.aborted){setUncertain(true);setMessage("Photo upload not confirmed. Do not submit again until the previous attempt is reconciled.");}}
  finally{if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 if(!enabled||!membership.member)return null;
 return <View style={{gap:theme.spacing.sm}}><Text accessibilityRole="header" style={{color:theme.foreground}}>Create a photo post</Text><Button secondary disabled={busy||uncertain} onPress={()=>void choose()}>{photo?"Change selected photo":"Choose photo"}</Button>{photo&&<Text style={{color:theme.muted}}>Photo selected</Text>}<TextInput accessibilityLabel="Photo caption" maxLength={2000} value={caption} editable={!busy&&!uncertain} onChangeText={setCaption} style={{color:theme.foreground}}/><Button secondary disabled={busy||uncertain||!photo||!validSubmissionText(caption)} onPress={()=>void submit()}>{busy?"Working…":"Submit photo for review"}</Button><Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{message}</Text></View>;
}
