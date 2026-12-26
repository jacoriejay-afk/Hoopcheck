import { guardNativeExternalAction, guardNativeRawHttp, guardNativeFileAccess } from "../src/native/reviewRawEffects";
import { nativeEnvironment } from "../src/lib/runtimeEnvironment";
import {useCallback,useEffect,useRef,useState} from "react";
import {Image,Platform,Text,View} from "react-native";
import {File,Paths} from "expo-file-system";
import {fetch as expoFetch} from "expo/fetch";
import * as Sharing from "expo-sharing";
import {randomUUID} from "expo-crypto";
import {sameAuthSessionToken} from "../../../lib/auth/mfa-core";
import {shareCardDimensions,shareCardRequest,type ShareCardFormat,type ShareCardSubject} from "../../../lib/share-card";
import {supabase} from "../src/lib/supabase";
import {useNativeAccount} from "../src/native/useNativeAccount";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {useNetwork} from "../src/native/network";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {Sheet} from "./Sheet";

function endpoint(subject:ShareCardSubject,format:ShareCardFormat,availability=false){
 if(nativeEnvironment().mode!=="ordinary")throw Error("Isolated share cards are unavailable.");
 const base=new URL(process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online");
 if(base.protocol!=="https:"||base.pathname!=="/"||base.username||base.password||base.search||base.hash)throw Error("Card service unavailable");
 return new URL(shareCardRequest(subject,format,availability),base).href;
}
async function signedOwner(owner:string|undefined){
 const result=await supabase.auth.getSession();
 return !result.error&&result.data.session?.user.id===owner?result.data.session:null;
}
function remove(file:File|null){try{if(file?.exists)file.delete();}catch{/* OS cache will evict it. */}}
function track(subject:ShareCardSubject,token:string,event:"sharecard_opened"|"sharecard_shared"){
 const url=endpoint(subject,"portrait");
 void guardNativeRawHttp(()=>expoFetch(url,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({event,target:null}),redirect:"error",credentials:"omit"})).catch(()=>{});
}
export function NativeShareCard({kind,id}:ShareCardSubject){
 const theme=useEntryTheme(),{account}=useNativeAccount(),{offline}=useNetwork(),active=useActiveScreen(),owner=account?.user.id;
 const [availableOwner,setAvailableOwner]=useState<string|null>(null),[open,setOpen]=useState(false),[format,setFormat]=useState<ShareCardFormat>("portrait");
 const [loading,setLoading]=useState(false),[error,setError]=useState(""),[preview,setPreview]=useState<{uri:string;token:string}|null>(null);
 const operation=useRef(0),request=useRef<AbortController|null>(null),file=useRef<File|null>(null),sharing=useRef(false);
 const dispose=useCallback(()=>{
  operation.current++;request.current?.abort();request.current=null;
  const current=file.current;file.current=null;
  if(!sharing.current)remove(current);
 },[]);
 const allowed=useRef(false);
 useEffect(()=>{
  const c=new AbortController();
  allowed.current=Boolean(nativeEnvironment().mode==="ordinary"&&owner&&active&&!offline&&Platform.OS!=="web");
  if(!allowed.current)return ()=>c.abort();
  const timer=setTimeout(()=>c.abort(),6000);
  void (async()=>{
   try{
    const session=await signedOwner(owner);if(!session||c.signal.aborted)return;
    const url=endpoint({kind,id},"portrait",true);
    const response=await guardNativeRawHttp(()=>expoFetch(url,{headers:{Authorization:"Bearer "+session.access_token},redirect:"error",credentials:"omit",signal:c.signal}));
    const after=await signedOwner(owner);
    if(!c.signal.aborted&&allowed.current)setAvailableOwner(response.ok&&response.url===url&&!!after&&sameAuthSessionToken(session.access_token,after.access_token)?after.user.id:null);
   }catch{/* The action stays hidden if public access is unconfirmed. */}
  })();
  return ()=>{allowed.current=false;clearTimeout(timer);c.abort();};
 },[active,id,kind,offline,owner]);
 // The instance is keyed by subject and owner at its call site. Revoke
 // loaded previews immediately on sign-out, account switch or screen blur.
 useEffect(()=>{
  if(!active||offline||!owner){dispose();return;}
  const {data}=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==="SIGNED_OUT"||session?.user.id!==owner){allowed.current=false;dispose();setOpen(false);setAvailableOwner(null);setPreview(null);}
  });
  return ()=>{data.subscription.unsubscribe();dispose();};
 },[active,dispose,offline,owner]);
 const visible=open&&active&&!offline&&Boolean(owner);
 const close=()=>{dispose();setOpen(false);setPreview(null);setLoading(false);setError("");};
 async function generate(next:ShareCardFormat,opened=false){
  dispose();const g=operation.current,c=new AbortController();request.current=c;
  setFormat(next);setPreview(null);setError("");setLoading(true);
  const timer=setTimeout(()=>c.abort(),17000);
  let staging:File|null=null;
  const valid=()=>g===operation.current&&allowed.current&&!c.signal.aborted;
  try{
   const session=await signedOwner(owner);if(!session||!valid())throw Error();
   if(opened)track({kind,id},session.access_token,"sharecard_opened");
   const url=endpoint({kind,id},next);
   const response=await guardNativeRawHttp(()=>expoFetch(url,{headers:{Authorization:"Bearer "+session.access_token},credentials:"omit",redirect:"error",signal:c.signal}));
   const rawLength=response.headers.get("content-length"),length=rawLength===null?null:Number(rawLength);
   if(!response.ok||response.url!==url||response.headers.get("content-type")?.split(";")[0]!=="image/png"||(length!==null&&(!Number.isSafeInteger(length)||length<8||length>2*1024*1024)))throw Error();
   // CDN responses may be chunked. Enforce the same hard ceiling before
   // writing the private preview, and verify the actual PNG signature.
   let bytes:Uint8Array;
   if(typeof response.body?.getReader==="function"){
    const reader=response.body.getReader(),buffer=new Uint8Array(2*1024*1024);let size=0,done=false;
    try{while(valid()){const part=await reader.read();if(part.done){done=true;break;}if(part.value.length>buffer.length-size)throw Error();buffer.set(part.value,size);size+=part.value.length;}if(!done||!valid())throw Error();bytes=buffer.slice(0,size);}
    finally{if(!done)void reader.cancel().catch(()=>{});reader.releaseLock();}
   }else{if(length===null)throw Error();bytes=new Uint8Array(await response.arrayBuffer());}
   if(bytes.length<8||bytes.length>2*1024*1024||(length!==null&&bytes.length!==length)||bytes[0]!==0x89||bytes[1]!==0x50||bytes[2]!==0x4e||bytes[3]!==0x47)throw Error();
   const current=await signedOwner(owner);if(!current||!sameAuthSessionToken(session.access_token,current.access_token)||!valid())throw Error();
   staging=guardNativeFileAccess(()=>new File(Paths.cache,"hoopcheck-share-"+randomUUID()+".png"));
   staging.create();staging.write(bytes);
   file.current=staging;staging=null;
   setPreview({uri:file.current.uri,token:current.access_token});
  }catch{if(operation.current===g)setError("This card could not be prepared. Try again.");}
  finally{remove(staging);clearTimeout(timer);if(operation.current===g)setLoading(false);}
 }
 async function share(){
  const ready=file.current;if(!ready||!preview||sharing.current)return;
  const g=operation.current;sharing.current=true;
  try{
   const before=await signedOwner(owner);
   if(!before||!sameAuthSessionToken(preview.token,before.access_token)||!await Sharing.isAvailableAsync())throw Error();
   const after=await signedOwner(owner);
   if(!after||!sameAuthSessionToken(before.access_token,after.access_token)||!allowed.current||operation.current!==g||file.current!==ready||preview.uri!==ready.uri)return;
   await guardNativeExternalAction(()=>Sharing.shareAsync(ready.uri,{mimeType:"image/png",UTI:"public.png",dialogTitle:"Share HoopCheck card"}));
   if(operation.current===g)track({kind,id},after.access_token,"sharecard_shared");
  }catch{if(operation.current===g)setError("Image sharing is unavailable on this device.");}
  finally{sharing.current=false;if(file.current!==ready)remove(ready);}
 }
 if(!owner||availableOwner!==owner||offline||!active||Platform.OS==="web")return null;
 const {width,height}=shareCardDimensions(format);
 return <><Button secondary onPress={()=>{setOpen(true);void generate("portrait",true);}}>Share card</Button>
  <Sheet open={visible} onClose={close} title="Share card">
   <View style={{gap:12,padding:12}}>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
     <Button secondary disabled={loading} accessibilityState={{selected:format==="portrait"}} onPress={()=>void generate("portrait")}>Portrait</Button>
     <Button secondary disabled={loading} accessibilityState={{selected:format==="square"}} onPress={()=>void generate("square")}>Square</Button>
    </View>
    {loading?<Text accessibilityLiveRegion="polite" style={{color:theme.foreground}}>Preparing your card…</Text>:null}
    {error?<Text accessibilityRole="alert" style={{color:theme.foreground}}>{error}</Text>:null}
    {preview?<><Image source={{uri:preview.uri}} accessibilityLabel="Preview of HoopCheck share card" accessibilityRole="image" style={{width:"100%",aspectRatio:width/height,maxHeight:430,borderRadius:16}} resizeMode="contain"/><Button onPress={()=>void share()}>Share image</Button></>:!loading?<Button secondary onPress={()=>void generate(format)}>Try again</Button>:null}
   </View>
  </Sheet>
 </>;
}
