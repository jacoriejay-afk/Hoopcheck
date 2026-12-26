import { guardNativeExternalAction, guardNativeFileAccess } from "../src/native/reviewRawEffects";
import { useEffect, useRef, useState } from "react";
import { Platform, Text, TextInput } from "react-native";
import { randomUUID } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { coachFollowUpText, placementFollowUpCalendar } from "../../../lib/coach-placement/follow-up";
import { Button, GlassCard } from "../src/primitives";
import { useEntryTheme } from "../src/theme";

export function CoachPlacementFollowUp({ canExport }: { canExport: (signal: AbortSignal) => Promise<boolean> }) {
  const t = useEntryTheme();
  const { language } = useNativeLanguage();
  const copy = (key: Parameters<typeof coachFollowUpText>[1]) => coachFollowUpText(language, key);
  const [date, setDate] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => { pending.current?.abort(); }, []);
  async function share() {
    if (!date || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setMessage("");
    let file: File | undefined;
    try {
      const content = placementFollowUpCalendar(date, randomUUID());
      if (Platform.OS === "web" || !await Sharing.isAvailableAsync() || !await canExport(controller.signal)) throw Error("Unavailable");
      if (controller.signal.aborted) return;
      file = guardNativeFileAccess(()=>new File(Paths.cache, "hoopcheck-placement-follow-up-" + randomUUID() + ".ics"));
      file.create({ overwrite: false });
      file.write(content);
      if (!await canExport(controller.signal) || controller.signal.aborted) throw Error("Unavailable");
      const exportUri=file.uri;await guardNativeExternalAction(()=>Sharing.shareAsync(exportUri, { mimeType: "text/calendar", UTI: "com.apple.ical.ics", dialogTitle: copy("export") }));
    } catch {
      if (!controller.signal.aborted) setMessage(copy("exportError"));
    } finally {
      if (file) { try { if (file.exists) file.delete(); } catch { if (!controller.signal.aborted) setMessage(copy("cleanupError")); } }
      if (pending.current === controller) pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  if (Platform.OS === "web") return null;
  return <GlassCard style={{ gap: 10 }}>
    <Text accessibilityRole="header" style={{ ...t.type.section, color: t.foreground }}>{copy("title")}</Text>
    <Text style={{ color: t.muted }}>{copy("description")}</Text>
    <TextInput accessibilityLabel={copy("date") + " (YYYY-MM-DD)"} placeholder="YYYY-MM-DD" placeholderTextColor={t.muted} value={date} onChangeText={setDate} editable={!busy} maxLength={10} autoCorrect={false} style={{ color: t.foreground, minHeight: 44, borderColor: t.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 }} />
    <Button secondary disabled={!date || busy} onPress={() => void share()}>{copy("export")}</Button>
    {message ? <Text accessibilityLiveRegion="polite" style={{ color: t.muted }}>{message}</Text> : null}
  </GlassCard>;
}
