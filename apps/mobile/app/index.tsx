import { orangeIdentity } from "../components/OrangeIdentityHeader";
import { useState } from "react";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ReferenceCategories, ReferenceHero, ReferenceSearchField, referenceHeading } from "../components/ReferenceCourt";
import { BrandLockup } from "../components/BrandLockup";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";

export default function WelcomeScreen() {
  const theme = useEntryTheme();
  const router = useRouter();
  const { fontScale } = useWindowDimensions();
  const [search, setSearch] = useState("");
  const stack = fontScale > 1.25;
  const searchDirectory = () => router.push({ pathname: "/search", params: { q: search.trim() } });
  return <SafeAreaView edges={["left","right","bottom"]} style={{ flex: 1, backgroundColor: theme.dark?theme.background:orangeIdentity.lightBackground }}>
    <SafeAreaView edges={["top"]} style={{backgroundColor:orangeIdentity.header}}>
        <View style={{ paddingHorizontal: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 70 }}>
          <BrandLockup size={34} ink="#FFFFFF" monochrome />
          <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Appearance" testID="welcome-appearance" onPress={() => router.push("/appearance")} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="contrast-outline" size={22} color="#FFFFFF" />
          </Pressable>
          <Pressable accessibilityRole="link" accessibilityLabel="Sign in" onPress={() => router.push("/sign-in")} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="person-circle-outline" size={24} color="#FFFFFF" />
          </Pressable>
          </View>
        </View>
    </SafeAreaView>
    <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: 24 }}>
      <View style={{ width: "100%", maxWidth: 640, alignSelf: "center", gap: 12 }}>
        <ReferenceHero />
        <View style={{ paddingHorizontal: 13, gap: 10 }}>
          <ReferenceSearchField value={search} onChange={setSearch} onSubmit={searchDirectory} />
          <Text accessibilityRole="header" style={referenceHeading(theme.foreground, 22)}>Quick access</Text>
          <ReferenceCategories grid publicOnly />
          <View style={{ flexDirection: stack ? "column" : "row", gap: 8 }}>
            <Button onPress={() => router.push("/sign-up")} style={stack ? undefined : { flex: 3 }}>Create an account</Button>
            <Button secondary onPress={() => router.push("/sign-in")} style={stack ? undefined : { flex: 2 }}>Sign in</Button>
          </View>
        <View style={{ backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, borderRadius: theme.radius.control }}>
          {([
            { label: "Live Games", icon: "basketball-outline", action: () => router.push("/fan-live") },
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
