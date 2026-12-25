import {useCallback,useRef,useState} from "react";
import {Alert,Platform,Pressable,View} from "react-native";
import {useFocusEffect,useRouter} from "expo-router";
import {AppText as Text} from "./AppText";
import {Button} from "../src/primitives";
import {Image} from "expo-image";
import {createVideoPlayer,type VideoThumbnail} from "expo-video";
import {Ionicons} from "@expo/vector-icons";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {loadPrivateReelDraft} from "../src/native/privateReelDraft";
import {useMfaSession} from "../src/native/mfa";
import {deletePrivateHoopCamDraft,readPrivateHoopCamDraftSummaries,withPrivateHoopCamDraftClip,type PrivateHoopCamDraftItem} from "../src/native/privateHoopCamDraft";

type Shelf={owner:string;drafts:PrivateHoopCamDraftItem[];unavailable:boolean};
type Scope={owner:string;active:boolean;busy:boolean};
export function CreatorReelDraftShelf({owner,openEarlierDraft}:{owner:string;openEarlierDraft?:()=>void}){
 const t=useEntryTheme(),router=useRouter(),security=useMfaSession();
 const ready=security.phase==="ready"&&security.owner===owner;
 const [shelf,setShelf]=useState<Shelf|null>(null);
 const [earlier,setEarlier]=useState(false);
 const [earlierStatus,setEarlierStatus]=useState<"pending"|"ready"|"failed">("pending");
 const [covers,setCovers]=useState<Record<string,VideoThumbnail>>({});
 const [busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0),[error,setError]=useState("");
 const currentScope=useRef<Scope|null>(null);
 useFocusEffect(useCallback(()=>{
  setShelf(null);setCovers({});setEarlier(false);setEarlierStatus("pending");setBusy(false);setError("");
  if(!ready)return;
  const scope:Scope={owner,active:true,busy:false};currentScope.current=scope;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
   if(session?.user.id!==owner){scope.active=false;setShelf(null);setCovers({});setEarlier(false);setEarlierStatus("pending");}
  });
  const current=()=>scope.active&&currentScope.current===scope;
  void readPrivateHoopCamDraftSummaries(owner,current).then(
   async drafts=>{
    if(!current())return;
    setShelf({owner,drafts,unavailable:false});
    if(Platform.OS==="web")return;
    for(const draft of drafts){
     if(!current())break;
     if(draft.unavailable)continue;
     let player:ReturnType<typeof createVideoPlayer>|null=null;
     try{
      const thumbnail=await withPrivateHoopCamDraftClip(owner,draft.id,current,async uri=>{
       const localPlayer=createVideoPlayer(null);player=localPlayer;
       await localPlayer.replaceAsync(uri);
       if(!current())return null;
       const [first]=await localPlayer.generateThumbnailsAsync(0,{maxWidth:220,maxHeight:300});
       return first??null;
      });
      if(current()&&thumbnail)setCovers(previous=>({...previous,[draft.id]:thumbnail}));
     }catch{if(current())console.warn("A saved HoopCam draft cover was unavailable.");}
     finally{(player as ReturnType<typeof createVideoPlayer>|null)?.release();}
    }
   },
   ()=>{if(current())setShelf({owner,drafts:[],unavailable:true});}
  );
  if(Platform.OS!=="web")void loadPrivateReelDraft(owner,current).then(draft=>{if(current()){setEarlier(Boolean(draft));setEarlierStatus("ready");}},()=>{if(current()){setEarlierStatus("failed");console.warn("An earlier Reel draft could not be checked.");}});
  else if(current())setEarlierStatus("ready");
  return()=>{scope.active=false;if(currentScope.current===scope)currentScope.current=null;subscription.unsubscribe();};
 },[owner,ready,refresh]));
 function confirmDelete(id:string){
  const scope=currentScope.current;if(!scope||!scope.active||scope.owner!==owner||scope.busy)return;
  Alert.alert("Delete this video draft?","This saved clip and its edits will be removed from this device.",[
   {text:"Cancel",style:"cancel"},
   {text:"Delete",style:"destructive",onPress:()=>{
    const current=()=>scope.active&&currentScope.current===scope;
    if(!current()||scope.busy)return;
    scope.busy=true;setBusy(true);setError("");
    void deletePrivateHoopCamDraft(owner,current,id).then(
     ()=>{if(current())setRefresh(value=>value+1);},
     ()=>{if(current())setError("Saved draft couldn’t be deleted.")}
    ).finally(()=>{scope.busy=false;if(current())setBusy(false);});
   }}
  ]);
 }
 if(!ready)return null;
 const local=shelf?.owner===owner?shelf:null;
 return <View style={{gap:t.spacing.sm}}>
  <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>Drafts</Text>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:t.spacing.sm}}>
   {earlier?<View style={{width:"30%"}}><Button secondary disabled={!openEarlierDraft} onPress={openEarlierDraft}>Earlier draft</Button></View>:null}
   {local?.drafts.map(draft=>{
     const seconds=draft.durationMs?Math.ceil(draft.durationMs/1000):null;
     const label=draft.unavailable?"Unavailable":"Draft";
     const duration=seconds===null?"":`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")}`;
     return <View key={draft.id} style={{width:"30%",gap:t.spacing.xs}}>
      <Pressable accessibilityRole="button" accessibilityLabel={draft.unavailable?"Unavailable video draft":`Open draft ${duration}`}
       disabled={busy||draft.unavailable===true} onPress={()=>router.push({pathname:"/account/highlight-camera",params:{draft:"1",draftId:draft.id,reelDraft:"1"}})}
       style={{aspectRatio:0.73,padding:t.spacing.sm,justifyContent:"flex-end",backgroundColor:t.elevatedSurface,borderRadius:t.radius.card,overflow:"hidden"}}>
       {covers[draft.id]?<Image source={covers[draft.id]} contentFit="cover" cachePolicy="none" style={{position:"absolute",top:0,left:0,width:"100%",height:"100%"}}/>:<View style={{flex:1,justifyContent:"center",alignItems:"center"}}><Ionicons name="film-outline" size={26} color={t.muted}/></View>}
       <View style={{backgroundColor:t.surface,padding:t.spacing.xs,borderRadius:t.radius.control}}><Text numberOfLines={1} style={{color:t.foreground,...t.type.caption,fontWeight:"700"}}>{label}</Text>{duration?<Text style={{color:t.muted,...t.type.caption}}>{duration}</Text>:null}</View>
      </Pressable>
      <Button secondary disabled={busy} accessibilityLabel="Delete this draft" onPress={()=>confirmDelete(draft.id)}>Delete</Button>
     </View>;
   })}
  </View>
  {!earlier&&!local?.drafts.length?<Text accessibilityLiveRegion="polite" style={{...t.type.body,color:t.muted}}>{!local||earlierStatus==="pending"?"Opening saved drafts…":local.unavailable||earlierStatus==="failed"?"Saved drafts couldn’t be read.":"No drafts yet."}</Text>:null}
  {error?<Text accessibilityRole="alert" style={{...t.type.body,color:t.foreground}}>{error}</Text>:null}
 </View>;
}
