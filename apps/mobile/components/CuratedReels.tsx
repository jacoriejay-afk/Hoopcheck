import { guardNativeExternalAction } from "../src/native/reviewRawEffects";
import {boundedResumePosition} from "../src/native/mediaResumePosition";
import { linkedReelOrder, reelSharePath } from "../../../lib/hoopreels/share-link";
import { nativeDirection } from "../src/native/languageCopy";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import {socialAccessText} from "../../../lib/mobile-copy/social-access-copy";
import {reelViewerText} from "../../../lib/mobile-copy/reel-viewer-copy";
import {reportText} from "../../../lib/mobile-copy/feed-report-copy";
import {chatSafetyText} from "../../../lib/mobile-copy/chat-safety-copy";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {reelEditorText,type ReelEditorKey} from "../../../lib/mobile-copy/reel-editor-copy";
import { firstPartyJsonFetch } from "../src/native/firstPartyJsonFetch";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import NetInfo from "@react-native-community/netinfo";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { useHaptics } from "../src/native/haptics";
import { AppState, Modal, Platform, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { VideoView, useVideoPlayer, type VideoPlayer } from "expo-video";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "../src/primitives";
import { ReelRailAction } from "./ReelRailAction";
import { CuratedReelEngagement } from "./CuratedReelEngagement";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { nativeCuratedReelsEnabled, readNativeReelCatalog, type CuratedNativeReel } from "../src/native/nativeReelCatalog";
import { resolveAuthorizedReelStep, canUseSelectedReel, canPreloadReel, eligibleCuratedReels, reelCatalogDeadline, reelPageMode, reelVerticalStep, shouldRenewReelCatalog } from "../src/native/nativeReelViewer";

type Props = { owner: string; origin: string; canWrite?: boolean; requestedReel?: string | null; resumeReel?:string; resumeOffset?:number; onResumePosition?:(id:string,offset:number)=>void; onSelection?:(id:string)=>void; hiddenIds: readonly string[]; excludedAuthors: readonly string[];
  onHide: (id: string) => void; onHideCreator: (id: string) => void; onBlock: (id: string) => void; onReport: (id: string) => void; onBack: () => void };
type CatalogState = { kind: "loading" | "unavailable" | "error" } | { kind: "ready"; posts: CuratedNativeReel[]; deadline: number; observedAt: number; signal: AbortSignal };

/** Called only on the Share press; a render-time snapshot cannot authorize sharing. */
async function shareAuthorizedReel(reel: CuratedNativeReel | undefined, state: CatalogState, hiddenIds: readonly string[], excludedAuthors: readonly string[]) {
  if(!reel||state.kind!=="ready"||state.deadline<=Date.now()||AppState.currentState!=="active"||state.signal.aborted)return;
  if(!eligibleCuratedReels([reel],hiddenIds,excludedAuthors,Date.now()).length)return;
  const path=reelSharePath(reel.id);
  if(path) await guardNativeExternalAction(()=>Share.share({title:"HoopReels · HoopCheck",message:"https://hoopcheck.online"+path}));
}

// Expo VideoPlayer wraps native properties; imperative changes are isolated
// from React render data (including the selected player returned by the hook).
function applyReelPlayerAudio(player:VideoPlayer,muted:boolean){player.muted=muted;}
function applyReelPlayerBuffer(player:VideoPlayer,selected:boolean){
 player.bufferOptions={preferredForwardBufferDuration:selected?(Platform.OS==="android"?20:0):4};
}

/** Only the selected player has a surface. One silent neighbour can warm its in-memory HLS buffer. */
function SignedReelPlayer({ reel, authorizationDeadline, onFailure, onStep, selected, signal, onReady, selectionKey, onCheck, muted, onPrevious, onNext, initialPaused=false,initialPosition=0,onResumePosition }: {
  reel:CuratedNativeReel; initialPaused?:boolean;initialPosition?:number;onResumePosition?:(id:string,offset:number)=>void;muted:boolean;onCheck:()=>void;onPrevious?:()=>void;onNext?:()=>void; authorizationDeadline:number; onFailure:()=>void; onStep:(delta:number,from:CuratedNativeReel,grant:AbortSignal|undefined,key:object)=>void; selectionKey:object;
  selected:boolean; signal?:AbortSignal; onReady:(id:string,signal:AbortSignal,ready:boolean)=>void;
}) {
  const {language}=useNativeLanguage();const ct=(key:ReelEditorKey)=>reelEditorText(language,key);
  const player = useVideoPlayer(reel.source.provider === "storage" ? { uri: reel.source.videoUrl, contentType: "progressive", useCaching: false } : { uri: reel.source.hlsUrl, contentType: "hls", useCaching: false }, p => {
    p.loop = true; p.muted = true; p.audioMixingMode = "auto"; p.staysActiveInBackground = false; p.showNowPlayingNotification = false;
    p.bufferOptions = { preferredForwardBufferDuration: selected ? (Platform.OS === "android" ? 20 : 0) : 4 };
  });
  const [playing, setPlaying] = useState(!initialPaused);
  const [holding,setHolding]=useState(false);
  const haptic=useHaptics();
  const [firstFrame,setFirstFrame]=useState(false);
  const backgroundedRef=useRef(false);
  const seekApplied=useRef(false);
  const [resumeSerial,setResumeSerial]=useState(0);
  const appliedResumeSerial=useRef(0);

  // Observe preload errors quietly: only the user's selected reel can fail the active UI.
  useEffect(() => {
    const observe = (value: string) => {
      if (signal && canUseSelectedReel(selected,signal,AppState.currentState,authorizationDeadline,reel.source.expiresAt,Date.now())) {
        if(value==="readyToPlay"&&!seekApplied.current){
          seekApplied.current=true;
          const target=boundedResumePosition(initialPosition,player.duration);
          if(initialPaused&&target!==null&&target>0){try{player.seekBy(target-player.currentTime);}catch{/* Position is best effort; stay paused. */}}
        }
        onReady(reel.id,signal,value==="readyToPlay");
        if (value === "error") onFailure();
      }
    };
    const status = player.addListener("statusChange", event => observe(event.status));
    observe(player.status);
    return () => status.remove();
  }, [player, selected, reel.id, reel.source.expiresAt, authorizationDeadline, onReady, onFailure, signal,initialPosition,initialPaused]);

  // Layout cleanup silences the former active player before a warmed neighbour runs.
  useLayoutEffect(() => {
    if(appliedResumeSerial.current!==resumeSerial){appliedResumeSerial.current=resumeSerial;backgroundedRef.current=false;}
    const silence = () => { try { applyReelPlayerAudio(player,true); player.pause(); } catch { /* native release may have completed */ } };
    const synchronize = () => {
      const now = Date.now();
      if (playing && !holding && !backgroundedRef.current && canUseSelectedReel(selected, signal, AppState.currentState, authorizationDeadline, reel.source.expiresAt, now)) {
        applyReelPlayerAudio(player,muted);
        player.play();
      } else silence();
    };
    // Restore the platform buffer strategy when the warmed reel becomes active.
    applyReelPlayerBuffer(player,selected);
    synchronize();
    signal?.addEventListener("abort",silence,{once:true});
    const app = AppState.addEventListener("change", state => {
      if (state !== "active" && selected && !backgroundedRef.current) {
        try{const position=boundedResumePosition(player.currentTime,player.duration);if(position!==null)onResumePosition?.(reel.id,position);}catch{/* Already released; never invent an offset. */}
      }
      if (state === "background" && selected) { backgroundedRef.current = true; setPlaying(false); silence(); return; }
      // Stay paused after a real background episode until a user tap.
      if (state === "active" && backgroundedRef.current) { silence(); return; }
      synchronize();
    });
    const deadlineTimer = setTimeout(synchronize, Math.max(0, authorizationDeadline - Date.now()));
    return () => { clearTimeout(deadlineTimer); app.remove(); signal?.removeEventListener("abort",silence); silence(); };
  }, [player, selected, playing, holding, muted, reel.source.expiresAt, authorizationDeadline, signal,onResumePosition,reel.id,resumeSerial]);
  // When swiping backwards the former active reel may be the new silent neighbour.
  useEffect(() => { if(!selected){backgroundedRef.current=false;setPlaying(true);setHolding(false);setFirstFrame(false);} },[selected]);
  const canInteract=useCallback(()=>canUseSelectedReel(selected,signal,AppState.currentState,authorizationDeadline,reel.source.expiresAt,Date.now()),[selected,signal,authorizationDeadline,reel.source.expiresAt]);
  const togglePlayback=useCallback(()=>{if(canInteract()){setResumeSerial(value=>value+1);setPlaying(value=>!value);}},[canInteract]);
  const gesture=useMemo(()=>{
    const swipe=Gesture.Pan().activeOffsetY([-14,14]).failOffsetX([-20,20]).runOnJS(true)
      .onEnd(({translationX,translationY,velocityY},success)=>{
        const delta=reelVerticalStep(translationX,translationY,velocityY);
        if(success&&delta)onStep(delta,reel,signal,selectionKey);
      });
    const doubleTap=Gesture.Tap().numberOfTaps(2).maxDelay(250).maxDistance(12).runOnJS(true)
      .onEnd((_event,success)=>{if(success&&canInteract())onCheck();});
    const singleTap=Gesture.Tap().maxDistance(12).runOnJS(true)
      .onEnd((_event,success)=>{if(success)togglePlayback();});
    const hold=Gesture.LongPress().minDuration(350).maxDistance(12).runOnJS(true)
      .onStart(()=>{if(playing&&canInteract()){haptic("tab");setHolding(true);}})
      .onFinalize(()=>setHolding(false));
    // A double tap wins over pause; a vertical drag wins over a tap.
    return Gesture.Race(swipe,Gesture.Exclusive(hold,doubleTap,singleTap));
  },[haptic,playing,onStep,reel,signal,selectionKey,canInteract,onCheck,togglePlayback]);
  if (!selected) return null;
  const playbackAccess = { accessibilityRole: "button" as const, accessibilityLabel:ct(playing?"pauseReel":"playReel"),
    accessibilityActions:[{name:"check",label:"Check Reel"},...(onPrevious?[{name:"previous",label:ct("previousReel")}]:[]),...(onNext?[{name:"next",label:ct("nextReel")}]:[])],
    onAccessibilityAction: (event:{nativeEvent:{actionName:string}}) => {
      if (!canInteract()) return;
      if (event.nativeEvent.actionName==="check")onCheck();
      if (event.nativeEvent.actionName==="previous")onPrevious?.();
      if (event.nativeEvent.actionName==="next")onNext?.();
    },
  };
  return <View style={[StyleSheet.absoluteFill,{backgroundColor:"#0A0A0A"}]}>
    <VideoView surfaceType={Platform.OS==="android"?"textureView":undefined} accessibilityLabel={socialAccessText(language,"videoPlayer")} player={player}
      style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} allowsFullscreen={false} allowsPictureInPicture={false} onFirstFrameRender={()=>setFirstFrame(true)}/>
    {!firstFrame&&!signal?.aborted?<Image accessible={false} pointerEvents="none" source={{uri:reel.source.posterUrl}} cachePolicy="none" contentFit="contain" style={StyleSheet.absoluteFill}/>:null}
    {Platform.OS==="web" ? <Pressable {...playbackAccess} style={StyleSheet.absoluteFill} onPress={togglePlayback} onAccessibilityTap={togglePlayback}/> :
      <GestureDetector gesture={gesture}><View collapsable={false} accessible {...playbackAccess} style={StyleSheet.absoluteFill} onAccessibilityTap={togglePlayback}/></GestureDetector>}
    {!playing?<View pointerEvents="none" style={[StyleSheet.absoluteFill,{alignItems:"center",justifyContent:"center"}]}><Ionicons name="play" size={52} color="#FFFFFF"/></View>:null}
  </View>;
}

/** Mount only inside a foreground, verified, entitled owner scope in FeedScreen. */
export function CuratedReels({ owner, origin, canWrite = false, requestedReel = null, resumeReel,resumeOffset,onResumePosition,onSelection,hiddenIds, excludedAuthors, onHide, onHideCreator, onBlock, onReport, onBack }: Props) {
  const {language}=useNativeLanguage();const ct=(key:ReelEditorKey)=>reelEditorText(language,key);
  const insets=useSafeAreaInsets(),router=useRouter();
  const [menu,setMenu]=useState<string|null>(null);
  const [audible,setAudible]=useState<string|null>(null);
  const [checkIntent,setCheckIntent]=useState<{reel:string;grant:AbortSignal;sequence:number}|null>(null);
  const [shareError,setShareError]=useState(false);
  const theme = useEntryTheme();
  const [state, setState] = useState<CatalogState>({ kind: "loading" });
  const [revision, setRevision] = useState(0);
  const [resumeTarget]=useState(resumeReel??null);
  const [resumePosition]=useState(resumeOffset??0);
  const requestedTarget=resumeTarget??requestedReel;
  const [selected, setSelected] = useState<string | null>(resumeTarget);
  const [ready, setReady] = useState<{id:string;signal:AbortSignal}|null>(null);
  const [unmetered, setUnmetered] = useState(false);
  const onReady = useCallback((id:string,signal:AbortSignal,isReady:boolean) => {
    if(signal.aborted)return;
    setReady(previous => isReady ? (previous?.id===id&&previous.signal===signal ? previous : {id,signal})
      : previous?.id===id&&previous.signal===signal ? null : previous);
  }, []);
  useEffect(() => {
    if (Platform.OS === "web") return;
    return NetInfo.addEventListener(connection => setUnmetered(canPreloadReel(connection)));
  }, []);

  const currentController = useRef<AbortController | null>(null);
  const refresh = useCallback(() => {
    currentController.current?.abort();
    setReady(null); setShareError(false); setState({ kind: "loading" }); setRevision(value => value + 1);
  }, []);
  const fail = useCallback(() => {
    currentController.current?.abort();
    setState({ kind: "error" });
  }, []);

  useEffect(() => {
    if (!nativeCuratedReelsEnabled) { setState({ kind: "unavailable" }); return; }
    let live = true;
    const controller = new AbortController();
    currentController.current = controller;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    const invalidate = () => {
      controller.abort(); clearTimeout(expiry);
      if (live) { setReady(null); setSelected(null); setState({ kind: "error" }); }
    };
    // Discard signed sources before reauthorization. Keep only the selected ID,
    // never the expired playback URL; a fresh catalog must independently allow it.
    const renew = (reason: "deadline" | "token-refresh") => {
      if (!shouldRenewReelCatalog(reason, live, controller.signal.aborted, AppState.currentState)) return;
      controller.abort(); clearTimeout(expiry);
      setReady(null);
      setState({ kind: "loading" });
      setRevision(value => value + 1);
    };
    // Auth callbacks remain synchronous; signed URLs never enter persistent state.
    const auth = supabase.auth.onAuthStateChange(event => {
      if (event === "INITIAL_SESSION") return;
      if (event === "TOKEN_REFRESHED" && shouldRenewReelCatalog("token-refresh", live, controller.signal.aborted, AppState.currentState)) {
        renew("token-refresh");
      } else invalidate();
    });
    const app = AppState.addEventListener("change", value => {
      if (value !== "active") invalidate();
      else if (live && controller.signal.aborted) refresh();
    });
    const active = () => live && !controller.signal.aborted && AppState.currentState === "active";
    setState({ kind: "loading" });
    void readNativeReelCatalog(supabase, origin, owner, controller.signal, active, firstPartyJsonFetch, nativeCuratedReelsEnabled, requestedTarget).then(catalog => {
      if (!active()) return;
      if (!catalog.configured) { setState({ kind: "unavailable" }); return; }
      const now = Date.now(), deadline = reelCatalogDeadline(catalog.posts, now);
      if (deadline <= now) { invalidate(); return; }
      setState({ kind: "ready", posts: catalog.posts, deadline, observedAt: now, signal: controller.signal });
      expiry = setTimeout(() => renew("deadline"), deadline - now);
    }).catch(() => { if (active()) invalidate(); });
    return () => { live = false; controller.abort(); clearTimeout(expiry); auth.data.subscription.unsubscribe(); app.remove(); };
  }, [owner, origin, revision, refresh, requestedTarget]);

  // Foreground authorization and expiry are established by the effect and timer.
  const now = state.kind === "ready" ? state.observedAt : 0;
  const posts = state.kind === "ready" && state.deadline > now
    ? linkedReelOrder(eligibleCuratedReels(state.posts, hiddenIds, excludedAuthors, now), requestedTarget) : [];
  const index = Math.max(0, posts.findIndex(post => post.id === selected));
  const reel = posts[index];
  const reelId=reel?.id;
  const selectionKey=useMemo(()=>({}),[reel]);
  const previous=posts[index-1], next=posts[index+1];
  const swipeScope=useRef<Parameters<typeof resolveAuthorizedReelStep>[0]>(null);
  useLayoutEffect(()=>{
    swipeScope.current=state.kind==="ready"&&reel?{reel,key:selectionKey,deadline:state.deadline,signal:state.signal,previous,next,hidden:hiddenIds,excluded:excludedAuthors}:null;
    return ()=>{swipeScope.current=null;};
  },[state,reel,previous,next,hiddenIds,excludedAuthors,selectionKey]);
  // A native callback can arrive after the selected item or its grant changed.
  const step = useCallback((delta:number,from:CuratedNativeReel,grant:AbortSignal|undefined,key:object) => {
    const target=resolveAuthorizedReelStep(swipeScope.current,delta,from,grant,key,AppState.currentState,Date.now());
    if (!target) return;
    // Consume this scope synchronously before another tap/gesture can dispatch.
    swipeScope.current=null;
    setSelected(target.id);
  }, []);
  useEffect(()=>{if(reelId){setSelected(reelId);onSelection?.(reelId);}setShareError(false);setMenu(null);setAudible(null);},[reelId,onSelection]);
  const deadline = state.kind === "ready" ? state.deadline : 0;
  const activeSignal = state.kind === "ready" ? state.signal : undefined;
  const playerWindow = reel ? posts.slice(index,index+(unmetered && activeSignal && ready?.signal===activeSignal && ready.id===reel.id ? 2 : 1)) : [];
  async function shareReel(){
    try {
      setShareError(false);
      await shareAuthorizedReel(reel,state,hiddenIds,excludedAuthors);
    } catch { setShareError(true); }
  }
  function checkSelected(){
    if(!reel||!canWrite||!canUseSelectedReel(true,activeSignal,AppState.currentState,deadline,reel.source.expiresAt,Date.now())||!activeSignal)return;
    setCheckIntent(old=>({reel:reel.id,grant:activeSignal,sequence:(old?.sequence??0)+1}));
  }
  const actionAllowed=()=>Boolean(reel&&activeSignal&&canUseSelectedReel(true,activeSignal,AppState.currentState,deadline,reel.source.expiresAt,Date.now()));
  const content=reel&&activeSignal&&!activeSignal.aborted?<View testID="hoopreels-curated-viewer" style={{flex:1,backgroundColor:"#090909"}}>
      {playerWindow.map((item,offset) => {
        const mode=reelPageMode(index+offset,index,posts.length,state.kind==="ready",deadline,now);
        if(mode==="poster")return null;
        return <SignedReelPlayer key={item.id + ":" + item.source.expiresAt} reel={item} selected={mode==="play"} initialPaused={resumeTarget===item.id} initialPosition={resumeTarget===item.id?resumePosition:0} onResumePosition={onResumePosition} signal={activeSignal}
          muted={audible!==item.id} onCheck={checkSelected} onPrevious={previous?()=>step(-1,reel,activeSignal,selectionKey):undefined}
          onNext={next?()=>step(1,reel,activeSignal,selectionKey):undefined} authorizationDeadline={deadline}
          onFailure={fail} onStep={step} selectionKey={selectionKey} onReady={onReady}/>;
      })}
      <View pointerEvents="box-none" style={{position:"absolute",top:Math.max(8,insets.top),left:12,right:12,flexDirection:"row",justifyContent:"space-between"}}>
        <ReelRailAction icon="chevron-back" label={reelViewerText(language,"openFeed")} onPress={onBack}/>
        <ReelRailAction icon="ellipsis-horizontal" label={reelViewerText(language,"actions")} onPress={()=>{if(actionAllowed())setMenu(menu===reel.id?null:reel.id);}}/>
      </View>
      <View pointerEvents="box-none" style={{position:"absolute",left:12,right:12,bottom:Math.max(16,insets.bottom+8),flexDirection:"row",alignItems:"flex-end",gap:8}}>
        <View style={{flex:1,minWidth:0,alignSelf:"flex-end",backgroundColor:"rgba(0,0,0,.76)",padding:theme.spacing.md,borderRadius:theme.radius.card,borderCurve:"continuous",gap:theme.spacing.xs}}>
          {reel.creator?<Text style={{color:"#FFFFFF",fontWeight:"800",fontSize:16,writingDirection:nativeDirection(language)}} numberOfLines={1}>{reel.creator.name}</Text>:null}
          {reel.caption?<Text style={{color:"#FFFFFF",fontSize:15,lineHeight:20,writingDirection:nativeDirection(language)}} numberOfLines={3}>{reel.caption}</Text>:null}
          {reel.tag?<Pressable accessibilityRole="link" style={{alignSelf:"flex-start",justifyContent:"center",minHeight:44}} onPress={()=>{
            if(!actionAllowed()||!reel.tag)return;
            const tag=reel.tag;
            if(tag.kind==="league")router.push({pathname:tag.women?"/womens/leagues/[id]":"/leagues/[id]",params:{id:tag.id}});
            else router.push({pathname:tag.women?"/womens/[id]":"/teams/[id]",params:{id:tag.id}});
          }}><Text style={{backgroundColor:theme.surface,color:theme.foreground,fontWeight:"700",paddingHorizontal:10,paddingVertical:6,borderRadius:12}} numberOfLines={1}>{reel.tag.name}</Text></Pressable>:null}
          {shareError?<Text accessibilityRole="alert" style={{color:"#FFFFFF"}}>{ct("shareUnavailable")}</Text>:null}
        </View>
        <CuratedReelEngagement key={JSON.stringify([owner,reel.id,deadline,canWrite])} origin={origin} owner={owner} postId={reel.id} authorId={reel.authorId}
          expiresAt={Math.min(deadline,reel.source.expiresAt)} signal={activeSignal} canWrite={canWrite}
          checkSequence={checkIntent?.reel===reel.id&&checkIntent.grant===activeSignal?checkIntent.sequence:0} onShare={()=>void shareReel()}/>
      </View>
      {menu===reel.id?<View accessibilityViewIsModal style={{position:"absolute",top:Math.max(60,insets.top+52),right:12,left:12,padding:theme.spacing.md,gap:theme.spacing.sm,borderRadius:theme.radius.card,borderCurve:"continuous",backgroundColor:theme.surface}}>
        <Button secondary onPress={()=>{if(actionAllowed())setAudible(audible===reel.id?null:reel.id);setMenu(null);}}>{ct(audible===reel.id?"muteReel":"soundOn")}</Button>
        {Platform.OS==="web"?<View style={{flexDirection:"row",gap:8}}><Button secondary disabled={!previous} onPress={()=>{setMenu(null);step(-1,reel,activeSignal,selectionKey);}}>{ct("previousReel")}</Button><Button secondary disabled={!next} onPress={()=>{setMenu(null);step(1,reel,activeSignal,selectionKey);}}>{ct("nextReel")}</Button></View>:null}
        <Button secondary onPress={()=>{if(actionAllowed())onReport(reel.id);setMenu(null);}}>{reportText(language,"post")}</Button>
        <Button secondary onPress={()=>{if(actionAllowed())onHide(reel.id);setMenu(null);}}>{reelViewerText(language,"hide")}</Button>
        {reel.authorId!==owner?<><Button secondary onPress={()=>{if(actionAllowed())onHideCreator(reel.authorId);setMenu(null);}}>{reelViewerText(language,"hideCreator")}</Button>
          <Button secondary onPress={()=>{if(actionAllowed())onBlock(reel.authorId);setMenu(null);}}>{chatSafetyText(language,"block")}</Button></>:null}
        <Button secondary onPress={()=>{if(actionAllowed())refresh();setMenu(null);}}>{ct("refreshReels")}</Button>
        <Button secondary onPress={()=>setMenu(null)}>Close</Button>
      </View>:null}
    </View>:null;
  if(content)return Platform.OS==="web"?content:<Modal visible presentationStyle="fullScreen" animationType="none" onRequestClose={onBack}>
    <GestureHandlerRootView style={{flex:1}}>{content}</GestureHandlerRootView>
  </Modal>;
  return <View testID="hoopreels-curated-viewer" style={{flex:1,justifyContent:"center",alignItems:"center",padding:24,gap:12,backgroundColor:theme.background}}>
    <Text accessibilityLiveRegion="polite" style={{color:theme.muted,textAlign:"center"}}>
      {state.kind==="loading"?reelViewerText(language,"loading"):state.kind==="unavailable"?reelViewerText(language,"unavailable"):state.kind==="error"||(state.kind==="ready"&&(state.deadline<=now||state.signal.aborted))?ct("verifyPlayback"):reelViewerText(language,requestedTarget?"unavailable":"empty")}
    </Text>
    {state.kind==="error"?<Button secondary onPress={refresh}>{ct("refreshReels")}</Button>:null}
    <Button onPress={()=>router.push({pathname:"/account/creator-studio",params:{section:"reels"}})}>Open Creator Studio</Button>
    <Button secondary onPress={onBack}>{reelViewerText(language,"openFeed")}</Button>
  </View>;
}
