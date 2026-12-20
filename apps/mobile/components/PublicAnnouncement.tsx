import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import { AppState, Pressable, Text, View } from "react-native";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { releaseNoticeKey, releaseNoticeDismissLabel } from "../src/native/releaseNotice";
import { useFocusEffect } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";
import { createAnnouncementRefreshGate } from "../src/native/announcementRefreshGate";
import { awaitAbortable } from "../src/native/awaitAbortable";
import { ANNOUNCEMENT_REFRESH_MS, publicAnnouncement, type Announcement } from "../../../lib/admin-ops/announcement";
import { RUNTIME_FIELDS, parseRuntimeControls } from "../../../lib/admin-ops/runtime";

export function PublicAnnouncement() {
  const t = useEntryTheme();
  const { language } = useNativeLanguage();
  const direction = nativeDirection(language);
  const [value, setValue] = useState<Announcement | null>(null);
  const [paused, setPaused] = useState(false);
  const [fanPaused, setFanPaused] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const noticeKey = releaseNoticeKey(process.env.EXPO_PUBLIC_HOOPCHECK_RELEASE_ANNOUNCEMENT_REVISION, value?.revision);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  useEffect(() => {
    if (!noticeKey) return;
    let live = true;
    // Only a public release revision is stored, never notice content or account data.
    AsyncStorage.getItem(noticeKey).then(stored => {
      if (live && stored === "1") setDismissed(noticeKey);
    }).catch(() => {}).finally(() => { if (live) setLoadedKey(noticeKey); });
    return () => { live = false; };
  }, [noticeKey]);
  function dismissRelease() {
    if (!noticeKey) return;
    setDismissed(noticeKey);
    void AsyncStorage.setItem(noticeKey, "1").catch(() => {});
  }
  useFocusEffect(useCallback(() => {
    const gate = createAnnouncementRefreshGate(AppState.currentState);
    function clearAnnouncement() { setValue(null); setPaused(false); setFanPaused(false); }
    async function refresh() {
      const controller = gate.begin();
      if (!controller) return;
      const deadline = setTimeout(() => controller.abort(), 10000);
      try {
        const [announcement, runtime] = await awaitAbortable(() => Promise.allSettled([
          supabase.from("hc_public_announcement").select("enabled,title,body,revision").eq("id", 1).eq("enabled", true).abortSignal(controller.signal).maybeSingle(),
          supabase.from("hc_runtime_controls").select(RUNTIME_FIELDS).eq("id",1).abortSignal(controller.signal).maybeSingle(),
        ]), controller.signal, "Announcement refresh cancelled");
        if (gate.current(controller)) {
          setPaused(!controller.signal.aborted && runtime.status === "fulfilled" && !runtime.value.error && parseRuntimeControls(runtime.value.data)?.feed_publication_paused === true);
          setFanPaused(!controller.signal.aborted && runtime.status === "fulfilled" && !runtime.value.error && parseRuntimeControls(runtime.value.data)?.fan_feed_publication_paused === true);
          setValue(announcement.status === "fulfilled" && !announcement.value.error && !controller.signal.aborted ? publicAnnouncement(announcement.value.data) : null);
        }
      } catch { if (gate.current(controller)) clearAnnouncement(); }
      finally { clearTimeout(deadline); gate.finish(controller); }
    }
    const timer = setInterval(() => { if (AppState.currentState === "active") void refresh(); }, ANNOUNCEMENT_REFRESH_MS);
    const listener = AppState.addEventListener("change", state => {
      const transition = gate.transition(state);
      if (transition === "suspend") clearAnnouncement();
      if (transition === "resume") void refresh();
    });
    void refresh();
    return () => { gate.close(); clearInterval(timer); listener.remove(); clearAnnouncement(); };
  }, []));
  return <>{paused && <View accessibilityLiveRegion="polite" style={{borderWidth:1,borderColor:t.border,borderRadius:12,padding:12,gap:4}}><Text style={{color:t.foreground,fontWeight:"700"}}>HoopFeed maintenance</Text><Text style={{color:t.foreground}}>Creation of new posts is temporarily paused. Existing content remains available.</Text></View>}{fanPaused && <View accessibilityLiveRegion="polite" style={{padding:12,borderWidth:1,borderColor:t.border,borderRadius:12}}><Text style={{color:t.foreground,fontWeight:"700"}}>FanFeed maintenance</Text><Text style={{color:t.foreground}}>New FanFeed publications are temporarily paused.</Text></View>}{value && (!noticeKey || (loadedKey === noticeKey && dismissed !== noticeKey)) ? <View style={{direction,borderWidth:1,borderColor:t.border,borderRadius:12,padding:12,gap:4}}>
    <View style={{flexDirection:"row",alignItems:"center"}}>
      <Text accessibilityRole="header" style={{flex:1,color:t.foreground,fontWeight:"700"}}>{value.title}</Text>
      {noticeKey ? <Pressable accessibilityRole="button" accessibilityLabel={releaseNoticeDismissLabel(language)} onPress={dismissRelease} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}>
        <Ionicons name="close" size={20} color={t.foreground} accessible={false}/>
      </Pressable> : null}
    </View>
    <Text style={{color:t.foreground}}>{value.body}</Text>
  </View> : null}</>;
}
