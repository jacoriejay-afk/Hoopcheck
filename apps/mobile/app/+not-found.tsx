import { Stack, useRouter } from "expo-router";
import { View } from "react-native";
import { AppText as Text } from "../components/AppText";
import { SafeAreaView } from "react-native-safe-area-context";
import { BrandLogo } from "../components/BrandLogo";
import { GlassCard, Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";

export default function NotFound() {
  const router = useRouter();
  const theme = useEntryTheme();
  return <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
    <Stack.Screen options={{ title: "Page unavailable" }} />
    <View style={{ flex: 1, justifyContent: "center", padding: theme.spacing.lg }}>
      <GlassCard style={{width:"100%",maxWidth:480,alignSelf:"center",gap:theme.spacing.lg,borderRadius:theme.radius.hero,padding:20}}>
      <View style={{alignItems:"center"}}><BrandLogo /></View>
      <Text accessibilityRole="header" style={{ ...theme.type.title, color: theme.foreground }}>This page is unavailable</Text>
      <Text style={{ ...theme.type.ui, ...theme.type.body, color: theme.muted }}>This link may be outdated or the page may have moved. Return to HoopCheck to find the page again.</Text>
      <Button onPress={() => router.replace("/")}>Return to HoopCheck</Button>
      {router.canGoBack() ? <Button secondary onPress={() => router.back()}>Go back</Button> : null}
      </GlassCard>
    </View>
  </SafeAreaView>;
}
