import { guardNativeExternalAction } from "../src/native/reviewRawEffects";
import { useRef } from "react";
import { Alert, Text } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { Button, GlassCard } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { useNetwork } from "../src/native/network";
import { womensClaimHandoffUrl } from "../src/native/womensClaimHandoff";

const ENABLED = process.env.EXPO_PUBLIC_TEAM_HQ_WOMENS_CLAIM_HANDOFF_ACCEPTED === "true";
export function WomensClaimHandoff({ teamId }: { teamId: string }) {
  const { account, loading } = useNativeAccount();
  const active = useActiveScreen();
  const { offline } = useNetwork();
  const theme = useEntryTheme();
  const pending = useRef(false);
  const url = womensClaimHandoffUrl({ enabled: ENABLED, active, offline, accountType: loading ? null : account?.user.accountType ?? null, teamId });
  if (!url) return null;
  async function openClaim() {
    if (!url || pending.current) return;
    pending.current = true;
    try { await guardNativeExternalAction(()=>WebBrowser.openBrowserAsync(url)); }
    catch { Alert.alert("Unable to open HoopCheck", "Please retry when your connection is available."); }
    finally { pending.current = false; }
  }
  return <GlassCard style={{ gap: 8 }}>
    <Text accessibilityRole="header" style={{ color: theme.foreground, fontWeight: "700" }}>Women's Team HQ</Text>
    <Text style={{ color: theme.muted }}>Authorized club representatives can continue to the website to sign in and submit an organization email and supporting document when claim intake is available. Women's club approval and staff access are not enabled yet.</Text>
    <Button secondary onPress={() => void openClaim()}>Continue to club claim on website</Button>
  </GlassCard>;
}
