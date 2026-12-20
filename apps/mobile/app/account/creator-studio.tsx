import {Component,lazy,Suspense,useEffect,useState,type ReactNode} from "react";
import {useLocalSearchParams,useRouter} from "expo-router";
import {Modal,Platform,ScrollView,View} from "react-native";
import {SafeAreaView,useSafeAreaInsets} from "react-native-safe-area-context";
import {AppText as Text} from "../../components/AppText";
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
 const localOwner=security.phase==="ready"?security.owner:null;
 const {post}=useLocalSearchParams<{post?:string|string[]}>();
 const linkedReel=reelSourceHint(post);
 const [selection,setSelection]=useState<string|null>(linkedReel);
 const [earlier,setEarlier]=useState(false);
 useEffect(()=>{setSelection(linkedReel);setEarlier(false);},[linkedReel,localOwner]);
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

 const pilot=Boolean(owner&&active&&!offline&&player&&pilotReelOwner===owner);
 const canManageReels=Boolean(owner&&active&&!offline&&((nativeReelSubmissionsEnabled&&(player||creatorReelOwner===owner))||pilot));
 const closeDetail=()=>{setRetry(v=>v+1);setSelection(null);setEarlier(false);if(linkedReel)router.replace("/account/creator-studio");};
 return <View style={{flex:1,backgroundColor:t.background}}>
  <ScrollView contentContainerStyle={{padding:t.spacing.lg,paddingBottom:frontPageBottomPadding(Platform.OS,insets.bottom),gap:t.spacing.xl,maxWidth:680,width:"100%",alignSelf:"center"}}>
   <Button accessibilityLabel="Create a Reel draft in HoopCam" disabled={!canCreate} onPress={()=>{
     if(canCreate)router.push({pathname:"/account/highlight-camera",params:{capture:"1",reelDraft:"1"}});
   }}>Create</Button>
   {offline?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>Offline. Your saved drafts are still on this device.</Text>:null}
   <StudioSectionBoundary key={"reels:"+localOwner+":"+retry} fallback={<View style={{gap:t.spacing.sm}}><Text style={{color:t.foreground}}>Your Reels couldn’t load.</Text><Button secondary onPress={()=>setRetry(v=>v+1)}>Retry Reels</Button></View>}>
    <CreatorPublishedReels owner={localOwner} active={active} offline={offline} canRead={account?.features.canReadHoopFeed===true} canManage={canManageReels} pilot={pilot} onDetails={setSelection}/>
   </StudioSectionBoundary>
   <StudioSectionBoundary key={"drafts:"+localOwner+":"+retry} fallback={<View style={{gap:t.spacing.sm}}><Text style={{color:t.foreground}}>Your drafts couldn’t load.</Text><Button secondary onPress={()=>setRetry(v=>v+1)}>Retry drafts</Button></View>}>
    {localOwner?<CreatorReelDraftShelf key={localOwner} owner={localOwner} openEarlierDraft={canManageReels?()=>setEarlier(true):undefined}/>:<Text style={{color:t.muted}}>Verify your account to open private drafts.</Text>}
   </StudioSectionBoundary>
  </ScrollView>
  {(selection||earlier)&&canManageReels?<Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={closeDetail}>
   <SafeAreaView style={{flex:1,backgroundColor:t.background}}>
    <View style={{paddingHorizontal:t.spacing.lg}}><Button secondary onPress={closeDetail}>Done</Button></View>
    <StudioSectionBoundary key={"detail:"+owner+":"+selection+":"+retry} fallback={<Button secondary onPress={()=>setRetry(v=>v+1)}>Retry Reel details</Button>}>
    <Suspense fallback={<Text style={{padding:t.spacing.lg,color:t.foreground}}>Checking this Reel…</Text>}>
     <ReelSubmissions legacyDraftOnly={earlier} selectedPost={selection??undefined} creatorOwner={creatorReelOwner} pilotOwner={pilotReelOwner}/>
    </Suspense></StudioSectionBoundary>
   </SafeAreaView>
  </Modal>:null}
 </View>;
}
