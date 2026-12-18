import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import { VideoView, useVideoPlayer } from "expo-video";

/**
 * Keep the current video source stable while the card gains or loses focus.
 * Replacing it on every viewability change caused a visible black flash and
 * rewound the stream when scrolling between reels.
 */
export function FeedVideo({ uri, enabled, loop, autoplay = false, onFailure, height, previewVolume=1, editingOverlay=false }: { editingOverlay?:boolean;previewVolume?:number;height: number; uri: string | null; enabled: boolean; loop: boolean; autoplay?: boolean; onFailure: () => void }) {
  const player = useVideoPlayer(null, value => { value.loop = loop; value.muted = loop || autoplay; });
  const readyUri = useRef<string | null>(null);
  const shouldAutoPlay = loop || autoplay;
  const playback = useRef({ enabled, shouldAutoPlay, uri });
  useEffect(() => { playback.current = { enabled, shouldAutoPlay, uri }; }, [enabled, shouldAutoPlay, uri]);

  useEffect(() => {
    let alive = true;
    readyUri.current = null;
    player.pause();
    if (!uri) return () => { alive = false; };
    // Signed media is revocable; never persist the grant or video bytes.
    void player.replaceAsync({uri,useCaching:false}).then(() => {
      if(!alive||playback.current.uri!==uri)return;
      readyUri.current=uri;
      if (playback.current.enabled && playback.current.shouldAutoPlay && AppState.currentState === "active") player.play();
    }).catch(() => { if (alive) onFailure(); });
    return () => { alive = false; player.pause(); };
  }, [uri, player, onFailure]);

  useEffect(() => {
    // expo-video's player is an imperative native object.
    // eslint-disable-next-line react-hooks/immutability -- expo-video player is an imperative native object.
    player.loop = loop;
    // Start autoplay muted; playback, audio and fullscreen remain controllable.
    // eslint-disable-next-line react-hooks/immutability -- expo-video player is an imperative native object.
    player.muted = shouldAutoPlay;
    if(autoplay){
      // eslint-disable-next-line react-hooks/immutability -- Native player configuration.
      player.audioMixingMode = "mixWithOthers";
      // eslint-disable-next-line react-hooks/immutability -- Native player configuration.
      player.showNowPlayingNotification = false;
    }
    const synchronize = () => {
      if (enabled && shouldAutoPlay && uri && readyUri.current===uri && AppState.currentState === "active") player.play();
      else player.pause();
    };
    synchronize();
    const appState = AppState.addEventListener("change", synchronize);
    const status = player.addListener("statusChange", event => {
      if (event.status === "error") onFailure();
    });
    return () => { appState.remove(); status.remove(); player.pause(); };
  }, [enabled, loop, autoplay, shouldAutoPlay, uri, player, onFailure]);

  useEffect(()=>{
    // eslint-disable-next-line react-hooks/immutability -- native player volume.
    player.volume=Number.isFinite(previewVolume)?Math.max(0,Math.min(1,previewVolume)):1;
  },[player,previewVolume]);
  return <VideoView accessibilityLabel={loop ? "HoopFeed Reel" : "HoopFeed video"} player={player} style={{ width: "100%", height }} contentFit="contain" surfaceType={Platform.OS==="android"&&editingOverlay?"textureView":"surfaceView"} nativeControls allowsFullscreen={!editingOverlay} allowsPictureInPicture={false} />;
}
