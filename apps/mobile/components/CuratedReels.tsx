import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, ScrollView, Text, View } from "react-native";
import { VideoView, useVideoPlayer } from "expo-video";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { nativeCuratedReelsEnabled, readNativeReelCatalog, type CuratedNativeReel } from "../src/native/nativeReelCatalog";
import { eligibleCuratedReels, reelCatalogDeadline } from "../src/native/nativeReelViewer";

type Props = { owner: string; origin: string; hiddenIds: readonly string[]; excludedAuthors: readonly string[];
  onHide: (id: string) => void; onHideCreator: (id: string) => void; onBlock: (id: string) => void; onReport: (id: string) => void; onBack: () => void };
type CatalogState = { kind: "loading" | "unavailable" | "error" } | { kind: "ready"; posts: CuratedNativeReel[]; deadline: number };

/** The only mounted player belongs to the selected signed source. No preloading, cache or full-screen handoff. */
function SignedReelPlayer({ reel, onFailure }: { reel: CuratedNativeReel; onFailure: () => void }) {
  const player = useVideoPlayer({ uri: reel.source.hlsUrl, contentType: "hls", useCaching: false }, p => { p.loop = true; p.muted = true; });
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(true);
  useEffect(() => {
    const status = player.addListener("statusChange", event => { if (event.status === "error") onFailure(); });
    const synchronize = () => {
      if (playing && AppState.currentState === "active" && Date.now() < reel.source.expiresAt - 90_000) player.play();
      else player.pause();
    };
    synchronize();
    const app = AppState.addEventListener("change", synchronize);
    return () => { app.remove(); status.remove(); try { player.pause(); } catch { /* native release may already have completed */ } };
  }, [player, playing, reel.source.expiresAt, onFailure]);
  return <View style={{ gap: 8 }}>
    <VideoView accessibilityLabel="HoopReels signed video" player={player} style={{ width: "100%", height: 340 }} contentFit="contain" nativeControls={false} allowsFullscreen={false} allowsPictureInPicture={false} />
    <View style={{ flexDirection: "row", gap: 8 }}>
      <Button secondary onPress={() => setPlaying(value => !value)}>{playing ? "Pause" : "Play"}</Button>
      <Button secondary onPress={() => {
        // Expo VideoPlayer is an imperative native shared object, not React state.
        // eslint-disable-next-line react-hooks/immutability
        player.muted = !muted;
        setMuted(!muted);
      }}>{muted ? "Turn sound on" : "Mute"}</Button>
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
    // Auth callbacks remain synchronous; signed URLs never enter persistent state.
    const auth = supabase.auth.onAuthStateChange(event => { if (event !== "INITIAL_SESSION") invalidate(); });
    const app = AppState.addEventListener("change", value => { if (value !== "active") invalidate(); });
    const active = () => live && !controller.signal.aborted && AppState.currentState === "active";
    setState({ kind: "loading" });
    void readNativeReelCatalog(supabase, origin, owner, controller.signal, active).then(catalog => {
      if (!active()) return;
      if (!catalog.configured) { setState({ kind: "unavailable" }); return; }
      const now = Date.now(), deadline = reelCatalogDeadline(catalog.posts, now);
      if (deadline <= now) { invalidate(); return; }
      setState({ kind: "ready", posts: catalog.posts, deadline });
      expiry = setTimeout(invalidate, deadline - now);
    }).catch(() => { if (active()) invalidate(); });
    return () => { live = false; controller.abort(); clearTimeout(expiry); auth.data.subscription.unsubscribe(); app.remove(); };
  }, [owner, origin, revision]);

  const now = Date.now();
  const posts = state.kind === "ready" && state.deadline > now && AppState.currentState === "active" ? eligibleCuratedReels(state.posts, hiddenIds, excludedAuthors, now) : [];
  const index = Math.max(0, posts.findIndex(post => post.id === selected));
  const reel = posts[index];
  return <ScrollView testID="hoopreels-curated-viewer" style={{ flex: 1, backgroundColor: theme.surface }} contentContainerStyle={{ padding: 16, gap: 12 }}>
    <Text style={{ color: theme.foreground, fontWeight: "700", fontSize: 20 }}>HoopReels</Text>
    {reel ? <>
      <Text style={{ color: theme.muted }}>{index + 1} of {posts.length}</Text>
      <SignedReelPlayer key={reel.id + ":" + reel.source.expiresAt} reel={reel} onFailure={fail} />
      {reel.caption ? <Text style={{ color: theme.foreground }}>{reel.caption}</Text> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button secondary disabled={index === 0} onPress={() => setSelected(posts[index - 1]?.id ?? null)}>Previous</Button>
        <Button secondary disabled={index >= posts.length - 1} onPress={() => setSelected(posts[index + 1]?.id ?? null)}>Next</Button>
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
