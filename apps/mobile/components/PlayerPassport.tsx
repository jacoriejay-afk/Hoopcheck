import { guardNativeFileAccess, guardNativeRawHttp, guardNativeExternalAction, nativeRawCapabilityAllowed } from "../src/native/reviewRawEffects";
import { CourtsideHeroLight } from "./CourtsideHeroLight";
import { useFocusEffect } from "expo-router";
import { readWithDeadline } from "../src/native/readDeadline";
import { sharePlayerPassport } from "../src/native/passportSharing";
import { requestNativeAccount } from "../src/native/accountClient";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { BrandLogo } from "./BrandLogo";
import { Sheet } from "./Sheet";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { useHaptics } from "../src/native/haptics";
import { supabase } from "../src/lib/supabase";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { passportFields, selectPassportFields, type PassportDisclosure } from "../src/native/playerPassport";
import type { PlayerProfile } from "../src/native/playerProfiles";

export function PlayerPassport({ player, inline = false }: { player: PlayerProfile; inline?: boolean }) {
  const t = useEntryTheme(); const haptic = useHaptics();
  const reducedMotion = useMotionSetting();
  const { account } = useNativeAccount();
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [disclosure, setDisclosure] = useState<PassportDisclosure>({ position: true, team: true, years: true });
  const locked = useRef(false);
  const owner = account?.user.accountType === "player" && account.user.id === player.id ? account.user.id : null;
  const generation = useRef(0);
  const mounted = useRef(true);
  const focused = useRef(false);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; generation.current++; setOpen(false); };
  }, []));
  useEffect(() => {
    mounted.current = true; generation.current++; setOpen(false); setError("");
    const listener = AppState.addEventListener("change", state => { if (state !== "active") generation.current++; });
    return () => { mounted.current = false; listener.remove(); };
  }, [owner]);
  if (!owner) return null;
  const pass = selectPassportFields(passportFields(player, owner), disclosure);
  async function share() {
    if (locked.current || !owner) return;
    if(!nativeRawCapabilityAllowed("data-export")){setError("Passport export is unavailable in the isolated review environment.");return;}
    locked.current = true; setBusy(true); setError("");
    const current = generation.current;
    try {
      // Lazy imports retain a recoverable path on installed clients without these modules.
      let modules: Promise<[typeof import("expo-print"), typeof import("expo-sharing"), typeof import("expo-file-system")]> | undefined;
      const native = () => modules ??= Promise.all([import("expo-print"), import("expo-sharing"), import("expo-file-system")]);
      // A refreshed or replaced bearer requires an explicitly new export.
      let exportToken: string | undefined;
      await sharePlayerPassport(pass, owner, {
        platform: Platform.OS,
        current: () => focused.current && mounted.current && generation.current === current && AppState.currentState === "active",
        identity: async () => {
          const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 15000);
          try {
            const session = await readWithDeadline(() => supabase.auth.getSession());
            const token = session.data.session?.access_token;
            if (session.error || session.data.session?.user.id !== owner || !token || (exportToken !== undefined && token !== exportToken)) return null;
            const verified = await guardNativeRawHttp(()=>requestNativeAccount(process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online", token, controller.signal));
            const latest = await readWithDeadline(() => supabase.auth.getSession());
            if (controller.signal.aborted || latest.error || latest.data.session?.user.id !== owner || latest.data.session?.access_token !== token || verified.user.id !== owner || verified.user.accountType !== "player") return null;
            exportToken = token;
            return verified.user;
          } finally { clearTimeout(timer); }
        },
        available: async () => (await native())[1].isAvailableAsync(),
        print: async html => {const printer=(await native())[0];return (await guardNativeFileAccess(()=>printer.printToFileAsync({ html, width: 612, height: 792 }))).uri;},
        share: async uri => {const sharing=(await native())[1];return guardNativeExternalAction(()=>sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Share your Player Passport" }));},
        remove: async uri => { const { File } = (await native())[2]; guardNativeFileAccess(()=>new File(uri)).delete(); },
      });
      if (mounted.current && generation.current === current) haptic("posted");
    } catch (failure) {
      if (mounted.current && generation.current === current) { setError(failure instanceof Error ? failure.message : "Could not export your Passport. Try again."); haptic("error"); }
    } finally { locked.current = false; if (mounted.current) setBusy(false); }
  }

  const content = <>
      {(open || inline) ? <Animated.View entering={reducedMotion ? undefined : FadeIn.duration(180)} style={{
        backgroundColor: t.surface, borderRadius: t.radius.card, borderCurve: "continuous",
        padding: 18, gap: 14, overflow:"hidden", borderWidth: 1, borderColor: t.border, borderTopWidth: 3, borderTopColor: t.button,
      }}>
        <CourtsideHeroLight />
        <View style={{ flexDirection:"row",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:8 }}>
          <BrandLogo fit />
          <Text style={{ color: t.muted, fontSize: 10, fontWeight: "800", letterSpacing: 1, flexShrink:1 }}>PLAYER PASSPORT</Text>
        </View>
        <Text accessibilityRole="header" style={{ color: t.foreground, fontSize: 32, lineHeight: 38, fontFamily: "HoopCheckDisplay" }}>{pass.name}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View accessible={false} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: pass.verified ? t.success : t.muted }} />
          <Text style={{ color: t.foreground, fontSize: 12, fontWeight: "700",flexShrink:1 }}>
            {pass.verified ? "HoopCheck verified player" : "HoopCheck player profile"}
          </Text>
        </View>
        <View style={{ height: 1, backgroundColor: t.border }} />
        {([
          ["Position", !disclosure.position ? "Not included" : pass.position || "Not listed"],
          ["Current team", !disclosure.team ? "Not included" : pass.team || "Not listed"],
          ["Pro experience", !disclosure.years ? "Not included" : pass.years === null ? "Not listed" : `${pass.years} ${pass.years === 1 ? "year" : "years"} · profile reported`],
        ] as const).map(([label, value]) => <View key={label} style={{ flexDirection:"row",flexWrap:"wrap",columnGap:12,rowGap:4,alignItems:"flex-start" }}>
          <Text style={{ color: t.muted, flexBasis:104,flexShrink:1,maxWidth:"100%",fontSize:12, fontWeight:"600" }}>{label}</Text>
          <Text style={{ color: t.foreground, flexGrow:1,flexBasis:118,minWidth:0,maxWidth:"100%",fontSize:15, fontWeight: "700" }}>{value}</Text>
        </View>)}
      </Animated.View> : null}
      <Text accessibilityRole="header" style={{ color: t.foreground, fontWeight: "700" }}>Choose what to share</Text>
      {([{ key: "position", label: "Playing position" }, { key: "team", label: "Current team" }, { key: "years", label: "Professional experience" }] as const).map(item =>
        <Button key={item.key} secondary disabled={busy} accessibilityRole="checkbox" style={{marginTop:6,borderColor:disclosure[item.key]?t.accentText:t.border,backgroundColor:disclosure[item.key]?t.accentSurface:t.surface}}
          accessibilityState={{ checked: disclosure[item.key], disabled: busy }}
          onPress={() => { if (!locked.current) setDisclosure(previous => ({ ...previous, [item.key]: !previous[item.key] })); }}>
          {disclosure[item.key] ? "✓ Include" : "Not included"}: {item.label}
        </Button>
      )}
      <Text style={{ color: t.muted, ...t.type.caption }}>The PDF includes your name, professional verification status and only the optional details selected above. It excludes your location, contact information and private career stops. Share only with people you choose.</Text>
      <Button disabled={busy} accessibilityState={{ busy, disabled: busy }} onPress={() => void share()}>{busy ? "Preparing Passport…" : "Export & share PDF"}</Button>
      {error ? <Text accessibilityRole="alert" style={{ color: t.muted }}>{error}</Text> : null}
  </>;
  if (inline) return content;
  return <>
    <Button secondary style={{minHeight:52,borderLeftWidth:3,borderLeftColor:t.button}} onPress={() => { if (locked.current) return; setDisclosure({ position: true, team: true, years: true }); setError(""); setOpen(true); }}>Preview Player Passport</Button>
    <Sheet dismissible={!busy} open={open} onClose={() => { if (!busy) setOpen(false); }} title="Your Player Passport">
      {content}
    </Sheet>
  </>;
}
