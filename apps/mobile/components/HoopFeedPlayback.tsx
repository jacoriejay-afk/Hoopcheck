import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { ActivityIndicator, AppState, Modal, Platform, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { createVideoPlayer, VideoView, type VideoPlayer } from "expo-video";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { createHoopCamPreviewLifetime } from "../src/native/hoopCamPreviewLifetime";
import { useEntryTheme } from "../src/theme";
import { BrandMark } from "./BrandLockup";
import {feedTrackAspectRatio} from "../src/native/feedPlaybackPolicy";

type Presentation = "inline" | "opening" | "fullscreen" | "closing";
type Playback = { time: number; duration: number; ready: boolean; ended: boolean };
const initialPlayback: Playback = { time: 0, duration: 0, ready: false, ended: false };
const feedPlayerLifetime = createHoopCamPreviewLifetime();
const white = "#F7F7F5";

function seconds(value: number) {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function clock(value: number) {
  const total = Math.floor(seconds(value));
  const minutes = Math.floor(total / 60);
  return minutes + ":" + String(total % 60).padStart(2, "0");
}

function PlaybackButton({ icon, label, onPress, disabled = false }: {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
    onPress={onPress} style={[styles.button, disabled && styles.disabled]}>
    <Ionicons accessible={false} name={icon} size={21} color={white} />
  </Pressable>;
}

export function HoopFeedPlayback({ uri, height, autoplay, loop, onFailure, onAspectRatio }: {
  uri: string;
  height: number;
  autoplay: boolean;
  loop: boolean;
  onFailure: () => void;
  onAspectRatio?:(ratio:number)=>void;
}) {
  const theme = useEntryTheme();
  const { language } = useNativeLanguage();
  const label = (value: string) => nativeFeatureText(language, value);
  const [presentation, setPresentation] = useState<Presentation>("inline");
  const [player, setPlayer] = useState<VideoPlayer | null>(null);
  const [snapshot, setSnapshot] = useState(initialPlayback);
  const [requested, setRequested] = useState<boolean | null>(null);
  const [muted, setMuted] = useState(autoplay);
  const [fill, setFill] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const [trackWidth, setTrackWidth] = useState(0);
  const current = useRef<VideoPlayer | null>(null);
  const failure = useRef(onFailure);
  useEffect(() => { failure.current = onFailure; }, [onFailure]);
  const aspectCallback=useRef(onAspectRatio);
  useEffect(()=>{aspectCallback.current=onAspectRatio;},[onAspectRatio]);

  useEffect(() => {
    let active = true;
    let failed = false;
    let pause: (() => void) | undefined;
    const fail = () => {
      if (!active || failed) return;
      failed = true;
      failure.current();
    };
    const app = AppState.addEventListener("change", state => {
      if (state !== "active" && current.current) pause?.();
      setForeground(state === "active");
    });
    const lease = feedPlayerLifetime.run(uri, async detached => {
      if (!active) return;
      const native = createVideoPlayer(null);
      const remove: (() => void)[] = [];
      pause = () => {
        try { native.pause(); } catch { /* The native view may already be detaching. */ }
      };
      let aspectReported=false;
      const reportAspect=(tracks:Parameters<typeof feedTrackAspectRatio>[0])=>{
        if(!active||failed||aspectReported||!aspectCallback.current)return;
        const ratio=feedTrackAspectRatio(tracks);
        if(ratio===undefined)return;
        aspectReported=true;
        aspectCallback.current(ratio);
      };
      const report = (event?: { currentTime: number }) => {
        if (!active || failed) return;
        try {
          const time = seconds(event?.currentTime ?? native.currentTime);
          const duration = seconds(native.duration);
          const ready = native.status === "readyToPlay";
          setSnapshot(previous => ({ ...previous, time: previous.ended ? duration : time, duration, ready }));
        } catch { fail(); }
      };
      try {
        native.muted = true;
        native.audioMixingMode = "mixWithOthers";
        native.showNowPlayingNotification = false;
        native.timeUpdateEventInterval = 0.25;
        // Metadata from the existing signed player only. No second decoder,
        // asset request or thumbnail generation; ambiguous rotations remain
        // in contain mode rather than cropping or inventing dimensions.
        const sourceLoad=native.addListener("sourceLoad",event=>reportAspect(event.availableVideoTracks));
        remove.push(()=>sourceLoad.remove());
        const trackChange=native.addListener("videoTrackChange",event=>{if(event.videoTrack)reportAspect([event.videoTrack]);});
        remove.push(()=>trackChange.remove());
        const time = native.addListener("timeUpdate", report);
        remove.push(() => time.remove());
        const status = native.addListener("statusChange", event => {
          if (event.status === "error") fail();
          else report();
        });
        remove.push(() => status.remove());
        const end = native.addListener("playToEnd", () => {
          if (!active || failed || native.loop) return;
          setRequested(false);
          setSnapshot(previous => ({ ...previous, time: previous.duration, ended: true }));
        });
        remove.push(() => end.remove());
        await native.replaceAsync({ uri, useCaching: false });
        if (active && !failed) {
          current.current = native;
          setPlayer(native);
          try{if(native.videoTrack)reportAspect([native.videoTrack]);else reportAspect(native.availableVideoTracks);}catch{/* Optional layout metadata must never interrupt playback. */}
          report();
        }
      } catch { fail(); }
      finally {
        // Release after both source replacement and view removal. A signed URL
        // can be revoked while a modal is opening or a source is still loading.
        await detached;
        for (const unsubscribe of remove) {
          try { unsubscribe(); } catch { /* The native emitter is already gone. */ }
        }
        pause?.();
        try { native.release(); } catch { /* The native player is already gone. */ }
      }
    });
    void lease.result.catch(fail);
    return () => {
      active = false;
      app.remove();
      if (current.current) pause?.();
      current.current = null;
      lease.detach();
    };
  }, [uri]);

  const wantsPlayback = requested ?? autoplay;
  const attached = presentation === "inline" || presentation === "fullscreen";
  useEffect(() => {
    const native = current.current;
    if (!native || native !== player) return;
    try {
      native.loop = loop;
      native.muted = muted;
      if (attached && foreground && AppState.currentState === "active" && snapshot.ready && wantsPlayback && !snapshot.ended) native.play();
      else native.pause();
    } catch { failure.current(); }
  }, [player, attached, foreground, loop, muted, snapshot.ready, snapshot.ended, wantsPlayback]);

  const restoreInline = useCallback(() => {
    setPresentation(value => value === "closing" ? "inline" : value);
  }, []);
  useEffect(() => {
    if (presentation !== "closing" || Platform.OS === "ios") return;
    const frame = requestAnimationFrame(restoreInline);
    return () => cancelAnimationFrame(frame);
  }, [presentation, restoreInline]);

  function closeFullscreen() {
    setRequested(false);
    setPresentation(value => value === "opening" || value === "fullscreen" ? "closing" : value);
  }

  function seek(target: number) {
    const native = current.current;
    if (!native || !foreground || !snapshot.ready || snapshot.duration <= 0) return;
    const time = Math.max(0, Math.min(snapshot.duration, target));
    try {
      native.currentTime = time;
      setSnapshot(previous => ({ ...previous, time, ended: false }));
    } catch { failure.current(); }
  }

  function togglePlayback() {
    if (snapshot.ended) {
      seek(0);
      setRequested(true);
    } else {
      setRequested(!wantsPlayback);
    }
  }

  function seekFromTap(event: GestureResponderEvent) {
    if (trackWidth <= 0) return;
    seek(event.nativeEvent.locationX / trackWidth * snapshot.duration);
  }

  const fullscreen = presentation === "fullscreen";
  const progress = snapshot.duration > 0 ? Math.min(1, snapshot.time / snapshot.duration) : 0;
  const playIcon = snapshot.ended ? "refresh" : wantsPlayback ? "pause" : "play";
  const playLabel = snapshot.ended ? "Replay video" : wantsPlayback ? "Pause video" : "Play video";

  const surface = player ? <VideoView player={player} accessibilityLabel="HoopFeed video"
    style={StyleSheet.absoluteFill} contentFit={fullscreen && fill ? "cover" : "contain"}
    surfaceType={Platform.OS === "android" ? "textureView" : undefined}
    nativeControls={false} allowsFullscreen={false} allowsPictureInPicture={false} /> : null;
  const loading = !snapshot.ready ? <View pointerEvents="none" style={styles.center}>
    <ActivityIndicator color={theme.accent} accessibilityLabel={label("Loading video")} />
  </View> : null;
  const controls = <View style={styles.controls}>
    <PlaybackButton icon={playIcon} label={label(playLabel)} onPress={togglePlayback} disabled={!snapshot.ready} />
    <View style={styles.timeline}>
      <Pressable accessibilityRole="adjustable" accessibilityLabel={label("Video progress")}
        accessibilityValue={{ min: 0, max: Math.ceil(snapshot.duration), now: Math.min(Math.floor(snapshot.time), Math.ceil(snapshot.duration)), text: clock(snapshot.time) + " / " + clock(snapshot.duration) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={event => seek(snapshot.time + (event.nativeEvent.actionName === "increment" ? 10 : -10))}
        onLayout={event => setTrackWidth(event.nativeEvent.layout.width)} onPress={seekFromTap}
        disabled={!snapshot.ready || snapshot.duration <= 0} style={styles.seekTarget}>
        <View pointerEvents="none" style={styles.track}>
          <View style={[styles.progress, { backgroundColor: theme.accent, width: progress * trackWidth }]} />
        </View>
      </Pressable>
      <Text accessible={false} style={styles.time}>{clock(snapshot.time)} / {clock(snapshot.duration)}</Text>
    </View>
    <PlaybackButton icon={muted ? "volume-mute" : "volume-high"} label={label(muted ? "Unmute video" : "Mute video")}
      onPress={() => setMuted(value => !value)} />
    {fullscreen
      ? <PlaybackButton icon={fill ? "contract-outline" : "expand-outline"} label={label(fill ? "Fit video to screen" : "Fill screen with video")}
          onPress={() => setFill(value => !value)} />
      : <PlaybackButton icon="expand-outline" label={label("Open video full screen")}
          onPress={() => setPresentation("opening")} disabled={!snapshot.ready} />}
  </View>;

  return <>
    <View style={[styles.canvas, { height }]}>
      {presentation === "inline" ? <>{surface}{loading}<View style={styles.inlineControls}>{controls}</View></> : null}
    </View>
    <Modal visible={presentation === "opening" || fullscreen} presentationStyle="fullScreen" animationType="none"
      onRequestClose={closeFullscreen} onDismiss={restoreInline}
      onShow={() => setPresentation(value => value === "opening" ? "fullscreen" : value)}>
      <View style={styles.fullscreen} accessibilityViewIsModal testID="hoopfeed-fullscreen-video">
        {fullscreen ? surface : null}
        {loading}
        <StatusBar hidden />
        <SafeAreaView style={styles.fullscreenControls} pointerEvents="box-none">
          <View style={styles.header}>
            <BrandMark size={28} ink={white} />
            <PlaybackButton icon="close-outline" label={label("Close full-screen video")} onPress={closeFullscreen} />
          </View>
          {fullscreen ? controls : null}
        </SafeAreaView>
      </View>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  canvas: { width: "100%", backgroundColor: "#090909" },
  fullscreen: { flex: 1, backgroundColor: "#090909" },
  center: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  inlineControls: { position: "absolute", bottom: 8, left: 8, right: 8 },
  fullscreenControls: { ...StyleSheet.absoluteFillObject, paddingHorizontal: 12, paddingVertical: 8, justifyContent: "space-between" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  controls: { flexDirection: "row", gap: 4, alignItems: "center", backgroundColor: "rgba(15,15,17,0.92)", borderRadius: 18, paddingHorizontal: 4 },
  button: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(24,24,27,0.88)", borderRadius: 22 },
  disabled: { opacity: 0.5 },
  timeline: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: "center" },
  seekTarget: { minHeight: 44, justifyContent: "center" },
  track: { height: 3, borderRadius: 2, overflow: "hidden", backgroundColor: "#57575D" },
  progress: { height: 3, borderRadius: 2 },
  time: { color: white, position: "absolute", right: 2, bottom: 1, fontSize: 10, fontVariant: ["tabular-nums"] },
});
