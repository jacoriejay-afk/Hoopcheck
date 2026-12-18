import { useEffect, useState } from "react";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { sameAuthSessionToken } from "../../../lib/auth/mfa-core";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";
import { creatorTagApproved, readCreatorStudio } from "../src/native/creatorStudio";
import { firstPartyJsonFetch } from "../src/native/firstPartyJsonFetch";
import { readWithDeadline } from "../src/native/readDeadline";
import { AppText as Text } from "./AppText";

const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";

/** Mounted only on the signed-in owner's focused Profile, never on someone else's profile. */
export function CreatorProfileTag({ owner, label }: { owner: string; label: string }) {
  const theme = useEntryTheme();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 8000);
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || event === "USER_UPDATED" || (event === "SIGNED_IN" && session?.user.id !== owner)) {
        controller.abort();
        setVisible(false);
      }
    });
    void (async () => {
      try {
        const before = await readWithDeadline(() => supabase.auth.getSession());
        const token = before.data.session?.access_token;
        if (controller.signal.aborted || before.error || !token || before.data.session?.user.id !== owner) return;
        const state = await readCreatorStudio(origin, token, owner, controller.signal, firstPartyJsonFetch);
        const after = await readWithDeadline(() => supabase.auth.getSession());
        if (controller.signal.aborted || after.error || after.data.session?.user.id !== owner
          || !sameAuthSessionToken(token, after.data.session.access_token)) return;
        setVisible(creatorTagApproved(state, owner));
      } catch {
        if (!controller.signal.aborted) setVisible(false);
      } finally {
        clearTimeout(deadline);
      }
    })();
    return () => { clearTimeout(deadline); controller.abort(); data.subscription.unsubscribe(); };
  }, [owner]);
  if (!visible) return null;
  return <View testID="account-creator-profile-tag" style={{ flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: theme.elevatedSurface, borderColor: theme.border, borderWidth: 1 }}>
    <Ionicons accessibilityElementsHidden importantForAccessibility="no" name="sparkles-outline" size={13} color={theme.accentText}/>
    <Text testID="account-creator-profile-tag-label" style={{ color: theme.accentText, fontSize: 12, fontWeight: "700" }}>{label}</Text>
  </View>;
}
