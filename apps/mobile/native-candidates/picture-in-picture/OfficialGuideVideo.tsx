import { useEffect, useRef, useState } from "react";
import { AppState, Platform, Pressable, Text, View } from "react-native";
import { VideoView, useVideoPlayer, isPictureInPictureSupported, type VideoPlayer } from "expo-video";
import { officialCatalog, reviewedOfficialAsset } from "./officialVideoPolicy";
import { officialPipPlaybackAllowed, officialPipBackgroundAllowed } from "./pipLifecycle";

// Unmounted on session change, sign-out, opt-out or navigation away. The host
// must pass an authenticated unlocked session and use a session-specific key.
// No app route or config plugin enables this candidate.
export function OfficialGuideVideo({ videoId, activeSession }: {videoId: string; activeSession: boolean}) {
  const enabled = process.env.EXPO_PUBLIC_HOOPCHECK_OFFICIAL_VIDEO_PIP_ENABLED === "true";
  const supported = (Platform.OS === "ios" || Platform.OS === "android") && isPictureInPictureSupported();
  const asset = reviewedOfficialAsset(officialCatalog, videoId, enabled, activeSession, supported);
  if (asset === null) return <Text>Picture-in-picture is unavailable for this video.</Text>;
  return <ApprovedVideo key={asset} asset={asset} />;
}
// Expo's native player is an imperative external object, not React state.
function setBackgroundPlayback(player: VideoPlayer, enabled: boolean) {
  player.staysActiveInBackground = enabled;
}
function ApprovedVideo({asset}: {asset:number}) {
  const player = useVideoPlayer(asset, value => { value.loop = false; value.staysActiveInBackground = false; });
  const view = useRef<VideoView>(null);
  const permitted = useRef(false);
  const floating = useRef(false);
  const busy = useRef(false);
  const generation = useRef(0);
  const [message,setMessage] = useState("");
  const [starting,setStarting] = useState(false);
  useEffect(() => {
    generation.current += 1;
    permitted.current = true;
    const nativeView = view.current;
    const pauseOutside = () => {
      if (!officialPipPlaybackAllowed(permitted.current, AppState.currentState === "active", floating.current)) player.pause();
    };
    const subscription = AppState.addEventListener("change",pauseOutside);
    return () => {
      permitted.current = false;
      generation.current += 1;
      floating.current = false;
      busy.current = false;
      // Independently attempt both operations even if Expo already released the player.
      try { setBackgroundPlayback(player, false); } catch { /* player disposed */ }
      try { player.pause(); } catch { /* player disposed */ }
      // No private media can be displayed even if a system close is delayed.
      if (nativeView) void nativeView.stopPictureInPicture().catch(()=>{});
      subscription.remove();
    };
  },[player]);
  const start = async () => {
    const nativeView = view.current;
    if (!permitted.current || !nativeView || busy.current || floating.current || AppState.currentState !== "active") return;
    const attempt = generation.current;
    const current = () => permitted.current && generation.current === attempt;
    busy.current = true; setStarting(true); setMessage("");
    try {
      // Do not grant background playback while native PiP is still starting.
      await nativeView.startPictureInPicture();
      if (!current()) {
        try { player.pause(); } catch { /* player disposed */ }
        await nativeView.stopPictureInPicture().catch(()=>{});
      }
    } catch {
      if (current()) {
        floating.current = false;
        setBackgroundPlayback(player, false);
        player.pause();
        setMessage("Picture-in-picture could not start on this device.");
      }
    } finally {
      if (current()) { busy.current = false; setStarting(false); }
    }
  };
  const stopped = () => {
    floating.current = false;
    if (!permitted.current) return;
    setBackgroundPlayback(player, false);
    if (AppState.currentState !== "active") player.pause();
  };
  return <View>
    <VideoView ref={view} player={player} style={{width:"100%",height:220}} nativeControls
      allowsPictureInPicture startsPictureInPictureAutomatically={false}
      onPictureInPictureStart={() => {
        if (!permitted.current) { player.pause(); void view.current?.stopPictureInPicture().catch(()=>{}); return; }
        floating.current = true;
        setBackgroundPlayback(player, officialPipBackgroundAllowed(permitted.current, floating.current));
      }} onPictureInPictureStop={stopped} />
    <Pressable accessibilityRole="button" accessibilityLabel="Open official video in picture-in-picture" disabled={starting} onPress={()=>void start()} style={{minHeight:44,padding:12}}>
      <Text>Picture-in-picture</Text>
    </Pressable>
    {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
  </View>;
}
