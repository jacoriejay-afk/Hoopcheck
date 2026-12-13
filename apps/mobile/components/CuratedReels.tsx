import { firstPartyJsonFetch } from "../src/native/firstPartyJsonFetch";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { VideoView, useVideoPlayer } from "expo-video";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "../src/primitives";
import { LinearGradient } from "expo-linear-gradient";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { nativeCuratedReelsEnabled, readNativeReelCatalog, type CuratedNativeReel } from "../src/native/nativeReelCatalog";
import { eligibleCuratedReels, reelCatalogDeadline, shouldPlaySignedReel, shouldRenewReelCatalog } from "../src/native/nativeReelViewer";

type Props = { owner: string; origin: string; hiddenIds: readonly string[]; excludedAuthors: readonly string[];
  onHide: (id: string) => void; onHideCreator: (id: string) => void; onBlock: (id: string) => void; onReport: (id: string) => void; onBack: () => void };
type CatalogState = { kind: "loading" | "unavailable" | "error" } | { kind: "ready"; posts: CuratedNativeReel[]; deadline: number };

/** The only mounted player belongs to the selected signed source. No preloading, cache or full-screen handoff. */
function SignedReelPlayer({ reel, onFailure }: { reel: CuratedNativeReel; onFailure: () => void }) {
  const player = useVideoPlayer({ uri: reel.source.hlsUrl, contentType: "hls", useCaching: false }, p => { p.loop = true; p.muted = true; });
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(true);
  const [playbackStatus, setPlaybackStatus] = useState<string>("loading");
  const theme = useEntryTheme();
  const { height } = useWindowDimensions();
  const videoHeight = Math.max(200, Math.min(900, Math.round(height * .70)));
  useEffect(() => {
    const observe = (value: string) => {
      setPlaybackStatus(value);
      if (value === "error") onFailure();
    };
    const status = player.addListener("statusChange", event => observe(event.status));
    observe(player.status);
    const synchronize = () => {
      if (shouldPlaySignedReel(playing, AppState.currentState, reel.source.expiresAt, Date.now())) player.play();
      else player.pause();
    };
    synchronize();
    const app = AppState.addEventListener("change", synchronize);
    return () => { app.remove(); status.remove(); try { player.pause(); } catch { /* native release may already have completed */ } };
  }, [player, playing, reel.source.expiresAt, onFailure]);
  return <View style={{ gap: 10 }}>
    <View style={{ overflow: "hidden", backgroundColor: "#0A0A0A" }}>
      <VideoView accessibilityLabel="HoopReels signed video" player={player} style={{ width: "100%", height: videoHeight }} contentFit="contain" nativeControls={false} allowsFullscreen={false} allowsPictureInPicture={false} />
      {playbackStatus === "loading" || playbackStatus === "idle" ? <View pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: "absolute", left: 0, right: 0, bottom: 20, alignItems: "center", gap: 6 }}><ActivityIndicator color="#F7F7F5" /><Text style={{color:"#F7F7F5", backgroundColor:"#171717", paddingHorizontal:10, paddingVertical:5, borderRadius:8}}>Loading video…</Text></View> : null}
    </View>
    <Text accessibilityLiveRegion="polite" style={{ color: theme.muted, fontSize: 12 }}>{!playing ? "Paused" : playbackStatus === "readyToPlay" ? "Ready to play" : "Preparing playback"}</Text>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, padding:5, borderWidth:1,borderColor:theme.glassBorder,borderRadius:22,backgroundColor:theme.surface,overflow:"hidden" }}>
      <LinearGradient pointerEvents="none" colors={theme.dark?["#353535","#191919","#342117"]:["#FFFFFF","#F5F5F2","#FFEEE3"]} start={{x:0,y:0}} end={{x:1,y:1}} style={{position:"absolute",top:0,bottom:0,left:0,right:0}}/>
      <Pressable accessibilityRole="button" accessibilityLabel={playing?"Pause Reel":"Play Reel"} onPress={() => setPlaying(value => !value)} style={{flex:1,minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8,borderRadius:22,backgroundColor:theme.elevatedSurface}}><Ionicons name={playing?"pause":"play"} size={20} color={theme.foreground}/><Text style={{color:theme.foreground,fontWeight:"700"}}>{playing?"Pause":"Play"}</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={muted?"Turn sound on":"Mute Reel"} style={{flex:1,minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8,borderRadius:22,backgroundColor:theme.elevatedSurface}} onPress={() => {
        // Expo VideoPlayer is an imperative native shared object, not React state.
        // eslint-disable-next-line react-hooks/immutability
        player.muted = !muted;
        setMuted(!muted);
      }}><Ionicons name={muted?"volume-mute-outline":"volume-high-outline"} size={20} color={theme.foreground}/><Text style={{color:theme.foreground,fontWeight:"700"}}>{muted?"Sound on":"Mute"}</Text></Pressable>
    </View>
  </View>;
}

/** Mount only inside a foreground, verified, entitled owner scope in FeedScreen. */
export function CuratedReels({ owner, origin, hiddenIds, excludedAuthors, onHide, onHideCreator, onBlock, onReport, onBack }: Props) {
  const theme = useEntryTheme();
  const [state, setState] = useState<CatalogState>({ kind: "loading" });
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const currentController = useRef<AbortController | null>(null);
  const refresh = useCallback(() => {
    currentController.current?.abort();
    setState({ kind: "loading" }); setSelected(null); setRevision(value => value + 1);
  }, []);
  const fail = useCallback(() => {
    currentController.current?.abort();
    setState({ kind: "error" }); setSelected(null);
  }, []);

  useEffect(() => {
    if (!nativeCuratedReelsEnabled) { setState({ kind: "unavailable" }); return; }
    let live = true;
    const controller = new AbortController();
    currentController.current = controller;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    const invalidate = () => {
      controller.abort(); clearTimeout(expiry);
      if (live) { setSelected(null); setState({ kind: "error" }); }
    };
    // Discard signed sources before reauthorization. Keep only the selected ID,
    // never the expired playback URL; a fresh catalog must independently allow it.
    const renew = (reason: "deadline" | "token-refresh") => {
      if (!shouldRenewReelCatalog(reason, live, controller.signal.aborted, AppState.currentState)) return;
      controller.abort(); clearTimeout(expiry);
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
    const app = AppState.addEventListener("change", value => { if (value !== "active") invalidate(); });
    const active = () => live && !controller.signal.aborted && AppState.currentState === "active";
    setState({ kind: "loading" });
    void readNativeReelCatalog(supabase, origin, owner, controller.signal, active, firstPartyJsonFetch).then(catalog => {
      if (!active()) return;
      if (!catalog.configured) { setState({ kind: "unavailable" }); return; }
      const now = Date.now(), deadline = reelCatalogDeadline(catalog.posts, now);
      if (deadline <= now) { invalidate(); return; }
      setState({ kind: "ready", posts: catalog.posts, deadline });
      expiry = setTimeout(() => renew("deadline"), deadline - now);
    }).catch(() => { if (active()) invalidate(); });
    return () => { live = false; controller.abort(); clearTimeout(expiry); auth.data.subscription.unsubscribe(); app.remove(); };
  }, [owner, origin, revision]);

  const now = Date.now();
  const posts = state.kind === "ready" && state.deadline > now && AppState.currentState === "active" ? eligibleCuratedReels(state.posts, hiddenIds, excludedAuthors, now) : [];
  const index = Math.max(0, posts.findIndex(post => post.id === selected));
  const reel = posts[index];
  return <ScrollView testID="hoopreels-curated-viewer" style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={{ paddingHorizontal: 0, paddingBottom: 24, gap: 8 }}>
    {reel ? <>
      <View style={{flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:16}}><Text accessibilityLiveRegion="polite" style={{ color: theme.muted, fontWeight:"700" }}>{index + 1} of {posts.length}</Text><View accessible={false} style={{flex:1,height:4,borderRadius:4,backgroundColor:theme.chip,overflow:"hidden"}}><View style={{width:`${((index+1)/posts.length)*100}%`,height:4,backgroundColor:theme.accent}}/></View></View>
      <SignedReelPlayer key={reel.id + ":" + reel.source.expiresAt} reel={reel} onFailure={fail} />
      {reel.caption ? <Text style={{ color: theme.foreground, paddingHorizontal:16, fontSize:15, lineHeight:21 }}>{reel.caption}</Text> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous Reel" accessibilityState={{disabled:index===0}} disabled={index===0} onPress={()=>setSelected(posts[index-1]?.id??null)} style={{flex:1,minHeight:48,borderRadius:24,flexDirection:"row",justifyContent:"center",alignItems:"center",gap:8,backgroundColor:theme.elevatedSurface,opacity:index===0?.45:1}}><Ionicons name="chevron-up" size={20} color={theme.foreground}/><Text style={{color:theme.foreground,fontWeight:"700"}}>Previous</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Next Reel" accessibilityState={{disabled:index>=posts.length-1}} disabled={index>=posts.length-1} onPress={()=>setSelected(posts[index+1]?.id??null)} style={{flex:1,minHeight:48,borderRadius:24,flexDirection:"row",justifyContent:"center",alignItems:"center",gap:8,backgroundColor:theme.foreground,opacity:index>=posts.length-1?.45:1}}><Text style={{color:theme.background,fontWeight:"700"}}>Next</Text><Ionicons name="chevron-down" size={20} color={theme.background}/></Pressable>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button secondary onPress={() => onReport(reel.id)}>Report</Button>
        <Button secondary onPress={() => onHide(reel.id)}>Hide Reel</Button>
        {reel.authorId !== owner ? <><Button secondary onPress={() => onHideCreator(reel.authorId)}>Hide creator</Button><Button secondary onPress={() => onBlock(reel.authorId)}>Block account</Button></> : null}
      </View>
    </> : <Text accessibilityLiveRegion="polite" style={{ color: theme.muted }}>
      {state.kind === "loading" ? "Checking approved Reels…" : state.kind === "unavailable" ? "HoopReels is not available yet." : state.kind === "error" || (state.kind === "ready" && state.deadline <= now) ? "Playback access needs to be verified again." : "No approved Reels are available."}
    </Text>}
    <Button secondary onPress={refresh} disabled={state.kind === "loading"}>Refresh Reels</Button>
    <Button secondary onPress={onBack}>Back to HoopFeed</Button>
  </ScrollView>;
}
