import {useCallback,useRef,useState} from "react";
import {Alert,AppState,Platform,Pressable,View,useWindowDimensions} from "react-native";
import {useFocusEffect,useRouter} from "expo-router";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../src/native/featureCopy";
import {creatorMixedText,creatorGridWidth} from "../src/native/creatorMixedCopy";
import {formatNativeRelativeTime,formatNativeNumber} from "../src/native/languageFormat";
import {BrandHeading} from "./BrandHeading";
import {AppText as Text} from "./AppText";
import {Button} from "../src/primitives";
import {Image} from "expo-image";
import {createVideoPlayer,type VideoThumbnail} from "expo-video";
import {readCreatorDraftThumbnail} from "../src/native/creatorDraftThumbnail";
import {Ionicons} from "@expo/vector-icons";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {loadPrivateReelDraft} from "../src/native/privateReelDraft";
import {cameraEditorText} from "../../../lib/mobile-copy/camera-editor-copy";
import {readPrivatePhotoDraftSummary} from "../src/native/privateHoopCamPhotoDraft";
import {useMfaSession} from "../src/native/mfa";
import {deletePrivateHoopCamDraft,readPrivateHoopCamDraftSummaries,withPrivateHoopCamDraftClip,type PrivateHoopCamDraftItem} from "../src/native/privateHoopCamDraft";

type Shelf={owner:string;drafts:PrivateHoopCamDraftItem[];unavailable:boolean;readAt:number};
type Scope={owner:string;active:boolean;busy:boolean};
export function CreatorReelDraftShelf({owner,openEarlierDraft,onNewDraft}:{owner:string;openEarlierDraft?:()=>void;onNewDraft?:()=>void}){
 const t=useEntryTheme(),router=useRouter(),security=useMfaSession();
 const {language}=useNativeLanguage();
 const {width,fontScale}=useWindowDimensions(),tileWidth=creatorGridWidth(width,fontScale);
 const copy=(key:Parameters<typeof creatorMixedText>[1])=>creatorMixedText(language,key);
 const ready=security.phase==="ready"&&security.owner===owner;
 const [shelf,setShelf]=useState<Shelf|null>(null);
 const [photo,setPhoto]=useState<{owner:string;uri:string;savedAtMs:number|null;readAt:number}|null>(null);
 const [photoFocusOwner,setPhotoFocusOwner]=useState<string|null>(null);
 const [photoStatus,setPhotoStatus]=useState<"pending"|"ready"|"failed">("pending");
 const [earlier,setEarlier]=useState(false);
 const [earlierStatus,setEarlierStatus]=useState<"pending"|"ready"|"failed">("pending");
 const [covers,setCovers]=useState<Record<string,VideoThumbnail>>({});
 const [busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0),[error,setError]=useState<""|"draftDeleteFailed">("");
 const currentScope=useRef<Scope|null>(null);
 useFocusEffect(useCallback(()=>{
  setShelf(null);setCovers({});setEarlier(false);setEarlierStatus("pending");setPhoto(null);setPhotoStatus("pending");setPhotoFocusOwner(null);setBusy(false);setError("");
  if(!ready)return;
  const scope:Scope={owner,active:true,busy:false};currentScope.current=scope;setPhotoFocusOwner(owner);
  const coversController=new AbortController();
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
   if(session?.user.id!==owner){scope.active=false;coversController.abort();setPhotoFocusOwner(null);setShelf(null);setCovers({});setEarlier(false);setEarlierStatus("pending");setPhoto(null);setPhotoStatus("pending");}
  });
  const current=()=>scope.active&&currentScope.current===scope;
  void readPrivateHoopCamDraftSummaries(owner,current).then(
   async drafts=>{
    if(!current())return;
    setShelf({owner,drafts,unavailable:false,readAt:Date.now()});
    if(Platform.OS==="web")return;
    for(const draft of drafts){
     if(!current())break;
     if(draft.unavailable)continue;
     try{
      const thumbnail=await withPrivateHoopCamDraftClip(owner,draft.id,current,uri=>readCreatorDraftThumbnail(uri,{
       current,signal:coversController.signal,isForeground:()=>AppState.currentState==="active",
       subscribe:notify=>{const listener=AppState.addEventListener("change",notify);return()=>listener.remove();},
       createPlayer:()=>createVideoPlayer(null),
      }));
      if(current()&&thumbnail)setCovers(previous=>({...previous,[draft.id]:thumbnail}));
     }catch{if(current())console.warn("A saved HoopCam draft cover was unavailable.");}
    }
   },
   ()=>{if(current())setShelf({owner,drafts:[],unavailable:true,readAt:Date.now()});}
  );
  if(Platform.OS!=="web")void readPrivatePhotoDraftSummary(owner,current).then(summary=>{
   if(current()){setPhoto(summary?{owner,...summary,readAt:Date.now()}:null);setPhotoStatus("ready");}
  },()=>{if(current()){setPhoto(null);setPhotoStatus("failed");}});
  else if(current())setPhotoStatus("ready");
  if(Platform.OS!=="web")void loadPrivateReelDraft(owner,current).then(draft=>{if(current()){setEarlier(Boolean(draft));setEarlierStatus("ready");}},()=>{if(current()){setEarlierStatus("failed");console.warn("An earlier Reel draft could not be checked.");}});
  else if(current())setEarlierStatus("ready");
  return()=>{scope.active=false;coversController.abort();if(currentScope.current===scope){currentScope.current=null;setPhotoFocusOwner(null);setPhoto(null);setPhotoStatus("pending");}subscription.unsubscribe();};
 },[owner,ready,refresh]));
 function confirmDelete(id:string){
  const scope=currentScope.current;if(!scope||!scope.active||scope.owner!==owner||scope.busy)return;
  Alert.alert(copy("deleteDraftTitle"),copy("deleteDraftBody"),[
   {text:nativeFeatureText(language,"Cancel"),style:"cancel"},
   {text:nativeFeatureText(language,"Delete"),style:"destructive",onPress:()=>{
    const current=()=>scope.active&&currentScope.current===scope;
    if(!current()||scope.busy)return;
    scope.busy=true;setBusy(true);setError("");
    void deletePrivateHoopCamDraft(owner,current,id).then(
     ()=>{if(current())setRefresh(value=>value+1);},
     ()=>{if(current())setError("draftDeleteFailed")}
    ).finally(()=>{scope.busy=false;if(current())setBusy(false);});
   }}
  ]);
 }
 if(!ready)return null;
 const local=shelf?.owner===owner?shelf:null;
 const savedPhoto=photo?.owner===owner&&photoFocusOwner===owner?photo:null;
 const photoTitle=copy("draft")+" · "+cameraEditorText(language,"photo");
 const photoEdited=savedPhoto?.savedAtMs?formatNativeRelativeTime(language,savedPhoto.savedAtMs,savedPhoto.readAt):"";
 return <View style={{gap:t.spacing.sm}}>
  <BrandHeading size="section" accessibilityRole="header">{copy("drafts")}</BrandHeading>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:t.spacing.sm}}>
   {<Pressable accessibilityRole="button" accessibilityLabel={copy("newDraft")} disabled={!onNewDraft||busy} accessibilityState={{disabled:!onNewDraft||busy}} onPress={onNewDraft} style={{width:tileWidth,aspectRatio:.73,borderRadius:16,borderStyle:"dashed",borderColor:t.accentText,borderWidth:1,justifyContent:"center",alignItems:"center",gap:6,padding:8,opacity:onNewDraft&&!busy?1:.55}}>
    <Ionicons accessible={false} name="add" size={28} color={t.accentText}/><Text style={{color:t.foreground,...t.type.caption,textAlign:"center",fontWeight:"700"}}>{copy("newDraft")}</Text>
   </Pressable>}
   {earlier?<Pressable accessibilityRole="button" accessibilityLabel={copy("earlierDraft")} disabled={!openEarlierDraft} onPress={openEarlierDraft} style={{width:tileWidth,aspectRatio:.73,borderRadius:16,justifyContent:"center",alignItems:"center",backgroundColor:t.elevatedSurface,padding:8,gap:6}}><Ionicons accessible={false} name="film-outline" size={26} color={t.muted}/><Text style={{...t.type.caption,color:t.foreground,textAlign:"center"}}>{copy("earlierDraft")}</Text></Pressable>:null}
   {savedPhoto?<Pressable accessibilityRole="button" accessibilityLabel={cameraEditorText(language,"resumeDraft")+" · "+cameraEditorText(language,"photo")} disabled={busy||!onNewDraft} onPress={()=>{const scope=currentScope.current;if(scope?.active&&scope.owner===owner&&!scope.busy&&onNewDraft)router.push({pathname:"/account/highlight-camera",params:{photoDraft:"1"}});}} style={{width:tileWidth,aspectRatio:.73,borderRadius:16,overflow:"hidden",backgroundColor:t.elevatedSurface,padding:t.spacing.sm,justifyContent:"flex-end"}}>
    <Image alt="" source={{uri:savedPhoto.uri}} cachePolicy="none" contentFit="cover" style={{position:"absolute",top:0,left:0,width:"100%",height:"100%"}}/>
    <View style={{backgroundColor:t.surface,padding:t.spacing.xs,borderRadius:t.radius.control}}><Text numberOfLines={1} style={{...t.type.caption,color:t.foreground,fontWeight:"700"}}>{photoTitle}</Text>{photoEdited?<Text style={{...t.type.caption,color:t.muted}}>{copy("edited")} {photoEdited}</Text>:null}</View>
   </Pressable>:null}
   {local?.drafts.map(draft=>{
     const seconds=draft.durationMs?Math.ceil(draft.durationMs/1000):null;
     const label=copy(draft.unavailable?"unavailable":"draft");
     const duration=seconds===null?"":formatNativeNumber(language,Math.floor(seconds/60))+":"+formatNativeNumber(language,seconds%60,{minimumIntegerDigits:2,useGrouping:false});
     const edited=draft.savedAtMs===null?"":formatNativeRelativeTime(language,draft.savedAtMs,local.readAt);
     return <View key={draft.id} style={{width:tileWidth,gap:t.spacing.xs}}>
      <Pressable accessibilityRole="button" accessibilityLabel={draft.unavailable?copy("unavailableVideoDraft"):copy("openDraft")+(duration?" "+duration:"")}
       disabled={busy||draft.unavailable===true} onPress={()=>router.push({pathname:"/account/highlight-camera",params:{draft:"1",draftId:draft.id,reelDraft:"1"}})}
       style={{aspectRatio:0.73,padding:t.spacing.sm,justifyContent:"flex-end",backgroundColor:t.elevatedSurface,borderRadius:16,overflow:"hidden"}}>
       {covers[draft.id]?<Image alt="" source={covers[draft.id]} contentFit="cover" cachePolicy="none" style={{position:"absolute",top:0,left:0,width:"100%",height:"100%"}}/>:<View style={{flex:1,justifyContent:"center",alignItems:"center"}}><Ionicons name="film-outline" size={26} color={t.muted}/></View>}
       <View style={{backgroundColor:t.surface,padding:t.spacing.xs,borderRadius:t.radius.control}}><Text numberOfLines={1} style={{color:t.foreground,...t.type.caption,fontWeight:"700"}}>{label}</Text>{edited?<Text style={{color:t.muted,...t.type.caption}}>{copy("edited")} {edited}</Text>:null}</View>
       {duration?<View style={{position:"absolute",top:6,end:6,borderRadius:8,paddingHorizontal:5,paddingVertical:3,backgroundColor:"#111111"}}><Text style={{color:"#FFFFFF",...t.type.caption,fontWeight:"700"}}>{duration}</Text></View>:null}
      </Pressable>
      <Button secondary disabled={busy} accessibilityLabel={copy("deleteThisDraft")} onPress={()=>confirmDelete(draft.id)}>{nativeFeatureText(language,"Delete")}</Button>
     </View>;
   })}
  </View>
  {!earlier&&!savedPhoto&&!local?.drafts.length&&(!local||earlierStatus!=="ready"||photoStatus!=="ready"||local.unavailable)?<Text accessibilityLiveRegion="polite" style={{...t.type.body,color:t.muted}}>{!local||earlierStatus==="pending"||photoStatus==="pending"?copy("openingDrafts"):local.unavailable||earlierStatus==="failed"||photoStatus==="failed"?copy("draftsUnread"):""}</Text>:null}
  {error?<Text accessibilityRole="alert" style={{...t.type.body,color:t.foreground}}>{copy(error)}</Text>:null}
 </View>;
}
