import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { supabase } from "../lib/supabase";
import { useMfaSession } from "./mfa";
import { useNetwork } from "./network";
import { readWithDeadline } from "./readDeadline";
import { awaitAbortable } from "./awaitAbortable";
import { requestNativeAccount, NativeAccountEndpointUnavailable, NativeAccountEndpointError, sessionBelongsToAccount, type NativeAccount } from "./accountClient";
const focusFreshnessMs = 15_000;
const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";
function useAccountRequest() {
  const [account, setAccount] = useState<NativeAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const generation = useRef(0);
  const pending = useRef<{ owner: string; generation: number } | null>(null);
  const lastCheck = useRef<{ owner: string; finishedAt: number } | null>(null);
  const { offline, revision } = useNetwork();
  const security = useMfaSession();
  const retry = useCallback(() => {
    generation.current++;
    pending.current = null;
    lastCheck.current = null;
    setAccount(null);
    setRefresh(value => value + 1);
  }, []);
  const refreshOnFocus = useCallback(() => {
    const checked = lastCheck.current;
    if (!offline && security.phase === "ready" && checked && checked.owner === security.owner
      && Date.now() - checked.finishedAt >= focusFreshnessMs) retry();
  }, [offline, retry, security.owner, security.phase]);
  useEffect(() => {
    const refreshIfIdle = () => {
      // A foreground notification during the same verified owner's startup
      // must not cancel and restart the account bootstrap already in progress.
      if (pending.current?.owner === security.owner && pending.current.generation === generation.current) return;
      if (!offline && security.phase === "ready" && security.owner) retry();
    };
    const listener = AppState.addEventListener("change", state => { if (state === "active") refreshIfIdle(); });
    const refreshTimer = setInterval(() => { if (AppState.currentState === "active") refreshIfIdle(); }, 15 * 60 * 1000);
    return () => { listener.remove(); clearInterval(refreshTimer); };
  }, [retry, offline, security.owner, security.phase]);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Token refreshes and initial session broadcasts are not account changes.
      // They previously invalidated the verified account and flashed skeletons.
      const nextId = session?.user.id ?? null;
      if (event === "SIGNED_OUT" || event === "USER_UPDATED"
        || (event === "SIGNED_IN" && nextId !== security.owner)) retry();
    });
    return () => data.subscription.unsubscribe();
  }, [retry, security.owner]);
  useEffect(() => {
    let active = true;
    const current = generation.current;
    const requestIdentity = !offline && security.phase === "ready" && security.owner ? { owner: security.owner, generation: current } : null;
    pending.current = requestIdentity;
    lastCheck.current = null;
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 15000);
    // All account reads share the same cancellation boundary, including
    // secure-storage calls that cannot themselves be interrupted.
    const readAccount = <T>(read: () => PromiseLike<T>, milliseconds = 10000) =>
      awaitAbortable(() => readWithDeadline(read, milliseconds), controller.signal, "Account verification timed out");
    setAccount(null); setError(""); setLoading(true);
    const load = async () => {
      try {
        if (offline) throw new Error("Offline");
        if (security.phase !== "ready") throw new Error("Finish security verification first");
        const { data, error: sessionError } = await readAccount(() => supabase.auth.getSession());
        if (sessionError || !data.session || data.session.user.id !== security.owner) throw new Error("Missing session");
        const token = data.session.access_token;
        if (controller.signal.aborted) throw new Error("Account verification timed out");
        const result = await readAccount(() => requestNativeAccount(origin, token, controller.signal), 15000);
        const latest = await readAccount(() => supabase.auth.getSession());
        // Supabase may rotate access_token while the bootstrap request is in
        // flight. The bearer token used for that request is valid for that
        // request; verify stable user ownership, not token-string equality.
        if (controller.signal.aborted || latest.error || !sessionBelongsToAccount(latest.data.session, security.owner) || result.user.id !== data.session.user.id) throw new Error("Account session changed");
        if (active && current === generation.current) setAccount(result);
      } catch (failure) {
        if (active && current === generation.current) {
          const message = offline ? "Reconnect to verify your account and membership."
            : controller.signal.aborted ? "Account verification timed out. Retry when your connection is stable."
            : failure instanceof NativeAccountEndpointUnavailable || failure instanceof NativeAccountEndpointError ? failure.message
            : "Your account could not be verified. Try again or sign in again.";
          setError(message);
        }
      } finally {
        if (pending.current === requestIdentity) pending.current = null;
        clearTimeout(deadline);
        controller.abort();
        if (active && current === generation.current) {
          if (!offline && security.phase === "ready" && security.owner) {
            lastCheck.current = { owner: security.owner, finishedAt: Date.now() };
          }
          setLoading(false);
        }
      }
    };
    void load();
    return () => { active = false; if (pending.current === requestIdentity) pending.current = null; clearTimeout(deadline); controller.abort(); };
  }, [offline, revision, refresh, security.phase, security.owner]);
  // The security owner can change before the account request effect runs.
  // Never render the previous account's entitlements or private workspace grants.
  const verifiedAccount = !offline && security.phase === "ready" && account?.user.id === security.owner ? account : null;
  return useMemo(() => ({ account: verifiedAccount, loading, error, retry, refreshOnFocus }),
    [verifiedAccount, loading, error, retry, refreshOnFocus]);
}

const AccountContext = createContext<ReturnType<typeof useAccountRequest>>({ account: null, loading: true, error: "", retry: () => {}, refreshOnFocus: () => {} });
export function NativeAccountProvider({ children }: { children: ReactNode }) {
  const value = useAccountRequest();
  return createElement(AccountContext.Provider, { value }, children);
}
export function useNativeAccount() { return useContext(AccountContext); }
