import { guardNativeExternalAction } from "../src/native/reviewRawEffects";
import { profileActionText } from "../../../lib/mobile-copy/profile-actions-copy";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { useState } from "react";
import { Pressable, Share, Text } from "react-native";
import { Sheet } from "./Sheet";
import { BrandLockup } from "./BrandLockup";
import { useEntryTheme } from "../src/theme";

export function ShareSheet({ title, path, onHero = false }: { title: string; path: string; onHero?: boolean }) {
  const theme = useEntryTheme();
  const {language}=useNativeLanguage();
  const shareLabel=profileActionText(language,"share");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const url = `https://hoopcheck.online${path}`;
  async function share() {
    try { await guardNativeExternalAction(()=>Share.share({ title, message: `${title}\nShared via HoopCheck™\n${url}` })); }
    catch { setError(true); }
  }
  return <>
    <Pressable accessibilityRole="button" onPress={() => { setError(false); setOpen(true); }} style={{ minHeight: 48, justifyContent: "center" }}><Text style={{ color: onHero ? theme.entityHero.ink : theme.accent }}>{shareLabel}</Text></Pressable>
    <Sheet open={open} onClose={() => setOpen(false)} title={shareLabel}>
      <BrandLockup size={32} />
      <Text style={{ color: theme.foreground, fontSize: 18 }}>{title}</Text>
      <Text selectable style={{ color: theme.muted, writingDirection: "ltr" }}>{url}</Text>
      <Pressable accessibilityRole="button" onPress={() => void share()} style={{ minHeight: 48, justifyContent: "center" }}><Text style={{ color: theme.accent }}>{profileActionText(language,"choose")}</Text></Pressable>
      {error ? <Text accessibilityRole="alert" style={{ color: theme.error }}>{profileActionText(language,"shareFailed")}</Text> : null}
    </Sheet>
  </>;
}
