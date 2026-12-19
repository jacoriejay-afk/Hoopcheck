import { traceFlow } from "./telemetry";
import { AppState, Platform } from "react-native";
import { resetDirectoryPerformance } from "./directoryPerformance";
import NetInfo from "@react-native-community/netinfo";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "../lib/supabase";
import { clearLegacyPlayerDirectoryCache, clearPublicCache, readCache, writeCache } from "./cache";
import { readWithDeadline } from "./readDeadline";

const Context = createContext({ offline: false, revision: 0, directoryRevision:0 });
export function NetworkProvider({ children }: { children: ReactNode }) {
  const [network, setNetwork] = useState({ offline: false, revision: 0 });
  const [directoryRevision,setDirectoryRevision]=useState(0);
  useEffect(() => {
    let pending: ReturnType<typeof setTimeout> | undefined;
    const apply = (offline: boolean) => setNetwork(previous => previous.offline === offline ? previous : { offline, revision: previous.offline && !offline ? previous.revision + 1 : previous.revision });
    // iOS may report a transient failed internet probe during resume. A
    // definite disconnected link is immediate; a failed probe on an
    // attached link is confirmed briefly before replacing the current UI.
    const unsubscribe = NetInfo.addEventListener(state => {
      clearTimeout(pending);
      if (state.isConnected === false) { apply(true); return; }
      if (state.isInternetReachable !== false) { apply(false); return; }
      pending = setTimeout(() => apply(true), 650);
    });
    return () => { clearTimeout(pending); unsubscribe(); };
  }, []);
  useEffect(() => {
    void clearLegacyPlayerDirectoryCache().catch(()=>{});
    let owner:string|null|undefined;
    const { data } = supabase.auth.onAuthStateChange((event,session) => {
      const next = session?.user.id??null;
      if (event === "SIGNED_OUT" || (owner!==undefined&&next!==owner)) { resetDirectoryPerformance(true);setDirectoryRevision(v=>v+1); void clearPublicCache().catch(() => {}); }
      owner=next;
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    let backgrounded = AppState.currentState === "background";
    const subscription = AppState.addEventListener("change", state => {
      if (state === "background") backgrounded = true;
      if (state !== "active" || !backgrounded) return;
      backgrounded = false;
      // iOS can miss reachability changes while suspended. Refresh broadcasts
      // the new state to the listener above, which wakes paused account reads.
      void NetInfo.refresh().catch(() => {});
    });
    return () => subscription.remove();
  }, []);
  const context=useMemo(()=>({...network,directoryRevision}),[network,directoryRevision]);
  return <Context.Provider value={context}>{children}</Context.Provider>;
}
export const useNetwork = () => useContext(Context);
export async function requireOnline() {
  const state = await readWithDeadline(() => NetInfo.fetch()).catch(() => { throw new Error("Connection could not be checked. Try again before submitting."); });
  if (state.isConnected === false || state.isInternetReachable === false) throw new Error("You’re offline. Nothing was sent. Reconnect and submit again; your text stays here.");
}

// Only public directory/profile queries. Never wrap reviews or entitlement results.
export function useCachedRead() {
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const read = useCallback(async <T,>(key: string, request: () => PromiseLike<{ data: T | null; error: unknown }>): Promise<{ data: T | null; error: unknown }> => {
    const changedAccount = () => ({ data: null, error: new Error("Account changed. Reload this page to continue.") });
    try {
      // Reachability is independent of the identity read. Do not start the
      // public query or expose cached rows until both finish and the owner matches.
      const [initial, state] = await Promise.all([
        readWithDeadline(() => supabase.auth.getSession()),
        readWithDeadline(() => NetInfo.fetch()),
      ]);
      if (initial.error) return changedAccount();
      const owner = initial.data.session?.user.id ?? null;
      const token = initial.data.session?.access_token ?? null;
      const scopedKey = `${owner ?? "anonymous"}:${key}`;
      const sameAccount = async () => {
        const current = await readWithDeadline(() => supabase.auth.getSession());
        return !current.error && (current.data.session?.user.id ?? null) === owner && (current.data.session?.access_token ?? null) === token;
      };
      if (!await sameAccount()) return changedAccount();
      if (state.isConnected === false || state.isInternetReachable === false) {
        const cached = await readWithDeadline(() => readCache<T>(scopedKey));
        if (!await sameAccount()) return changedAccount();
        setSavedAt(cached?.savedAt ?? null);
        return cached ? { data: cached.data, error: null } : { data: null, error: new Error("No saved data is available. Reconnect to load this page.") };
      }
      const flow = key.includes(":profile:") ? (key.startsWith("teams:") ? "team" : key.startsWith("leagues:") ? "league" : "profile") : "directory";
      const result = await readWithDeadline(() => traceFlow(flow, async () => await request()), 15000);
      if (!await sameAccount()) return changedAccount();
      // The account/token fence above still runs before either publishing or caching.
      // Optional public-cache persistence must not delay a successful online read.
      if (!result.error) void writeCache(scopedKey, result.data).catch(() => {});
      setSavedAt(null);
      return result;
    } catch { return { data: null, error: new Error("Could not load data. Please try again.") }; }
  }, []);
  return { read, savedAt };
}
