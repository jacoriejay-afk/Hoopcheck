import { CourtsideHeroLight } from "./CourtsideHeroLight";
import {useRouter} from "expo-router";
import {Button} from "../src/primitives";
import {correctionRecordFromPath} from "../src/native/dataCorrection";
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
  const theme = useEntryTheme(),router=useRouter();
  const correction=correctionRecordFromPath(path);
  return <View style={{ backgroundColor: theme.surface, borderLeftWidth: 4, borderLeftColor: theme.button, padding: theme.spacing.md, gap: theme.spacing.md, borderRadius: theme.radius.hero }}>
    <View style={{ minHeight: 100, padding: theme.spacing.md, backgroundColor: theme.entityHero.background, borderRadius: theme.radius.card, overflow:"hidden", justifyContent: "space-between", flexDirection: "row", alignItems: "flex-start", gap: theme.spacing.md }}>
      <CourtsideHeroLight />
      <Text style={{ ...theme.type.caption, color: theme.entityHero.ink, fontWeight: "700", letterSpacing: .8, flex: 1 }}>{label}</Text>
      <EntityArtwork name={name} kind={kind} size={64} logoUrl={logoUrl} logoBg={logoBg} />
    </View>
    <Text accessibilityRole="header" style={{ ...theme.type.title, color: theme.foreground }}>{name}</Text>
    <CountryChip country={country} />
    <Text style={{color:theme.muted,...theme.type.caption}}>{dataConfidence({kind:"directory-record"}).label} · {dataConfidence({kind:"directory-record"}).detail}</Text>
    {location ? <Text style={{ ...theme.type.body, color: theme.muted }}>{location}</Text> : null}
    <ShareSheet title={name} path={path} />
    {process.env.EXPO_PUBLIC_HOOPCHECK_DATA_CORRECTION_ENABLED==="true"&&correction?<Button secondary onPress={()=>router.push({pathname:"/account/support",params:{correctionKind:correction.kind,correctionId:correction.entityId}})}>Suggest a directory correction</Button>:null}
  </View>;
}
