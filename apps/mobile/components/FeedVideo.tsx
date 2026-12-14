import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import { VideoView, useVideoPlayer } from "expo-video";

/**
 * Keep the current video source stable while the card gains or loses focus.
 * Replacing it on every viewability change caused a visible black flash and
 * rewound the stream when scrolling between reels.
 */
export function FeedVideo({ uri, enabled, loop, onFailure, height, previewVolume=1, editingOverlay=false }: { editingOverlay?:boolean;previewVolume?:number;height: number; uri: string | null; enabled: boolean; loop: boolean; onFailure: () => void }) {
  const player = useVideoPlayer(null, value => { value.loop = loop; value.muted = loop; });
  const playback = useRef({ enabled, loop, uri });
  useEffect(() => { playback.current = { enabled, loop, uri }; }, [enabled, loop, uri]);

  useEffect(() => {
    let alive = true;
    player.pause();
    if (!uri) return () => { alive = false; };
    void player.replaceAsync(uri).then(() => {
      if (alive && playback.current.enabled && playback.current.loop && AppState.currentState === "active") player.play();
    }).catch(() => { if (alive) onFailure(); });
    return () => { alive = false; player.pause(); };
  }, [uri, player, onFailure]);

  useEffect(() => {
    // expo-video's player is an imperative native object.
    // eslint-disable-next-line react-hooks/immutability -- expo-video player is an imperative native object.
    player.loop = loop;
    // Reels always autoplay silently. Ordinary HoopFeed posts keep native controls.
    // eslint-disable-next-line react-hooks/immutability -- expo-video player is an imperative native object.
    player.muted = loop;
    const synchronize = () => {
      if (enabled && loop && uri && AppState.currentState === "active") player.play();
      else player.pause();
    };
    synchronize();
    const appState = AppState.addEventListener("change", synchronize);
    const status = player.addListener("statusChange", event => {
      if (event.status === "error") onFailure();
    });
    return () => { appState.remove(); status.remove(); player.pause(); };
  }, [enabled, loop, uri, player, onFailure]);

  useEffect(()=>{
    // eslint-disable-next-line react-hooks/immutability -- native player volume.
    player.volume=Number.isFinite(previewVolume)?Math.max(0,Math.min(1,previewVolume)):1;
  },[player,previewVolume]);
  return <VideoView accessibilityLabel={loop ? "HoopFeed Reel" : "HoopFeed video"} player={player} style={{ width: "100%", height }} contentFit="contain" surfaceType={Platform.OS==="android"&&editingOverlay?"textureView":"surfaceView"} nativeControls allowsFullscreen={!editingOverlay} allowsPictureInPicture={false} />;
}
