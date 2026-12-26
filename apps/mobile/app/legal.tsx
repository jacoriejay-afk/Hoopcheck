import { guardNativeExternalAction } from "../src/native/reviewRawEffects";
import { Linking, ScrollView } from "react-native";
import { AppText as Text } from "../components/AppText";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { legalDocuments, type LegalDocument } from "../src/native/legalDocuments";

export default function LegalScreen() {
  const { document } = useLocalSearchParams<{ document?: string }>();
  const router = useRouter(), t = useEntryTheme();
  const key = typeof document === "string" && Object.prototype.hasOwnProperty.call(legalDocuments, document) ? document as LegalDocument : "privacy";
  const policy = legalDocuments[key];
  return <ScrollView style={{ flex: 1, backgroundColor: t.background }} contentContainerStyle={{ padding: t.spacing.lg, paddingBottom: 100, gap: t.spacing.md, maxWidth: 760, width: "100%", alignSelf: "center" }}>
    <Text accessibilityRole="header" style={{ ...t.type.title, color: t.foreground }}>{policy.title}</Text>
    {policy.content.map((entry, i) => <Text key={i} accessibilityRole={entry.kind === "h2" ? "header" : undefined} style={{ ...t.type.ui, ...(entry.kind === "h2" ? t.type.section : t.type.body), color: t.foreground, marginTop: entry.kind === "h2" ? t.spacing.md : 0 }}>{entry.kind === "li" ? "• " : ""}{entry.text}</Text>)}
    {(Object.keys(legalDocuments) as LegalDocument[]).filter(other => other !== key).map(other => <Button key={other} secondary onPress={() => router.replace({ pathname: "/legal", params: { document: other } })}>{legalDocuments[other].title}</Button>)}
    {key === "community-guidelines" ? <Button secondary onPress={() => { void guardNativeExternalAction(()=>Linking.openURL("https://hoopcheck.online/child-safety")).catch(() => router.push("/account/support")); }}>Child Safety Standards and reporting instructions</Button> : null}
    <Button secondary onPress={() => router.push("/account/support")}>Help & Support</Button>
    {key === "privacy" ? <Button secondary onPress={() => router.push("/account/privacy-center")}>Privacy Request Center</Button> : null}
    {key === "terms" ? <Button secondary onPress={() => router.push({ pathname: "/account/support", params: { topic: "copyright" } })}>Copyright reporting</Button> : null}
    <Button secondary onPress={() => router.canGoBack() ? router.back() : router.replace("/")}>Back</Button>
  </ScrollView>;
}
