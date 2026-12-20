import { useContext, useState } from "react";
import { takeDestination } from "../src/native/pendingDestination";
import { StartupWelcomeContext } from "../src/native/startupWelcome";
import { StartupHomeSkeleton } from "../components/StartupHomeSkeleton";
import { gameSchedulePublished } from "../../../lib/game-schedule/release";
import { GlassSurface } from "../components/GlassSurface";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { AppText as Text } from "../components/AppText";
import { SafeAreaView } from "react-native-safe-area-context";
import { BrandHeading } from "../components/BrandHeading";
import { HomeWelcomeBanner } from "../components/HomeWelcomeBanner";
import { ExploreDirectoryLink, ReferenceCategories, ReferenceSearchField } from "../components/ReferenceCourt";
import { BrandLockup } from "../components/BrandLockup";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";

export default function WelcomeScreen() {
  const theme = useEntryTheme();
  const router = useRouter();
  const showGuestWelcome = useContext(StartupWelcomeContext);
  const { fontScale } = useWindowDimensions();
  const [search, setSearch] = useState("");
  const stack = fontScale > 1.25;
  const searchDirectory = () => router.push({ pathname: "/search", params: { q: search.trim() } });
  const openSignIn = () => {
    // An explicit Sign In from Welcome starts a normal Home-bound session.
    // Keep pending deep links when the auth guard is the actual entry point.
    takeDestination();
    router.replace("/sign-in");
  };
  if (Platform.OS !== "web" && !showGuestWelcome) return <StartupHomeSkeleton />;
  return <SafeAreaView edges={["left","right","bottom"]} style={{ flex: 1, backgroundColor: theme.background }}>
    <SafeAreaView edges={["top"]} style={{backgroundColor:theme.background,paddingHorizontal:12}}>
        <GlassSurface navigation branded fixedBackdrop clearChrome solid={Platform.OS==="android"} style={{ paddingHorizontal: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 62, borderRadius:28 }}>
          <BrandLockup size={34} ink={theme.foreground} monochrome />
          <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Appearance" testID="welcome-appearance" onPress={() => router.push("/appearance")} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="contrast-outline" size={22} color={theme.foreground} />
          </Pressable>
          <Pressable accessibilityRole="link" accessibilityLabel="Sign in" onPress={openSignIn} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="person-circle-outline" size={24} color={theme.foreground} />
          </Pressable>
          </View>
        </GlassSurface>
    </SafeAreaView>
    <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: 24 }}>
      <View style={{ width: "100%", maxWidth: 640, alignSelf: "center", gap: 12 }}>
        <View style={{ paddingHorizontal: 13, gap: 10 }}>
          <HomeWelcomeBanner />
          <ReferenceSearchField value={search} onChange={setSearch} onSubmit={searchDirectory} />
          <View style={{flexDirection:"row",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",columnGap:8}}><BrandHeading size="page" accessibilityRole="header">Quick access</BrandHeading><ExploreDirectoryLink /></View>
          <ReferenceCategories grid publicOnly />
          <View style={{ flexDirection: stack ? "column" : "row", gap: 8 }}>
            <Button onPress={() => router.push("/sign-up")} style={stack ? undefined : { flex: 3 }}>Create an account</Button>
            <Button secondary onPress={openSignIn} style={stack ? undefined : { flex: 2 }}>Sign in</Button>
          </View>
        <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.border }}>
          {([
            ...(gameSchedulePublished?[{ label: "Game Schedule", icon: "basketball-outline" as const, action: () => router.push("/fan-live") }]:[]),
            { label: "Pre-sign check", icon: "shield-checkmark-outline", action: () => router.push("/pre-sign") },
          ] as const).map((item, index) => <Pressable key={item.label} accessibilityRole="button" onPress={item.action}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 12, paddingVertical: 10,
              borderTopWidth: index ? 1 : 0, borderColor: theme.border, opacity: pressed ? .7 : 1 })}>
            <Ionicons name={item.icon} size={20} color={theme.accent} />
            <Text style={{ flex: 1, color: theme.foreground, fontSize: 15, fontWeight: "700" }}>{item.label}</Text>
            <Ionicons name="chevron-forward" size={18} color={theme.muted} />
          </Pressable>)}
        </View>
        <Pressable accessibilityRole="link" onPress={() => router.push("/about")} style={{ minHeight: 48, justifyContent: "center" }}><Text style={{ color: theme.accentText, fontSize: 14, fontWeight: "700", textDecorationLine: "underline" }}>About HoopCheck™ →</Text></Pressable>
        </View>
      </View>
    </ScrollView>
  </SafeAreaView>;
}
