import { useEffect, useRef, useState } from "react";
import { AppState, Image, Platform, Pressable, Text, View } from "react-native";
import { requireOptionalNativeModule } from "expo";
import { Sheet } from "./Sheet";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeIn } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";
import { useEntryTheme } from "../src/theme";

// Metro requires a static asset reference for bundled image resolution.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const appIcon = require("../assets/app-icon.png");

// eslint-disable-next-line @typescript-eslint/no-require-imports
const mark = require("../assets/hoopcheck-mark.png");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const darkMark = require("../assets/hoopcheck-mark-light.png");
const choices = [
  { name: "Classic", label: "Classic", plate: "#33363A", dark: false },
  { name: "Blackout", label: "Blackout", plate: "#15151B", dark: false },
  { name: "Orange", label: "Orange", plate: "#792C0D", dark: false },
  { name: "Whiteout", label: "Whiteout", plate: "#F4F4F4", dark: true },
  { name: "Gold", label: "Gold Edition", plate: "#DEC16B", dark: true },
  { name: "Chrome", label: "Chrome", plate: "#BAC4D1", dark: true },
  { name: "ElectricBlue", label: "Electric Blue", plate: "#1748B8", dark: false },
  { name: "Stealth", label: "Stealth", plate: "#080808", dark: false },
  { name: "Court", label: "Court Edition", plate: "#754320", dark: false },
  { name: "RoyalPurple", label: "Royal Purple", plate: "#542B89", dark: false },
  { name: "Championship", label: "Championship", plate: "#831D29", dark: false },
  { name: "Emerald", label: "Emerald", plate: "#08634B", dark: false },
  { name: "RoseGold", label: "Rose Gold", plate: "#E0B0A8", dark: true },
  { name: "Ice", label: "Ice Edition", plate: "#C3E5F6", dark: true },
  { name: "USA", label: "USA Edition", plate: "#192D59", dark: false },
] as const;
type IconName = (typeof choices)[number]["name"];
const native = (Platform.OS === "ios" || Platform.OS === "android") ? requireOptionalNativeModule<{
  isSupported: () => Promise<boolean>; available?: () => Promise<string[]>; current: () => Promise<IconName>; select: (name: IconName) => Promise<IconName>;
}>("HoopcheckIcons") : null;

export function AlternateIcons() {
  const theme = useEntryTheme();
  const reduced = useMotionSetting();
  const [supported, setSupported] = useState(false);
  const [available, setAvailable] = useState<IconName[]>([]);
  const [modern, setModern] = useState(false);
  const [selected, setSelected] = useState<IconName>("Classic");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(false), pending = useRef(false), generation = useRef(0);
  useEffect(() => {
    mounted.current = true;
    const sync = async () => {
      if (!native || pending.current) return;
      const request = ++generation.current;
      try {
        const hasCatalog = typeof native.available === "function";
        const [canSwitch, current, installed] = await Promise.all([native.isSupported(), native.current(), native.available ? native.available() : Promise.resolve(choices.slice(0, 9).map(choice => choice.name))]);
        const registered = choices.filter(choice => installed.includes(choice.name)).map(choice => choice.name);
        if (mounted.current && request === generation.current && !pending.current) {
          setAvailable(registered);
          setModern(hasCatalog);
          setSupported(canSwitch && registered.includes(current) && registered.includes("Classic"));
          if (choices.some(choice => choice.name === current)) setSelected(current);
        }
      } catch { if (mounted.current && request === generation.current) setSupported(false); }
    };
    void sync();
    const listener = AppState.addEventListener("change", state => { if (state === "active") void sync(); });
    return () => { mounted.current = false; generation.current++; listener.remove(); };
  }, []);
  async function select(name: IconName) {
    if (!native || pending.current || !supported || !available.includes(name) || selected === name) return;
    pending.current = true; generation.current++;
    setBusy(true); setError("");
    try {
      await native.select(name);
      const current = await native.current();
      if (!choices.some(choice => choice.name === current) || current !== name) throw Error("Icon state not confirmed");
      if (mounted.current) setSelected(current);
    } catch {
      try { const current = await native.current(); if (mounted.current && choices.some(choice => choice.name === current)) setSelected(current); }
      catch { if (mounted.current) setSupported(false); }
      if (mounted.current) setError("Could not confirm the app icon. Check your Home Screen and try again.");
    } finally { pending.current = false; if (mounted.current) setBusy(false); }
  }
  if (!supported) return null;
  return <>
    <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={{ minHeight: 48, justifyContent: "center" }}><Text style={{ color: theme.accent, fontSize: 17 }}>App icon · {choices.find(choice => choice.name === selected)?.label ?? "Classic"}</Text></Pressable>
    <Sheet title="App icon" open={open} onClose={() => setOpen(false)}>
      {Platform.OS === "android" ? <Text style={{ color: theme.muted }}>Your launcher may take a moment to refresh. Existing Home Screen shortcuts may need to be added again.</Text> : null}
      {choices.filter(choice => available.includes(choice.name)).map(({ name, label, plate, dark }) => <Pressable key={name} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: selected === name, disabled: busy || selected === name }} disabled={busy || selected === name} onPress={() => void select(name)} style={({ pressed }) => ({ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, opacity: pressed ? .75 : 1 })}><View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: modern ? plate : ({ Classic: "#33363A", Blackout: "#101014", Orange: "#FF793D", Whiteout: "#F4F4F4", Gold: "#D4AF37", Chrome: "#BFC5CC", ElectricBlue: "#387CFF", Stealth: "#080808", Court: "#AC713B" } as Partial<Record<IconName, string>>)[name] ?? plate, borderWidth: 1, borderColor: theme.border, alignItems: "center", justifyContent: "center", overflow: "hidden" }}><Image accessible={false} alt="" source={name === "Classic" || !modern ? appIcon : dark ? darkMark : mark} resizeMode="contain" style={{ width: name === "Classic" ? 44 : 35.75, height: name === "Classic" ? 44 : 35.75 }} /></View><Text style={{ flex: 1, color: selected === name ? theme.accent : theme.foreground }}>{label}{selected === name ? " · selected" : ""}</Text>{selected === name ? <Animated.View accessible={false} entering={reduced ? undefined : FadeIn.duration(motion.fade)}><Ionicons name="checkmark-circle" size={22} color={theme.accent} /></Animated.View> : null}</Pressable>)}
      {error ? <Text accessibilityRole="alert" style={{ color: theme.error }}>{error}</Text> : null}
    </Sheet>
  </>;
}
