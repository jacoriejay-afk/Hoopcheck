import {Component,lazy,Suspense,useEffect,useState,type ReactNode} from "react";
import {Stack,useLocalSearchParams,useRouter} from "expo-router";
import {Modal,Platform,Pressable,ScrollView,View} from "react-native";
import {SafeAreaView,useSafeAreaInsets} from "react-native-safe-area-context";
import {AppText as Text} from "../../components/AppText";
import {BrandHeading} from "../../components/BrandHeading";
import {CreatorShowcasePreview} from "../../components/CreatorShowcasePreview";
import {Ionicons} from "@expo/vector-icons";
import {useNativeLanguage} from "../../src/native/NativeLanguageProvider";
import {nativeDirection} from "../../src/native/languageCopy";
import {nativeFeatureText} from "../../src/native/featureCopy";
import {creatorMixedText} from "../../src/native/creatorMixedCopy";
import {studioOrange} from "../../src/native/creatorStudioPhaseOne";
import {CreatorPublishedReels} from "../../components/CreatorPublishedReels";
import {CreatorReelDraftShelf} from "../../components/CreatorReelDraftShelf";
import {Button} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useMfaSession} from "../../src/native/mfa";
import {useNetwork} from "../../src/native/network";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {privateCaptureAllowed} from "../../src/native/privateVideoCapture";
import {nativeCameraEnabled} from "../../src/native/cameraCapture";
import {highlightRendererAvailable} from "../../src/native/highlightExport";
import {nativeReelSubmissionsEnabled} from "../../src/native/reelSubmissions";
import {reelSourceHint} from "../../src/native/reelSubmissionReceipts";
import {readWithDeadline} from "../../src/native/readDeadline";
import {frontPageBottomPadding} from "../../src/native/mainDock";
import {supabase} from "../../src/lib/supabase";

const ReelSubmissions=lazy(async()=>({default:(await import("./reel-submissions")).ReelSubmissions}));

class StudioSectionBoundary extends Component<{children:ReactNode;fallback:ReactNode},{failed:boolean}> {
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 componentDidCatch(error:unknown){console.error("Creator Studio section failed",error instanceof Error?error.name:"Unknown error");}
 render(){return this.state.failed?this.props.fallback:this.props.children;}
}

export default function CreatorStudioScreen(){
 const t=useEntryTheme(),router=useRouter(),insets=useSafeAreaInsets(),active=useActiveScreen();
 const {account}=useNativeAccount(),{offline}=useNetwork(),security=useMfaSession();
 const {language}=useNativeLanguage();
 const copy=(key:Parameters<typeof creatorMixedText>[1])=>creatorMixedText(language,key);
 const ft=(label:string)=>nativeFeatureText(language,label);
 const [section,setSection]=useState<"showcase"|"reels">("reels");
 const localOwner=security.phase==="ready"?security.owner:null;
 const {post}=useLocalSearchParams<{post?:string|string[]}>();
 const linkedReel=reelSourceHint(post);
 const [selection,setSelection]=useState<string|null>(linkedReel);
 const [earlier,setEarlier]=useState(false);
 useEffect(()=>{setSelection(linkedReel);setEarlier(false);if(linkedReel)setSection("reels");},[linkedReel,localOwner]);
 const [retry,setRetry]=useState(0);
 const canCreate=Boolean(account&&active&&privateCaptureAllowed("highlight",account.user.accountType,Platform.OS,nativeCameraEnabled,undefined,account.hasPaidMembership===true)&&highlightRendererAvailable());
  const owner=account?.user.id, player=account?.user.accountType==="player";
  const [creatorReelOwner,setCreatorReelOwner]=useState<string|null>(null);
  const [pilotReelOwner,setPilotReelOwner]=useState<string|null>(null);
  const [accessRevision,setAccessRevision]=useState(0);
  useEffect(()=>{
    setCreatorReelOwner(null);setPilotReelOwner(null);
    // Match the existing website: a signed owner-only pilot can be available
    // while the general Reel client rollout remains off.
    if(!owner||offline||!active||(player?nativeReelSubmissionsEnabled:!nativeReelSubmissionsEnabled))return;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),8000);
    const sub=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_OUT"||event==="USER_UPDATED"||event==="TOKEN_REFRESHED"||
        (event==="SIGNED_IN"&&session?.user.id!==owner)){
        controller.abort();setCreatorReelOwner(null);setPilotReelOwner(null);setAccessRevision(n=>n+1);
      }
    }).data.subscription;
    void (async()=>{
      try {
        const before=await readWithDeadline(()=>supabase.auth.getSession()), session=before.data.session;
        if(before.error||session?.user.id!==owner||!session.access_token||controller.signal.aborted)return;
        const result=player
          ?await supabase.rpc("my_reel_pilot_enabled").setHeader("Authorization","Bearer "+session.access_token).abortSignal(controller.signal)
          :await supabase.rpc("my_creator_reel_workspace_enabled").setHeader("Authorization","Bearer "+session.access_token).abortSignal(controller.signal);
        const latest=await readWithDeadline(()=>supabase.auth.getSession());
        if(!result.error&&result.data===true&&!latest.error&&latest.data.session?.user.id===owner&&
          latest.data.session.access_token===session.access_token&&!controller.signal.aborted){
          if(player)setPilotReelOwner(owner);else setCreatorReelOwner(owner);
        }
      }catch{
        if(!controller.signal.aborted){setCreatorReelOwner(null);setPilotReelOwner(null);}
      }finally{clearTimeout(timer);}
    })();
    return()=>{controller.abort();clearTimeout(timer);sub.unsubscribe();};
  },[owner,player,offline,active,accessRevision]);

 const pilot=Boolean(owner&&localOwner===owner&&active&&!offline&&player&&pilotReelOwner===owner);
 const canManageReels=Boolean(owner&&localOwner===owner&&active&&!offline&&((nativeReelSubmissionsEnabled&&(player||creatorReelOwner===owner))||pilot));
 const closeDetail=()=>{setRetry(v=>v+1);setSelection(null);setEarlier(false);if(linkedReel)router.replace("/account/creator-studio");};
 const canOpenCapture=canCreate&&!offline&&localOwner===owner&&Boolean(owner);
 const startCapture=(upload=false)=>{
  if(!canOpenCapture)return;
  if(upload)router.push({pathname:"/account/highlight-camera",params:{capture:"1",reelDraft:"1",upload:"1"}});
  else router.push({pathname:"/account/highlight-camera",params:{capture:"1",reelDraft:"1"}});
 };
 const ink=t.foreground,paper=t.surface;
 const createAction=(upload:boolean)=><Pressable key={String(upload)} accessibilityRole="button" accessibilityLabel={copy(upload?"upload":"record")}
   disabled={!canOpenCapture} accessibilityState={{disabled:!canOpenCapture}} onPress={()=>startCapture(upload)}
   style={({pressed})=>({minHeight:t.touch.prominent,flexGrow:1,flexBasis:130,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:t.spacing.sm,paddingHorizontal:t.spacing.md,paddingVertical:t.spacing.md,borderRadius:t.radius.control,borderCurve:"continuous",backgroundColor:upload?"transparent":"#111111",borderColor:"#111111",borderWidth:1,opacity:!canOpenCapture?.52:pressed?.84:1})}>
   <Ionicons accessible={false} name={upload?"cloud-upload-outline":"videocam-outline"} color={upload?"#111111":"#FFFFFF"} size={20}/>
   <Text style={{...t.type.button,flexShrink:1,color:upload?"#111111":"#FFFFFF"}}>{copy(upload?"upload":"record")}</Text>
  </Pressable>;
 return <View style={{flex:1,backgroundColor:t.background}}>
  <Stack.Screen options={{title:copy("title")}}/>
  <ScrollView contentContainerStyle={{direction:nativeDirection(language),padding:t.spacing.lg,paddingBottom:frontPageBottomPadding(Platform.OS,insets.bottom),gap:t.spacing.lg,maxWidth:680,width:"100%",alignSelf:"center"}}>
   <BrandHeading size="hero" tone={ink} accessibilityRole="header">{copy("mark")}</BrandHeading>
   <CreatorShowcasePreview owner={localOwner} active={active} offline={offline} showcase={section==="showcase"} checkingOwner={security.phase==="loading"}/>
   <View accessibilityRole="tablist" style={{flexDirection:"row",backgroundColor:paper,borderRadius:t.radius.card,borderCurve:"continuous",borderColor:t.border,borderWidth:t.rule,padding:t.spacing.xs,gap:t.spacing.xs}}>
    {(["showcase","reels"] as const).map(value=><Pressable key={value} accessibilityRole="tab" accessibilityState={{selected:section===value}} onPress={()=>setSection(value)}
      style={({pressed})=>({flex:1,minWidth:0,minHeight:t.touch.prominent,borderRadius:t.radius.control,borderCurve:"continuous",alignItems:"center",justifyContent:"center",padding:t.spacing.sm,backgroundColor:section===value?studioOrange:paper,opacity:pressed?.84:1})}>
      <BrandHeading size="label" tone={section===value?"#111111":ink} style={{textAlign:"center"}}>{copy(value)}</BrandHeading>
     </Pressable>)}
   </View>
   {section==="reels"?<>
   <View style={{borderRadius:t.radius.hero,borderCurve:"continuous",backgroundColor:studioOrange,padding:t.spacing.lg,gap:t.spacing.md}}>
    <BrandHeading size="page" tone="#111111" accessibilityRole="header">{copy("create")}</BrandHeading>
    <Text style={{color:"#111111",...t.type.body,fontWeight:"600"}}>{copy("promise")}</Text>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:t.spacing.sm}}>{createAction(false)}{createAction(true)}</View>
   </View>
   {offline?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{copy("offlineDrafts")}</Text>:null}
   <StudioSectionBoundary key={"drafts:"+localOwner+":"+retry} fallback={<View style={{gap:t.spacing.sm}}><Button secondary onPress={()=>setRetry(v=>v+1)}>{ft("Try again")}</Button></View>}>
    {localOwner?<CreatorReelDraftShelf key={localOwner} owner={localOwner} onNewDraft={canOpenCapture?()=>startCapture():undefined} openEarlierDraft={canManageReels?()=>setEarlier(true):undefined}/>:<Text style={{color:t.muted}}>{copy("verifyDrafts")}</Text>}
   </StudioSectionBoundary>
   <StudioSectionBoundary key={"reels:"+localOwner+":"+retry} fallback={<View style={{gap:t.spacing.sm}}><Button secondary onPress={()=>setRetry(v=>v+1)}>{ft("Try again")}</Button></View>}>
    <CreatorPublishedReels owner={localOwner} active={active} offline={offline} canRead={localOwner===owner&&account?.features.canReadHoopFeed===true} canManage={canManageReels} pilot={pilot} onDetails={setSelection}/>
   </StudioSectionBoundary>
   </>:null}
  </ScrollView>
  {(selection||earlier)&&canManageReels?<Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={closeDetail}>
   <SafeAreaView style={{flex:1,backgroundColor:t.background}}>
    <View style={{paddingHorizontal:t.spacing.lg}}><Button secondary onPress={closeDetail}>{copy("done")}</Button></View>
    <StudioSectionBoundary key={"detail:"+owner+":"+selection+":"+retry} fallback={<Button secondary onPress={()=>setRetry(v=>v+1)}>{copy("retryReel")}</Button>}>
    <Suspense fallback={<Text style={{padding:t.spacing.lg,color:t.foreground}}>{copy("checkingReel")}</Text>}>
     <ReelSubmissions legacyDraftOnly={earlier} selectedPost={selection??undefined} creatorOwner={creatorReelOwner} pilotOwner={pilotReelOwner}/>
    </Suspense></StudioSectionBoundary>
   </SafeAreaView>
  </Modal>:null}
 </View>;
}
