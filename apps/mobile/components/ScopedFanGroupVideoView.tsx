import { guardNativeFileAccess } from "../src/native/reviewRawEffects";
import { AppState, Text, View } from "react-native";
import { File, Paths } from "expo-file-system";
import * as Crypto from "expo-crypto";
import { useIsFocused } from "@react-navigation/native";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { FeedVideo } from "./FeedVideo";
import { useCallback, useEffect, useRef, useState } from "react";
import { getScopedGroupVideo, type ScopedVideoViewProps } from "../../../lib/team-hq/scoped-group-video-read";

const enabled = process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_VIDEO_PLAYBACK_ACCEPTED === "true";

export default function ScopedFanGroupVideoView(props: ScopedVideoViewProps) {
  if (!enabled) return null;
  return <Player key={props.userId+":"+props.groupId+":"+props.submissionId+":"+props.mode} {...props} />;
}

function Player(props: ScopedVideoViewProps) {
  const [uri,setUri]=useState<string|null>(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const pending=useRef<AbortController|null>(null);
  const dispose=useRef<(()=>void)|null>(null);
  const expiry=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const focused = useIsFocused();
  const theme = useEntryTheme();
  const clear=useCallback(()=>{
    clearTimeout(expiry.current);
    pending.current?.abort();
    pending.current=null;
    dispose.current?.();
    dispose.current=null;
    setUri(null);
    setBusy(false);
  },[]);
  const failed=useCallback(()=>{
    clear();
    setMessage("Video could not be played. Try again.");
  },[clear]);

  useEffect(()=>{
    const auth=supabase.auth.onAuthStateChange((event,session)=>{
      if (event==="SIGNED_OUT" || event==="TOKEN_REFRESHED" || session?.user.id && session.user.id!==props.userId) clear();
    });
    const state=AppState.addEventListener("change",next=>{if(next!=="active")clear();});
    if (!focused) clear();
    return ()=>{auth.data.subscription.unsubscribe();state.remove();clear();};
  },[clear,props.userId,focused]);
  async function open() {
    if (pending.current) return;
    const controller=new AbortController();
    pending.current=controller;
    setBusy(true);
    setMessage("");
    const deadline=setTimeout(()=>{
      if (pending.current===controller) failed();
    },60000);
    try {
      const bytes=await getScopedGroupVideo(supabase,process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online",props,controller.signal);
      if (pending.current!==controller||controller.signal.aborted) return;
      const file=guardNativeFileAccess(()=>new File(Paths.cache,"group-video-"+Crypto.randomUUID()+".mp4"));
      dispose.current=()=>{try {if(file.exists)file.delete();} catch {/* Best-effort cache removal. */}};
      try { file.create(); file.write(bytes); }
      catch (error) { dispose.current(); dispose.current=null; throw error; }
      setUri(file.uri);
      expiry.current=setTimeout(clear,120000);
    } catch {
      if (pending.current===controller) setMessage("No video available or access could not be confirmed.");
    } finally {
      clearTimeout(deadline);
      if (pending.current===controller) {pending.current=null;setBusy(false);}
    }
  }
  if (!focused) return null;
  return <View style={{gap:theme.spacing.sm}}>
    {uri?<><FeedVideo uri={uri} enabled={focused} loop={false} height={240} onFailure={failed}/><Button secondary onPress={clear}>Close video</Button></>:
      <Button secondary disabled={busy} onPress={()=>void open()}>{busy?"Loading video…":"Play attached video"}</Button>}
    <Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{message}</Text>
  </View>;
}
