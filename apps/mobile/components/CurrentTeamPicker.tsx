import { useEffect, useState } from "react";
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { initialWindowMetrics, SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AppText as Text } from "./AppText";
import { NativePageHeader } from "./NativePageHeader";
import { Button } from "../src/primitives";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";
import { cleanDirectorySearch, searchDirectory, type SearchRow } from "../src/native/directorySearch";

type TeamKind = "teams" | "women";
type TeamResult = { row: SearchRow; kind: TeamKind };
type Result = { input: string; filter: TeamKind | "all"; rows: TeamResult[]; failed: boolean };

export function CurrentTeamPicker({ disabled, offline, currentTeam, onSelect }: { disabled: boolean; offline: boolean; currentTeam: string; onSelect: (name: string) => void }) {
  const theme = useEntryTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<TeamKind | "all">("all");
  const [result, setResult] = useState<Result | null>(null);
  const [retry, setRetry] = useState(0);
  const input = cleanDirectorySearch(query);
  const current = result?.input === input && result.filter === filter ? result : null;
  const canSearch = open && !disabled && !offline && input.length >= 2;
  useEffect(() => {
    if (!canSearch) return;
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const kinds: TeamKind[] = filter === "all" ? ["teams", "women"] : [filter];
      void Promise.all(kinds.map(async kind => {
        try {
          const groups = await searchDirectory(supabase, input, false, {}, controller.signal, {}, kind);
          return groups.find(group => group.kind === kind);
        } catch { return undefined; }
      })).then(groups => {
        if (!active || controller.signal.aborted) return;
        const rows = groups.flatMap((group, index) => !group || group.failed ? [] : group.rows
          .filter(row => typeof row.name === "string" && row.name.trim().length > 0 && row.name.trim().length <= 160)
          .map(row => ({ row, kind: kinds[index] })));
        setResult({ input, filter, rows, failed: groups.some(group => !group || group.failed) });
      });
    }, 250);
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [canSearch, input, filter, retry]);
  const close = () => { Keyboard.dismiss(); setOpen(false); setQuery(""); setResult(null); };
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel="Choose from team directory" accessibilityState={{ expanded: open, disabled: disabled || (offline && !currentTeam.trim()) }} disabled={disabled || (offline && !currentTeam.trim())}
      onPress={() => { setFilter("all"); setQuery(currentTeam.trim().slice(0, 100)); setOpen(true); }} style={{ minHeight: 48, paddingHorizontal: 12, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "space-between", backgroundColor: theme.elevatedSurface, borderRadius: theme.radius.control }}>
      <Text style={{ color: theme.foreground, flex: 1, fontWeight: "700" }}>Choose from team directory</Text>
      <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden={true}>
        <Ionicons name="chevron-down" size={18} color={theme.accentText} />
      </View>
    </Pressable>
    {open && !disabled ? <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={close}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}><View style={{ flex: 1, backgroundColor: theme.background }}>
        <NativePageHeader title="Choose current team" onBack={close} />
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1 }}>
          <View style={{ gap: 8, padding: 12 }}>
            <TextInput accessibilityLabel="Search current team" value={query} editable={!offline} placeholder="Team name, city or league" placeholderTextColor={theme.muted}
              autoCorrect={false} onChangeText={setQuery} maxLength={100} returnKeyType="search"
              style={{ minHeight: 48, paddingHorizontal: 12, borderWidth: 1, borderColor: theme.border, borderRadius: theme.radius.control, color: theme.foreground, backgroundColor: theme.input }} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {([ ["all", "All teams"], ["teams", "Men’s"], ["women", "Women’s"] ] as const).map(([key, label]) => <Button key={key} secondary={filter !== key} accessibilityState={{ selected: filter === key }} onPress={() => { if (filter !== key) { setResult(null); setFilter(key); } }}>{label}</Button>)}
            </View>
          </View>
          {currentTeam.trim() ? <Pressable accessibilityRole="button" accessibilityLabel="Clear current team" onPress={() => { onSelect(""); close(); }} style={{ minHeight: 48, justifyContent: "center", paddingHorizontal: 12 }}>
            <Text style={{ color: theme.accentText }}>Clear current team</Text>
          </Pressable> : null}
          <ScrollView keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 20 }}>
            {offline ? <Text style={{ color: theme.muted }}>Reconnect to search the team directory.</Text> : !canSearch ? <Text style={{ color: theme.muted }}>Enter at least two characters to find a team.</Text> : !current ? <Text accessibilityLiveRegion="polite" style={{ color: theme.muted }}>Searching teams…</Text> : <>
              {current.failed ? <><Text style={{ color: theme.muted }}>Some directory results couldn’t load.</Text><Button secondary onPress={() => { setResult(null); setRetry(value => value + 1); }}>Retry</Button></> : null}
              {!current.failed && !current.rows.length ? <Text style={{ color: theme.muted }}>No matches. Try another name or enter the team on your profile.</Text> : null}
              {current.rows.map(({ row, kind }) => <Pressable key={`${kind}:${row.id}`} accessibilityRole="button" onPress={() => {
                if (disabled || offline || !row.name) return;
                onSelect(row.name.trim()); close();
              }} style={{ minHeight: 54, justifyContent: "center", gap: 3, paddingVertical: 8, borderBottomWidth: 1, borderColor: theme.border }}>
                <Text style={{ color: theme.foreground, fontWeight: "700" }}>{row.name}</Text>
                <Text style={{ color: theme.muted }}>{[kind === "women" ? "Women’s" : "Men’s", row.country].filter(Boolean).join(" · ")}</Text>
              </Pressable>)}
            </>}
          </ScrollView>
        </SafeAreaView>
        </KeyboardAvoidingView>
      </View></SafeAreaProvider>
    </Modal> : null}
  </>;
}
