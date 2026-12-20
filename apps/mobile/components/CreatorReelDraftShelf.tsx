import {useCallback,useRef,useState} from "react";
import {Alert,View} from "react-native";
import {useFocusEffect,useRouter} from "expo-router";
import {AppText as Text} from "./AppText";
import {Button,GlassCard} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {useMfaSession} from "../src/native/mfa";
import {deletePrivateHoopCamDraft,readPrivateHoopCamDraftSummaries,type PrivateHoopCamDraftItem} from "../src/native/privateHoopCamDraft";

type Shelf={owner:string;drafts:PrivateHoopCamDraftItem[];unavailable:boolean};
type Scope={owner:string;active:boolean;busy:boolean};
export function CreatorReelDraftShelf({owner}:{owner:string}){
 const t=useEntryTheme(),router=useRouter(),security=useMfaSession();
 const ready=security.phase==="ready"&&security.owner===owner;
 const [shelf,setShelf]=useState<Shelf|null>(null);
 const [busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0),[error,setError]=useState("");
 const currentScope=useRef<Scope|null>(null);
 useFocusEffect(useCallback(()=>{
  setShelf(null);setBusy(false);setError("");
  if(!ready)return;
  const scope:Scope={owner,active:true,busy:false};currentScope.current=scope;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
   if(session?.user.id!==owner){scope.active=false;setShelf(null);}
  });
  const current=()=>scope.active&&currentScope.current===scope;
  void readPrivateHoopCamDraftSummaries(owner,current).then(
   drafts=>{if(current())setShelf({owner,drafts,unavailable:false});},
   ()=>{if(current())setShelf({owner,drafts:[],unavailable:true});}
  );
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
 return <GlassCard style={{gap:t.spacing.sm}}>
  <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>HoopCam drafts</Text>
  <Text style={{...t.type.body,color:t.muted}}>HoopCam drafts: up to five per account on this device. Drafts are private; device storage may clear them.</Text>
  {local?.drafts.map(draft=>{
   const seconds=draft.durationMs?Math.ceil(draft.durationMs/1000):null;
   return <View key={draft.id} style={{gap:t.spacing.sm,borderBottomWidth:1,borderBottomColor:t.border,paddingBottom:t.spacing.sm}}>
    <Text style={{...t.type.body,color:t.foreground}}>{draft.unavailable?"Incomplete video draft":"HoopCam video draft"}</Text>
    <Text style={{...t.type.body,color:t.muted}}>{draft.unavailable?"This draft could not be read. Delete it to free space.":"No cover saved · "}{draft.unavailable?"":seconds===null?"Duration unavailable":`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")} source length`}</Text>
    {draft.savedAtMs!==null?<Text style={{...t.type.body,color:t.muted}}>Saved {new Date(draft.savedAtMs).toLocaleString()}</Text>:null}
    {!draft.unavailable?<Button secondary disabled={busy} onPress={()=>router.push({pathname:"/account/highlight-camera",params:{draft:"1",draftId:draft.id}})}>Continue editing</Button>:null}
    <Button secondary disabled={busy} onPress={()=>confirmDelete(draft.id)}>Delete this draft</Button>
   </View>;
  })}
  {!local?.drafts.length?<Text accessibilityLiveRegion="polite" style={{...t.type.body,color:t.muted}}>{!local?"Checking this device for saved drafts…":local.unavailable?"Saved drafts couldn’t be read.":"No saved video drafts on this device."}</Text>:null}
  {error?<Text accessibilityRole="alert" style={{...t.type.body,color:t.foreground}}>{error}</Text>:null}
 </GlassCard>;
}
