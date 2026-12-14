import { useCallback, useRef, useState } from "react";
import { AppState, Pressable, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useEntryTheme } from "../../src/theme";
import { supabase } from "../../src/lib/supabase";
import { useNetwork } from "../../src/native/network";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../../src/native/featureCopy";
import {
  hoopChatGroupDestination, hoopChatGroupLinksEnabled, readHoopChatGroupLinks,
} from "../../src/native/hoopChatGroupLinks";

type Page = Awaited<ReturnType<typeof readHoopChatGroupLinks>>;
type State = { owner: string; page: Page | null; error: boolean };

export function HoopChatGroupConversations(props: { ownerId: string; query?: string }) {
  return hoopChatGroupLinksEnabled ? <GroupConversations key={props.ownerId} {...props} /> : null;
}

function GroupConversations({ ownerId, query = "" }: { ownerId: string; query?: string }) {
  const theme = useEntryTheme();
  const router = useRouter();
  const { language } = useNativeLanguage();
  const ft = (text: string) => nativeFeatureText(language, text);
  const { offline } = useNetwork();
  const [result, setResult] = useState<State | null>(null);
  const request = useRef<AbortController | null>(null);
  const focused = useRef(false);

  const load = useCallback(async (after: string | null = null) => {
    if (!focused.current || offline || !ownerId) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => controller.abort(), 8000);
    setResult({ owner: ownerId, page: null, error: false });
    try {
      const page = await readHoopChatGroupLinks(supabase, ownerId, after, controller.signal);
      if (request.current === controller && focused.current && !controller.signal.aborted) {
        setResult({ owner: ownerId, page, error: false });
      }
    } catch {
      if (request.current === controller && focused.current) setResult({ owner: ownerId, page: null, error: true });
    } finally {
      clearTimeout(timer);
    }
  }, [offline, ownerId]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    void load();
    const appState = AppState.addEventListener("change", state => {
      if (state === "active") void load();
      else {
        request.current?.abort();
        request.current = null;
        setResult(null);
      }
    });
    return () => {
      focused.current = false;
      request.current?.abort();
      request.current = null;
      setResult(null);
      appState.remove();
    };
  }, [load]));

  if (offline || !ownerId) return null;
  const current = result?.owner === ownerId ? result : null;
  if (!current) return null;
  const search = query.trim().toLocaleLowerCase(language);
  const filtered = current.page?.rows.filter(row => !search || `${row.groupName} ${row.name}`.toLocaleLowerCase(language).includes(search)) ?? [];
  return <View style={{ gap: 5, marginVertical: 8, paddingTop: 10, borderTopWidth: 1, borderColor: theme.border }}>
    <Text accessibilityRole="header" style={{ color: theme.foreground, fontSize: 16, fontWeight: "800" }}>{ft("Group channels")}</Text>
    {current.error ? <Pressable accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }} onPress={() => void load()}>
      <Text style={{ color: theme.accentText }}>{ft("Retry group channels")}</Text>
    </Pressable> : null}
    {filtered.map(row => <Pressable key={row.id} accessibilityRole="link" accessibilityLabel={`${row.groupName}, ${row.name}`}
      onPress={() => { const destination = hoopChatGroupDestination(row.id); if (destination) router.push(destination); }}
      style={({ pressed }) => ({ minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 7, opacity: pressed ? .7 : 1 })}>
      <Ionicons accessible={false} name="people-outline" color={theme.accentText} size={20} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={2} style={{ color: theme.foreground, fontSize: 14, fontWeight: "800" }}># {row.name}</Text>
        <Text numberOfLines={2} style={{ color: theme.muted, fontSize: 12 }}>{row.groupName}</Text>
      </View>
    </Pressable>)}
    {current.page?.next ? <Pressable accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }} onPress={() => void load(current.page?.next)}>
      <Text style={{ color: theme.accentText }}>{ft("More group channels")}</Text>
    </Pressable> : null}
    <Pressable accessibilityRole="link" style={{ minHeight: 44, justifyContent: "center" }} onPress={() => router.push("/hoopgroups")}>
      <Text style={{ color: theme.accentText }}>{ft("Browse HoopGroups")}</Text>
    </Pressable>
  </View>;
}
