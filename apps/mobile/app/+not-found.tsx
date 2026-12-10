import { Stack, useRouter } from "expo-router";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";

export default function NotFound() {
  const router = useRouter();
  const theme = useEntryTheme();
  return <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
    <Stack.Screen options={{ title: "Page unavailable" }} />
    <View style={{ flex: 1, justifyContent: "center", padding: theme.spacing.xl, gap: theme.spacing.lg }}>
      <Text accessibilityRole="header" style={{ ...theme.type.title, color: theme.foreground }}>This page is unavailable</Text>
      <Text style={{ ...theme.type.ui, ...theme.type.body, color: theme.muted }}>This link may belong to an older or newer version of HoopCheck. Return to the app to find the page again.</Text>
      <Button onPress={() => router.replace("/")}>Return to HoopCheck</Button>
      {router.canGoBack() ? <Button secondary onPress={() => router.back()}>Go back</Button> : null}
    </View>
  </SafeAreaView>;
}
