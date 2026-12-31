import { useEffect, useRef, useState } from "react";
import { AppState, Platform, Pressable, View } from "react-native";
import { Directory, File, Paths } from "expo-file-system";
import * as Crypto from "expo-crypto";
import * as Sharing from "expo-sharing";
import { rewardsRequest } from "../../../lib/rewards/client";
import { rewardsExportDocument } from "../../../lib/rewards/export";
import { supabase } from "../src/lib/supabase";
import { nativeEnvironment } from "../src/lib/runtimeEnvironment";
import { requireNativeCapability } from "../src/lib/reviewCapabilityBoundary";
import { guardNativeExternalAction, guardNativeFileAccess, guardNativeRawHttp } from "../src/native/reviewRawEffects";
import { readWithDeadline } from "../src/native/readDeadline";
import { useEntryTheme } from "../src/theme";
import { AppText as Text } from "./AppText";

const endpoint = (process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online").replace(/\/$/, "") + "/api/rewards";
const openFiles = new Set<string>();
const filename = /^rewards-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.json$/i;
const root = () => guardNativeFileAccess(() => new Directory(Paths.cache, "hoopcheck-volume01-exports"));
const getSession = () => supabase.auth.getSession();

// Explicit owner action only. Temporary copies stay in app cache and are
// removed after the share sheet closes or on the next visit after interruption.
export function Volume01RewardsExport({ owner }: { owner: string }) {
  const theme = useEntryTheme();
  const flight = useRef<AbortController | null>(null);
  const alive = useRef(false);
  const sharing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    alive.current = true;
    if (Platform.OS !== "web") {
      try {
        const directory = root();
        if (directory.exists) for (const entry of directory.list()) {
          if (entry instanceof File && filename.test(entry.name) && !openFiles.has(entry.uri)) entry.delete();
        }
      } catch { /* The explicit export action reports unavailable storage. */ }
    }
    const auth = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user.id !== owner) {
        flight.current?.abort();
        setMessage("");
      }
    });
    const app = AppState.addEventListener("change", state => {
      if (state !== "active" && !sharing.current) flight.current?.abort();
    });
    return () => {
      alive.current = false;
      flight.current?.abort();
      auth.data.subscription.unsubscribe();
      app.remove();
    };
  }, [owner]);

  async function download() {
    if (Platform.OS === "web" || flight.current || !alive.current) return;
    const controller = new AbortController();
    flight.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    const active = () => alive.current && flight.current === controller && !controller.signal.aborted;
    let file: File | null = null;
    setBusy(true);
    setMessage("");
    try {
      requireNativeCapability(nativeEnvironment(), "data-export");
      const session = await readWithDeadline(getSession);
      const token = session.data.session?.access_token;
      if (session.error || session.data.session?.user.id !== owner || !token || !active()) throw Error();
      const verify = async () => {
        const identity = await readWithDeadline(() => supabase.auth.getUser(token));
        const latest = await readWithDeadline(getSession);
        if (identity.error || identity.data.user?.id !== owner || latest.error ||
            latest.data.session?.user.id !== owner || latest.data.session.access_token !== token || !active()) throw Error();
      };
      await verify();
      const data = await guardNativeRawHttp(() => rewardsRequest({
        endpoint, owner, action: { action: "export", value: null }, signal: controller.signal, getSession,
      }));
      const document = rewardsExportDocument(data);
      if (!await Sharing.isAvailableAsync()) throw Error();
      await verify();
      const directory = root();
      if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
      file = guardNativeFileAccess(() => new File(directory, "rewards-" + Crypto.randomUUID() + ".json"));
      openFiles.add(file.uri);
      file.create({ overwrite: false });
      file.write(JSON.stringify(document, null, 2));
      await verify();
      sharing.current = true;
      clearTimeout(timeout);
      const uri = file.uri;
      await guardNativeExternalAction(() => Sharing.shareAsync(uri, {
        mimeType: "application/json", UTI: "public.json", dialogTitle: "Save or share rewards data",
      }));
      if (active()) setMessage("Rewards data opened for saving.");
    } catch {
      if (alive.current && flight.current === controller) setMessage("Rewards export unavailable. Try again.");
    } finally {
      sharing.current = false;
      clearTimeout(timeout);
      if (file) {
        try { if (file.exists) file.delete(); }
        catch { if (alive.current) setMessage("Temporary export cleanup could not be confirmed."); }
        finally { openFiles.delete(file.uri); }
      }
      if (flight.current === controller) {
        flight.current = null;
        if (alive.current) setBusy(false);
      }
    }
  }

  if (Platform.OS === "web") return null;
  return <View style={{ gap: 9 }}>
    <Text accessibilityRole="header" style={{ color: theme.foreground, fontWeight: "800", fontSize: 18 }}>Your reward data</Text>
    <Text style={{ color: theme.muted }}>Save a copy of your own rewards activity and collection. This copy covers rewards only.</Text>
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy}
      onPress={() => void download()} style={{ minHeight: 44, justifyContent: "center" }}>
      <Text style={{ color: theme.accentText, fontWeight: "800" }}>{busy ? "Preparing…" : "Save rewards data"}</Text>
    </Pressable>
    {message ? <Text accessibilityLiveRegion="polite" style={{ color: theme.muted }}>{message}</Text> : null}
  </View>;
}
