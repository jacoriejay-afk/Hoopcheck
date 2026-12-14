import { orangeIdentity } from "../components/OrangeIdentityHeader";
import { ScrollView } from "react-native";
import { GlassAppearancePicker } from "../components/glass-appearance-picker";
import { useEntryTheme } from "../src/theme";

/** Device-only appearance is available before sign-in as well as in Settings. */
export default function AppearanceScreen() {
  const theme = useEntryTheme();
  return <ScrollView style={{ flex: 1, backgroundColor: theme.dark?theme.background:orangeIdentity.lightBackground }}
    contentContainerStyle={{ padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl, maxWidth: 600, width: "100%", alignSelf: "center" }}>
    <GlassAppearancePicker />
  </ScrollView>;
}
