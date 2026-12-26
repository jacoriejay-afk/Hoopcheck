import {followPrivacyText} from "../../../lib/mobile-copy/follow-privacy-copy";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { nativeFeatureText } from "../src/native/featureCopy";
import { playerInfoCells } from "../src/native/playerInfoStrip";
import type { PlayerProfile } from "../src/native/playerProfiles";

/** The profile info strip: Pro Experience · Current Team · Status, from
 * playerInfoCells. Empty values are never rendered as facts: on the
 * owner's own profile an empty cell is an "Add yours" prompt; on anyone
 * else's profile the cell is omitted entirely. */
export function NativePlayerInfoStrip({ player, own, onAddYours }: {
  player: PlayerProfile; own: boolean; onAddYours: () => void;
}) {
  const theme = useEntryTheme();
  const { language } = useNativeLanguage();
  const cells = playerInfoCells(player);
  if (!own && cells.every(cell => cell.value === null)) return null;
  return <View accessibilityLabel={nativeFeatureText(language, "Player details")}
    style={{ direction: nativeDirection(language), flexDirection: "row", gap: 10, paddingVertical: 12, paddingHorizontal: 8, backgroundColor: theme.surface, borderRadius: theme.radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border, borderTopColor: theme.accent, borderTopWidth: 2 }}>
    {cells.map(cell => {
      if (cell.value === null && !own) return null;
      const label = <Text style={{ color: theme.muted, ...theme.type.caption, letterSpacing: .35, textTransform: "uppercase" }}>{nativeFeatureText(language, cell.label)}</Text>;
      return <View key={cell.key} style={{ flex: 1, minWidth: 0, borderStartWidth: 1, borderStartColor: theme.border, paddingStart: 9, gap: 3 }}>
        {label}
        {cell.value !== null
          ? <Text selectable style={{ color: theme.foreground, ...theme.type.body, fontWeight: "600" }}>{cell.key==="status"&&cell.value==="Free agent"?followPrivacyText(language,"freeAgent"):cell.value}</Text>
          : <Pressable accessibilityRole="button" accessibilityLabel={`${nativeFeatureText(language, cell.label)}: ${nativeFeatureText(language, "Add yours")}`} onPress={onAddYours} style={{ minHeight: 32, justifyContent: "center" }}><Text style={{ color: theme.accentText, ...theme.type.body, fontWeight: "600" }}>{nativeFeatureText(language, "Add yours")}</Text></Pressable>}
      </View>;
    })}
  </View>;
}
