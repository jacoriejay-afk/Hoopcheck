import { guardNativeDeviceAction, guardNativeFileAccess } from "../src/native/reviewRawEffects";
import {useEffect,useRef,useState} from "react";
import {Image} from "expo-image";
import {File} from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import {Text,TextInput,View} from "react-native";
import {clubStyles,parseClubBranding,validClubBrandId,type ClubBranding,type ClubDirectory,type ClubStyle} from "../src/club-branding/model";
import {supabase} from "../src/lib/supabase";
import {firstPartyJsonFetch,firstPartyMediaFetch} from "../src/native/firstPartyJsonFetch";
import {Button,GlassCard} from "../src/primitives";
import {useEntryTheme} from "../src/theme";

const labels={courtside:"Courtside",baseline:"Night game",hardwood:"Hardwood"};
const colors={courtside:"#171819",baseline:"#141f33",hardwood:"#7c5334"};
const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
export function ClubBrandStudio({directory,clubId,owner}:{directory:ClubDirectory;clubId:string;owner?:string}){
 if(process.env.EXPO_PUBLIC_HOOPCHECK_CLUB_BRANDING!=="true"||!validClubBrandId(clubId))return null;
 return <ClubBrandContent key={directory+":"+clubId+":"+(owner??"")} directory={directory} clubId={clubId} owner={owner}/>;
}
function ClubBrandContent({directory,clubId,owner}:{directory:ClubDirectory;clubId:string;owner?:string}){
 const theme=useEntryTheme();
 const endpoint=origin.replace(/\/$/,"")+"/api/club-branding?"+new URLSearchParams({directory,clubId});
 const [data,setData]=useState<ClubBranding|null>(null),[style,setStyle]=useState<ClubStyle>("courtside"),[intro,setIntro]=useState("");
 const [photo,setPhoto]=useState<ImagePicker.ImagePickerAsset|null>(null),[remove,setRemove]=useState(false);
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const scope=useRef(0),lock=useRef(false);
 useEffect(()=>{
  const controller=new AbortController(),current=++scope.current;
  void (async()=>{
   const {data:{session}}=await supabase.auth.getSession();
   const token=owner&&session?.user.id===owner?session.access_token:undefined;
   const r=await firstPartyJsonFetch(endpoint,{method:"GET",headers:token?{Authorization:"Bearer "+token}:{},redirect:"error",cache:"no-store",signal:controller.signal});
   const result=r.ok?parseClubBranding(await r.json()):null;
   if(result&&scope.current===current&&!controller.signal.aborted){setData(result);setStyle(result.style);setIntro(result.intro);}
  })().catch(()=>{});
  return()=>{scope.current++;controller.abort();};
 },[endpoint,owner]);
 const cover=data?.hasCover?endpoint+"&cover="+data.revision:null;
 async function pick(){
  const current=scope.current;
  try{
   const r=await guardNativeDeviceAction(()=>ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsEditing:true,aspect:[3,1],quality:.8}));
   if(r.canceled||scope.current!==current)return;
   const a=r.assets[0];if(!a||!a.mimeType||!["image/jpeg","image/png","image/webp"].includes(a.mimeType)||!a.uri.startsWith("file:")||guardNativeFileAccess(()=>new File(a.uri)).size>3*1024*1024){setMessage("Choose a JPEG, PNG or WebP photo up to 3 MB.");return;}
   setPhoto(a);setRemove(false);setMessage("");
  }catch{if(scope.current===current)setMessage("The cover photo could not be opened.");}
 }
 async function save(){
  if(!data?.canEdit||lock.current||!owner)return;
  lock.current=true;setBusy(true);setMessage("");const current=scope.current;
  try{
   const {data:{session}}=await supabase.auth.getSession();
   if(!session||session.user.id!==owner||current!==scope.current)return;
   const form=new FormData();form.set("style",style);form.set("intro",intro.trim());form.set("expected",data.revision??"");
   form.set("action",photo?"replace":remove?"remove":"keep");
   if(photo){const file=guardNativeFileAccess(()=>new File(photo.uri));form.set("cover",file);}
   const r=await firstPartyMediaFetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+session.access_token},body:form,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(25000)});
   const row=await r.json();
   const latest=(await supabase.auth.getSession()).data.session;
   if(current!==scope.current||latest?.user.id!==owner||latest.access_token!==session.access_token)return;
   if(!r.ok||row.ok!==true||!validClubBrandId(row.revision)){setMessage(typeof row.error==="string"?row.error:"Refresh before trying again.");return;}
   setData({...data,style,intro:intro.trim(),revision:row.revision,hasCover:!!photo||(!remove&&data.hasCover)});
   setPhoto(null);setRemove(false);setMessage("Club branding saved.");
  }catch{if(current===scope.current)setMessage("The update couldn’t be confirmed. Refresh before trying again.");}
  finally{lock.current=false;if(current===scope.current)setBusy(false);}
 }
 if(!data||(!data.revision&&!data.canEdit))return null;
 const source=photo?.uri??(remove?null:cover),displayStyle=open?style:data.style;
 return <View style={{gap:theme.spacing.md}} accessibilityLabel="Club branding">
   <View accessible={false} style={{aspectRatio:3,borderRadius:16,borderWidth:1,borderColor:theme.border,borderBottomWidth:3,borderBottomColor:"#ff5a1f",backgroundColor:colors[displayStyle],overflow:"hidden",alignItems:"center",justifyContent:"center"}}>
     {source?<Image accessibilityLabel="" accessible={false} alt="" source={{uri:source}} recyclingKey={source} cachePolicy="none" contentFit="cover" style={{position:"absolute",inset:0,width:"100%",height:"100%"}}/>:
       <View style={{height:"55%",aspectRatio:1,borderWidth:1,borderColor:"#FFFFFF55",borderRadius:999}}/>}
   </View>
   {data.intro?<Text style={{color:theme.foreground,fontSize:16,lineHeight:22}}>{data.intro}</Text>:null}
   {data.canEdit&&owner?<Button secondary disabled={busy} onPress={()=>{setOpen(value=>!value);if(open){setPhoto(null);setRemove(false);setStyle(data.style);setIntro(data.intro);}}}>{open?"Close editor":"Customize club profile"}</Button>:null}
   {data.canEdit&&owner&&open?<GlassCard style={{gap:theme.spacing.sm}}>
    <Text style={{color:theme.foreground,...theme.type.section}}>Club cover and introduction</Text>
    <Text style={{color:theme.muted}}>Your intro and cover appear on your club profile and fan page. The official logo and verified details stay separate.</Text>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{clubStyles.map(v=><Button key={v} secondary={v!==style} disabled={busy} onPress={()=>setStyle(v)}>{labels[v]}</Button>)}</View>
    <TextInput accessibilityLabel="Club introduction" multiline maxLength={280} editable={!busy} value={intro} onChangeText={setIntro}
      style={{color:theme.foreground,backgroundColor:theme.input,minHeight:70,padding:12,borderRadius:theme.radius.control}}/>
    <Button secondary disabled={busy} onPress={()=>void pick()}>Choose cover photo</Button>
    {source?<Button secondary disabled={busy} onPress={()=>{setPhoto(null);setRemove(true);}}>Remove cover photo</Button>:null}
    <Button disabled={busy} onPress={()=>void save()}>{busy?"Reviewing and saving…":"Save club branding"}</Button>
    {message?<Text accessibilityLiveRegion="polite" style={{color:theme.foreground}}>{message}</Text>:null}
   </GlassCard>:null}
 </View>;
}
