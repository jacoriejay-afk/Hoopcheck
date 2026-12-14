import { Ionicons } from "@expo/vector-icons";
import { Link } from "expo-router";
import { I18nManager, Pressable, Text, View } from "react-native";
import { useEditorialType } from "../../src/editorialType";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../../src/native/featureCopy";
import { parseHoopChatShare } from "../../src/native/hoopChatShare";
import type { HoopChatShare } from "../../src/native/hoopChatShare";
import { useEntryTheme } from "../../src/theme";

const category = {
  "mens-team": { title: "Men’s teams", icon: "basketball-outline" },
  "womens-team": { title: "Women’s teams", icon: "basketball-outline" },
  "mens-league": { title: "Men’s leagues", icon: "trophy-outline" },
  "womens-league": { title: "Women’s leagues", icon: "trophy-outline" },
  player: { title: "Players", icon: "person-circle-outline" },
} satisfies Record<HoopChatShare["kind"], {
  title: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
}>;

export function HoopChatShareCard({ body }: { body: string }) {
  const theme = useEntryTheme();
  const typography = useEditorialType();
  const { language } = useNativeLanguage();
  const destination = parseHoopChatShare(body);
  if (!destination) return null;
  const { title, icon } = category[destination.kind];
  const label = nativeFeatureText(language, title);
  return <Link href={destination.path} asChild>
    <Pressable accessibilityRole="link" accessibilityLabel={`HoopCheck, ${label}`}
      style={({ pressed }) => ({
        flexDirection: "row", alignItems: "center", minHeight: 58, gap: 9,
        borderRadius: theme.radius.control, borderWidth: 1, borderColor: theme.border,
        backgroundColor: theme.surface, paddingHorizontal: 9, paddingVertical: 8, opacity: pressed ? 0.72 : 1,
      })}>
      <View style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: theme.radius.pill,
        backgroundColor: theme.elevatedSurface }}>
        <Ionicons name={icon} accessible={false} size={19} color={theme.accentText} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[typography("label", "HoopCheck"), { color: theme.accentText }]}>HoopCheck</Text>
        <Text style={[typography("action", label), { color: theme.foreground }]}>{label}</Text>
      </View>
      <Ionicons name={I18nManager.isRTL ? "chevron-back" : "chevron-forward"} accessible={false} size={15} color={theme.muted} />
    </Pressable>
  </Link>;
}
