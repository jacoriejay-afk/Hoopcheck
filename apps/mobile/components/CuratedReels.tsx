import { useRouter } from "expo-router";
import { linkedReelOrder, reelSharePath } from "../../../lib/hoopreels/share-link";
import {reelVideoHeight,socialSurfaceLayout} from "../src/native/socialSurfaceLayout";
import {nativeDirection} from "../src/native/languageCopy";
import {socialAccessText} from "../../../lib/mobile-copy/social-access-copy";
import {reelViewerText} from "../../../lib/mobile-copy/reel-viewer-copy";
import {reportText} from "../../../lib/mobile-copy/feed-report-copy";
import {chatSafetyText} from "../../../lib/mobile-copy/chat-safety-copy";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {reelEditorText,type ReelEditorKey} from "../../../lib/mobile-copy/reel-editor-copy";
import {formatNativeNumber} from "../src/native/languageFormat";
import { firstPartyJsonFetch } from "../src/native/firstPartyJsonFetch";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import NetInfo from "@react-native-community/netinfo";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useHaptics } from "../src/native/haptics";
import { ActivityIndicator, AppState, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { VideoView, useVideoPlayer, type VideoPlayer } from "expo-video";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "../src/primitives";
import { GlassSurface } from "./GlassSurface";
import { CuratedReelEngagement } from "./CuratedReelEngagement";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { nativeCuratedReelsEnabled, readNativeReelCatalog, type CuratedNativeReel } from "../src/native/nativeReelCatalog";
import { resolveAuthorizedReelStep, canUseSelectedReel, canPreloadReel, eligibleCuratedReels, reelCatalogDeadline, reelPageMode, reelVerticalStep, shouldRenewReelCatalog } from "../src/native/nativeReelViewer";

type Props = { owner: string; origin: string; canWrite?: boolean; requestedReel?: string | null; hiddenIds: readonly string[]; excludedAuthors: readonly string[];
  onHide: (id: string) => void; onHideCreator: (id: string) => void; onBlock: (id: string) => void; onReport: (id: string) => void; onBack: () => void };
type CatalogState = { kind: "loading" | "unavailable" | "error" } | { kind: "ready"; posts: CuratedNativeReel[]; deadline: number; observedAt: number; signal: AbortSignal };

/** Called only on the Share press; a render-time snapshot cannot authorize sharing. */
async function shareAuthorizedReel(reel: CuratedNativeReel | undefined, state: CatalogState, hiddenIds: readonly string[], excludedAuthors: readonly string[]) {
  if(!reel||state.kind!=="ready"||state.deadline<=Date.now()||AppState.currentState!=="active"||state.signal.aborted)return;
  if(!eligibleCuratedReels([reel],hiddenIds,excludedAuthors,Date.now()).length)return;
  const path=reelSharePath(reel.id);
  if(path) await Share.share({title:"HoopReels · HoopCheck",message:"https://hoopcheck.online"+path});
}

// Expo VideoPlayer wraps native properties; imperative changes are isolated
// from React render data (including the selected player returned by the hook).
function applyReelPlayerAudio(player:VideoPlayer,muted:boolean){player.muted=muted;}
function applyReelPlayerBuffer(player:VideoPlayer,selected:boolean){
 player.bufferOptions={preferredForwardBufferDuration:selected?(Platform.OS==="android"?20:0):4};
}

/** Only the selected player has a surface. One silent neighbour can warm its in-memory HLS buffer. */
function SignedReelPlayer({ reel, authorizationDeadline, onFailure, videoHeight, onStep, selected, signal, onReady, selectionKey }: {
  videoHeight:number; reel:CuratedNativeReel; authorizationDeadline:number; onFailure:()=>void; onStep:(delta:number,from:CuratedNativeReel,grant:AbortSignal|undefined,key:object)=>void; selectionKey:object;
  selected:boolean; signal?:AbortSignal; onReady:(id:string,signal:AbortSignal,ready:boolean)=>void;
}) {
  const {language}=useNativeLanguage();const ct=(key:ReelEditorKey)=>reelEditorText(language,key);
  const player = useVideoPlayer({ uri: reel.source.hlsUrl, contentType: "hls", useCaching: false }, p => {
    p.loop = true; p.muted = true; p.audioMixingMode = "auto"; p.staysActiveInBackground = false; p.showNowPlayingNotification = false;
    p.bufferOptions = { preferredForwardBufferDuration: selected ? (Platform.OS === "android" ? 20 : 0) : 4 };
  });
  const [playing, setPlaying] = useState(true);
  const [holding,setHolding]=useState(false);
  const haptic=useHaptics();
  const [muted, setMuted] = useState(true);
  const [playbackStatus, setPlaybackStatus] = useState<string>("loading");
  const theme = useEntryTheme();
  const {width,height,fontScale}=useWindowDimensions();
  const {stackActions}=socialSurfaceLayout(width,height,fontScale);

  // Observe preload errors quietly: only the user's selected reel can fail the active UI.
  useEffect(() => {
    const observe = (value: string) => {
      setPlaybackStatus(value);
      if (signal && canUseSelectedReel(selected,signal,AppState.currentState,authorizationDeadline,reel.source.expiresAt,Date.now())) {
        onReady(reel.id,signal,value==="readyToPlay");
        if (value === "error") onFailure();
      }
    };
    const status = player.addListener("statusChange", event => observe(event.status));
    observe(player.status);
    return () => status.remove();
  }, [player, selected, reel.id, reel.source.expiresAt, authorizationDeadline, onReady, onFailure, signal]);

  // Layout cleanup silences the former active player before a warmed neighbour runs.
  useLayoutEffect(() => {
    const silence = () => { try { applyReelPlayerAudio(player,true); player.pause(); } catch { /* native release may have completed */ } };
    const synchronize = () => {
      const now = Date.now();
      if (playing && !holding && canUseSelectedReel(selected, signal, AppState.currentState, authorizationDeadline, reel.source.expiresAt, now)) {
        applyReelPlayerAudio(player,muted);
        player.play();
      } else silence();
    };
    // Restore the platform buffer strategy when the warmed reel becomes active.
    applyReelPlayerBuffer(player,selected);
    synchronize();
    signal?.addEventListener("abort",silence,{once:true});
    const app = AppState.addEventListener("change", synchronize);
    const deadlineTimer = setTimeout(synchronize, Math.max(0, authorizationDeadline - Date.now()));
    return () => { clearTimeout(deadlineTimer); app.remove(); signal?.removeEventListener("abort",silence); silence(); };
  }, [player, selected, playing, holding, muted, reel.source.expiresAt, authorizationDeadline, signal]);
  // When swiping backwards the former active reel may be the new silent neighbour.
  useEffect(() => { if(!selected){setMuted(true);setPlaying(true);setHolding(false);} },[selected]);
  const swipe=useMemo(()=>Gesture.Pan().enabled(Platform.OS!=="web"&&selected).activeOffsetY([-14,14]).failOffsetX([-20,20]).runOnJS(true)
    .onEnd(({translationX,translationY,velocityY},success)=>{const delta=reelVerticalStep(translationX,translationY,velocityY);if(success&&delta)onStep(delta,reel,signal,selectionKey);}),[selected,onStep,reel,signal,selectionKey]);
  const canInteract=()=>canUseSelectedReel(selected,signal,AppState.currentState,authorizationDeadline,reel.source.expiresAt,Date.now());
  function togglePlayback(){
    if(!canInteract())return;
    setPlaying(value=>!value);
  }
  if (!selected) return null;
  return <View style={{ gap: 10 }}>
    <View style={{ overflow: "hidden", backgroundColor: "#0A0A0A" }}>
      {/* SurfaceView can escape its scrolling parent and draw above controls on Android. */}
      <VideoView surfaceType={Platform.OS==="android"?"textureView":undefined} accessibilityLabel={socialAccessText(language,"videoPlayer")} player={player} style={{ width: "100%", height: videoHeight }} contentFit="contain" nativeControls={false} allowsFullscreen={false} allowsPictureInPicture={false} />
      <GestureDetector gesture={swipe} touchAction="none"><Pressable accessible={false} focusable={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={StyleSheet.absoluteFill} delayLongPress={250} onLongPress={()=>{if(playing&&canInteract()){haptic("tab");setHolding(true);}}} onPressOut={()=>setHolding(false)} onPress={togglePlayback}/></GestureDetector>
      {playbackStatus === "loading" || playbackStatus === "idle" ? <View pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: "absolute", left: 0, right: 0, bottom: 20, alignItems: "center", gap: 6 }}><ActivityIndicator color="#F7F7F5" /><Text style={{color:"#F7F7F5", backgroundColor:"#171717", paddingHorizontal:10, paddingVertical:5, borderRadius:8}}>{ct("loadingVideo")}</Text></View> : null}
    </View>
    <Text accessibilityLiveRegion="polite" style={{ color: theme.muted, fontSize: 12 }}>{ct(!playing || holding ? "paused" : playbackStatus === "readyToPlay" ? "readyToPlay" : "preparingPlayback")}</Text>
    <GlassSurface navigation branded style={{flexDirection:stackActions?"column":"row",direction:nativeDirection(language),gap:8,padding:4}}>
      <Pressable accessibilityRole="button" accessibilityLabel={ct(playing?"pauseReel":"playReel")} onPress={togglePlayback} style={{flex:stackActions?undefined:1,minWidth:0,paddingHorizontal:8,paddingVertical:6,minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8,borderRadius:22,backgroundColor:theme.elevatedSurface}}><Ionicons name={playing?"pause":"play"} size={20} color={theme.foreground}/><Text style={{color:theme.foreground,fontWeight:"700",minWidth:0,flexShrink:1,textAlign:"center"}}>{ct(playing?"pauseReel":"playReel")}</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={ct(muted?"soundOn":"muteReel")} style={{flex:stackActions?undefined:1,minWidth:0,paddingHorizontal:8,paddingVertical:6,minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8,borderRadius:22,backgroundColor:theme.elevatedSurface}} onPress={() => {
        if(!canInteract())return;
        // Let the fenced layout effect apply native audio on the next commit.
        setMuted(value=>!value);
      }}><Ionicons name={muted?"volume-mute-outline":"volume-high-outline"} size={20} color={theme.foreground}/><Text style={{color:theme.foreground,fontWeight:"700",minWidth:0,flexShrink:1,textAlign:"center"}}>{ct(muted?"soundOn":"muteReel")}</Text></Pressable>
    </GlassSurface>
  </View>;
}

/** Mount only inside a foreground, verified, entitled owner scope in FeedScreen. */
export function CuratedReels({ owner, origin, canWrite = false, requestedReel = null, hiddenIds, excludedAuthors, onHide, onHideCreator, onBlock, onReport, onBack }: Props) {
  const router = useRouter();
  const {language}=useNativeLanguage();const ct=(key:ReelEditorKey)=>reelEditorText(language,key);
  const {width,height,fontScale}=useWindowDimensions();
  const {stackActions}=socialSurfaceLayout(width,height,fontScale);
  const [viewerHeight, setViewerHeight] = useState<number | null>(null);
  const [shareError,setShareError]=useState(false);
  const theme = useEntryTheme();
  const [state, setState] = useState<CatalogState>({ kind: "loading" });
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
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
    void readNativeReelCatalog(supabase, origin, owner, controller.signal, active, firstPartyJsonFetch, nativeCuratedReelsEnabled, requestedReel).then(catalog => {
      if (!active()) return;
      if (!catalog.configured) { setState({ kind: "unavailable" }); return; }
      const now = Date.now(), deadline = reelCatalogDeadline(catalog.posts, now);
      if (deadline <= now) { invalidate(); return; }
      setState({ kind: "ready", posts: catalog.posts, deadline, observedAt: now, signal: controller.signal });
      expiry = setTimeout(() => renew("deadline"), deadline - now);
    }).catch(() => { if (active()) invalidate(); });
    return () => { live = false; controller.abort(); clearTimeout(expiry); auth.data.subscription.unsubscribe(); app.remove(); };
  }, [owner, origin, revision, refresh, requestedReel]);

  // Foreground authorization and expiry are established by the effect and timer.
  const now = state.kind === "ready" ? state.observedAt : 0;
  const posts = state.kind === "ready" && state.deadline > now
    ? linkedReelOrder(eligibleCuratedReels(state.posts, hiddenIds, excludedAuthors, now), requestedReel) : [];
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
  useEffect(()=>{if(reelId)setSelected(reelId);setShareError(false);},[reelId]);
  const deadline = state.kind === "ready" ? state.deadline : 0;
  const activeSignal = state.kind === "ready" ? state.signal : undefined;
  const playerWindow = reel ? posts.slice(index,index+(unmetered && activeSignal && ready?.signal===activeSignal && ready.id===reel.id ? 2 : 1)) : [];
  async function shareReel(){
    try {
      setShareError(false);
      await shareAuthorizedReel(reel,state,hiddenIds,excludedAuthors);
    } catch { setShareError(true); }
  }
  return <ScrollView testID="hoopreels-curated-viewer" onLayout={event=>{const h=event.nativeEvent.layout.height;if(h>0)setViewerHeight(h);}} style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={{ direction:nativeDirection(language),paddingHorizontal: 0, paddingBottom: 112, gap: 8 }}>
    {reel ? <>
      <View style={{flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:16}}><Text accessibilityLiveRegion="polite" style={{ color: theme.muted, fontWeight:"700" }}>{ct("reelCount").replace("{index}",formatNativeNumber(language,index+1)).replace("{total}",formatNativeNumber(language,posts.length))}</Text><View accessible={false} style={{flex:1,height:4,borderRadius:4,backgroundColor:theme.chip,overflow:"hidden"}}><View style={{width:`${((index+1)/posts.length)*100}%`,height:4,backgroundColor:theme.accent}}/></View></View>
      {playerWindow.map((item,offset) => {
        const mode=reelPageMode(index+offset,index,posts.length,state.kind==="ready",deadline,now);
        if(mode==="poster")return null;
        return <SignedReelPlayer key={item.id + ":" + item.source.expiresAt} reel={item} selected={mode==="play"} signal={activeSignal} videoHeight={reelVideoHeight(viewerHeight ?? Math.min(height,360),fontScale)} authorizationDeadline={deadline} onFailure={fail} onStep={step} selectionKey={selectionKey} onReady={onReady} />;
      })}
      {reel.caption ? <Text style={{ color: theme.foreground, paddingHorizontal:16, fontSize:15, lineHeight:21 }}>{reel.caption}</Text> : null}
      <View style={{flexDirection:stackActions?"column":"row",gap:8,paddingHorizontal:12}}>
        <Pressable accessibilityRole="button" accessibilityLabel={ct("previousReel")} accessibilityState={{disabled:index===0}} disabled={index===0} onPress={()=>step(-1,reel,activeSignal,selectionKey)} style={{flex:stackActions?undefined:1,minWidth:0,paddingHorizontal:8,paddingVertical:6,minHeight:48,borderRadius:24,flexDirection:"row",justifyContent:"center",alignItems:"center",gap:8,backgroundColor:theme.elevatedSurface,opacity:index===0?.45:1}}><Ionicons name="chevron-up" size={20} color={theme.foreground}/><Text style={{color:theme.foreground,fontWeight:"700",minWidth:0,flexShrink:1,textAlign:"center"}}>{ct("previousReel")}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={ct("nextReel")} accessibilityState={{disabled:index>=posts.length-1}} disabled={index>=posts.length-1} onPress={()=>step(1,reel,activeSignal,selectionKey)} style={{flex:stackActions?undefined:1,minWidth:0,paddingHorizontal:8,paddingVertical:6,minHeight:48,borderRadius:24,flexDirection:"row",justifyContent:"center",alignItems:"center",gap:8,backgroundColor:theme.foreground,opacity:index>=posts.length-1?.45:1}}><Text style={{color:theme.background,fontWeight:"700",minWidth:0,flexShrink:1,textAlign:"center"}}>{ct("nextReel")}</Text><Ionicons name="chevron-down" size={20} color={theme.background}/></Pressable>
      </View>
      <View style={{ flexDirection:"row",flexWrap:"wrap",gap:8,paddingHorizontal:12 }}>
        {activeSignal?<CuratedReelEngagement key={JSON.stringify([owner,reel.id,deadline,canWrite])} owner={owner} postId={reel.id} authorId={reel.authorId} expiresAt={Math.min(deadline,reel.source.expiresAt)} signal={activeSignal} canWrite={canWrite}/>:null}
        <Button secondary onPress={shareReel}>{ct("shareReel")}</Button>
        <Button secondary onPress={() => onReport(reel.id)}>{reportText(language,"post")}</Button>
        <Button secondary onPress={() => onHide(reel.id)}>{reelViewerText(language,"hide")}</Button>
        {reel.authorId !== owner ? <><Button secondary onPress={() => onHideCreator(reel.authorId)}>{reelViewerText(language,"hideCreator")}</Button><Button secondary onPress={() => onBlock(reel.authorId)}>{chatSafetyText(language,"block")}</Button></> : null}
      </View>
    </> : <Text accessibilityLiveRegion="polite" style={{ color: theme.muted }}>
      {state.kind === "loading" ? reelViewerText(language,"loading") : state.kind === "unavailable" ? reelViewerText(language,"unavailable") : state.kind === "error" || (state.kind === "ready" && state.deadline <= now) ? ct("verifyPlayback") : reelViewerText(language,requestedReel?"unavailable":"empty")}
    </Text>}
    {shareError?<Text accessibilityRole="alert" style={{color:theme.foreground}}>{ct("shareUnavailable")}</Text>:null}
    <Button onPress={()=>router.push({pathname:"/account/creator-studio",params:{section:"reels"}})}>Open Creator Studio</Button>
    <Button secondary onPress={refresh} disabled={state.kind === "loading"}>{ct("refreshReels")}</Button>
    <Button secondary onPress={onBack}>{reelViewerText(language,"openFeed")}</Button>
  </ScrollView>;
}
