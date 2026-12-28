import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import { VideoView, useVideoPlayer, type VideoPlayer } from "expo-video";
import { HoopFeedPlayback } from "./HoopFeedPlayback";

/** expo-video exposes native player configuration via imperative setters. */
function configureFeedPlayback(player:VideoPlayer,loop:boolean,autoplay:boolean) {
  const shouldAutoPlay=loop||autoplay;
  player.loop=loop;
  player.muted = shouldAutoPlay;
  if(autoplay){
    player.audioMixingMode = "mixWithOthers";
    player.showNowPlayingNotification = false;
  }
}

/**
 * Keep the current video source stable while the card gains or loses focus.
 * Replacing it on every viewability change caused a visible black flash and
 * rewound the stream when scrolling between reels.
 */
type FeedVideoProps = { editingOverlay?:boolean;previewVolume?:number;height: number; uri: string | null; enabled: boolean; loop: boolean; autoplay?: boolean; onFailure: () => void; hoopFeedPlayer?: boolean; onAspectRatio?:(ratio:number)=>void };

export function FeedVideo(props: FeedVideoProps) {
  if (props.hoopFeedPlayer) {
    return props.uri && props.enabled ? <HoopFeedPlayback key={props.uri} uri={props.uri} height={props.height}
      autoplay={props.loop || props.autoplay === true} loop={props.loop} onAspectRatio={props.onAspectRatio} onFailure={props.onFailure} /> : null;
  }
  return <PreviewVideo {...props} />;
}

function PreviewVideo({ uri, enabled, loop, autoplay = false, onFailure, height, previewVolume=1, editingOverlay=false }: FeedVideoProps) {
  const player = useVideoPlayer(null, value => configureFeedPlayback(value,loop,autoplay));
  const readyUri = useRef<string | null>(null);
  // Callback identity can change on an otherwise identical parent render.
  // Keep the native source and listeners attached while delivering to the latest callback.
  const failure = useRef(onFailure);
  useEffect(() => { failure.current = onFailure; }, [onFailure]);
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
    }).catch(() => { if (alive && playback.current.uri===uri) failure.current(); });
    return () => { alive = false; player.pause(); };
  }, [uri, player]);

  // eslint-disable-next-line react-hooks/immutability -- Expo Video exposes playback options through imperative native setters.
  useEffect(() => { configureFeedPlayback(player,loop,autoplay); },[player,loop,autoplay]);

  useEffect(() => {
    const synchronize = () => {
      if (enabled && shouldAutoPlay && uri && readyUri.current===uri && AppState.currentState === "active") player.play();
      else player.pause();
    };
    synchronize();
    const appState = AppState.addEventListener("change", synchronize);
    const status = player.addListener("statusChange", event => {
      if (event.status === "error" && playback.current.uri===uri) failure.current();
    });
    return () => { appState.remove(); status.remove(); player.pause(); };
  }, [enabled, shouldAutoPlay, uri, player]);

  useEffect(()=>{
    // eslint-disable-next-line react-hooks/immutability -- native player volume.
    player.volume=Number.isFinite(previewVolume)?Math.max(0,Math.min(1,previewVolume)):1;
  },[player,previewVolume]);
  return <VideoView accessibilityLabel={loop ? "HoopFeed Reel" : "HoopFeed video"} player={player} style={{ width: "100%", height }} contentFit="contain" surfaceType={Platform.OS==="android"&&editingOverlay?"textureView":"surfaceView"} nativeControls allowsFullscreen={!editingOverlay} allowsPictureInPicture={false} />;
}
