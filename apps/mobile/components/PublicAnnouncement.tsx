import { useCallback, useState } from "react";
import { AppState, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";
import { ANNOUNCEMENT_REFRESH_MS, publicAnnouncement, type Announcement } from "../../../lib/adminAnnouncement";
import { RUNTIME_FIELDS, parseRuntimeControls } from "../../../lib/adminRuntimeControls";

export function PublicAnnouncement() {
  const t = useEntryTheme();
  const [value, setValue] = useState<Announcement | null>(null);
  const [paused, setPaused] = useState(false);
  const [fanPaused, setFanPaused] = useState(false);
  useFocusEffect(useCallback(() => {
    let live = true, generation = 0;
    let pending: AbortController | undefined;
    async function refresh() {
      const current = ++generation;
      pending?.abort();
      const controller = new AbortController(); pending = controller;
      if (AppState.currentState !== "active") { setValue(null); setPaused(false); setFanPaused(false); return; }
      const deadline = setTimeout(() => controller.abort(), 10000);
      try {
        const [announcement, runtime] = await Promise.allSettled([
          supabase.from("hc_public_announcement").select("enabled,title,body,revision").eq("id", 1).eq("enabled", true).abortSignal(controller.signal).maybeSingle(),
          supabase.from("hc_runtime_controls").select(RUNTIME_FIELDS).eq("id",1).abortSignal(controller.signal).maybeSingle(),
        ]);
        if (live && current === generation) {
          setPaused(!controller.signal.aborted && runtime.status === "fulfilled" && !runtime.value.error && parseRuntimeControls(runtime.value.data)?.feed_publication_paused === true);
          setFanPaused(!controller.signal.aborted && runtime.status === "fulfilled" && !runtime.value.error && parseRuntimeControls(runtime.value.data)?.fan_feed_publication_paused === true);
          setValue(announcement.status === "fulfilled" && !announcement.value.error && !controller.signal.aborted ? publicAnnouncement(announcement.value.data) : null);
        }
      } catch { if (live && current === generation) { setValue(null); setPaused(false); setFanPaused(false); } }
      finally { clearTimeout(deadline); }
    }
    const timer = setInterval(() => { if (AppState.currentState === "active") void refresh(); }, ANNOUNCEMENT_REFRESH_MS);
    const listener = AppState.addEventListener("change", () => void refresh());
    void refresh();
    return () => { live = false; generation++; pending?.abort(); clearInterval(timer); listener.remove(); setValue(null); setPaused(false); setFanPaused(false); };
  }, []));
  return <>{paused && <View accessibilityLiveRegion="polite" style={{borderWidth:1,borderColor:t.border,borderRadius:12,padding:12,gap:4}}><Text style={{color:t.foreground,fontWeight:"700"}}>HoopFeed maintenance</Text><Text style={{color:t.foreground}}>New posts, shares and stories are temporarily paused. Existing content remains available.</Text></View>}{fanPaused && <View accessibilityLiveRegion="polite" style={{padding:12,borderWidth:1,borderColor:t.border,borderRadius:12}}><Text style={{color:t.foreground,fontWeight:"700"}}>FanFeed maintenance</Text><Text style={{color:t.foreground}}>New FanFeed publications are temporarily paused.</Text></View>}{value ? <View accessibilityLabel="HoopCheck announcement" style={{borderWidth:1,borderColor:t.border,borderRadius:12,padding:12,gap:4}}><Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"700"}}>{value.title}</Text><Text style={{color:t.foreground}}>{value.body}</Text></View> : null}</>;
}
