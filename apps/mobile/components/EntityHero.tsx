import { dataConfidence } from "../src/native/dataConfidence";
import { EntityArtwork } from "./EntityArtwork";
import { Text, View } from "react-native";
import { CountryChip } from "./DirectoryIdentity";
import { ShareSheet } from "./ShareSheet";
import { useEntryTheme } from "../src/theme";

/** Shared compact identity treatment for men's/women's teams and leagues. */
export function EntityHero({ name, country, kind, label, location, path, logoUrl, logoBg }: {
  name: string; country: string | null; kind: "teams" | "women" | "leagues";
  label: string; location?: string; path: string; logoUrl?: string | null; logoBg?: string | null;
}) {
  const theme = useEntryTheme();
  return <View style={{ backgroundColor: theme.surface, borderLeftWidth: 4, borderLeftColor: theme.button, padding: 16, gap: 12, borderRadius: theme.radius.hero }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.md }}>
      <EntityArtwork name={name} kind={kind} size={80} logoUrl={logoUrl} logoBg={logoBg} />
      <View style={{ flex: 1, minWidth: 0, gap: theme.spacing.sm }}>
        <Text style={{ color: theme.accent, fontSize: 11, fontWeight: "800", letterSpacing: 1.5 }}>{label}</Text>
        <Text accessibilityRole="header" style={{ color: theme.foreground, fontFamily: "HoopCheckDisplay", fontSize: 30, lineHeight: 35 }}>{name}</Text>
      </View>
    </View>
    <CountryChip country={country} />
    <Text style={{color:theme.muted,...theme.type.caption}}>{dataConfidence({kind:"directory-record"}).label} · {dataConfidence({kind:"directory-record"}).detail}</Text>
    {location ? <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{location}</Text> : null}
    <ShareSheet title={name} path={path} />
  </View>;
}
