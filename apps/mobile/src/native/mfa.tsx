import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { readMfaState, sameAuthSessionToken, type MfaState } from "../../../../lib/auth/mfa-core";
import { supabase } from "../lib/supabase";
import { recordFreshSignIn } from "./lockPolicy";
import { useNetwork } from "./network";
type Snapshot = { owner: string | null; phase: "loading" | "ready" | "challenge" | "error"; state: MfaState | null; error: string };
const initial: Snapshot = { owner: null, phase: "loading", state: null, error: "" };
const Context = createContext({ ...initial, verifiedRevision: 0, retry: () => {} });
export function MfaSessionProvider({ userId, children }: { userId: string | null; children: ReactNode }) {
  const [snapshot, setSnapshot] = useState(initial); const [revision, setRevision] = useState(0); const [verifiedRevision, setVerifiedRevision] = useState(0);
  const verified = useRef<MfaState | null>(null);
  const observedToken = useRef<string | null>(null);
  const { offline } = useNetwork();
  const retry = useCallback(() => { setSnapshot({ owner: userId, phase: "loading", state: null, error: "" }); setRevision(value => value + 1); }, [userId]);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // The userId effect owns startup verification; INITIAL_SESSION is an
      // echo from each new subscription, not an additional security change.
      const token = session?.access_token ?? null;
      const previous = observedToken.current;
      observedToken.current = token;
      if (event === "INITIAL_SESSION") return;
      if (session?.user.id === userId && token && previous) {
        // Supabase can emit SIGNED_IN again when the same app session resumes.
        if (event === "SIGNED_IN" && token === previous) return;
        if ((event === "TOKEN_REFRESHED" || event === "SIGNED_IN") && sameAuthSessionToken(previous, token)) {
          setRevision(value => value + 1);
          return;
        }
      }
      // Keep this callback synchronous: auth work runs in the effect below.
      verified.current = null;
      if (event === "MFA_CHALLENGE_VERIFIED" && session?.user.id === userId) { recordFreshSignIn(userId); setVerifiedRevision(value => value + 1); }
      retry();
    });
    return () => data.subscription.unsubscribe();
  }, [retry, userId]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", state => { if (state === "active") setRevision(value => value + 1); });
    return () => listener.remove();
  }, []);
  useEffect(() => {
    let active = true;
    if (!userId) { setSnapshot({ owner: null, phase: "ready", state: null, error: "" }); return; }
    if (offline) {
      const known = verified.current;
      // Retain only a previously server-verified, in-memory identity during a
      // connection loss. Protected features still require online bootstrap.
      setSnapshot(known?.owner === userId && !known.required && known.expiresAt > Date.now() ? { owner: userId, phase: "ready", state: known, error: "" } : { owner: userId, phase: "error", state: null, error: "Reconnect to verify your security settings." });
      return;
    }
    const known = verified.current;
    // A foreground read must not introduce a new native presentation while a
    // verified session returns from Face ID or the App Store purchase sheet.
    // Auth events clear this proof synchronously; expiry and account changes
    // still conceal immediately. Server APIs retain authoritative checks.
    if (!(known?.owner === userId && !known.required && known.expiresAt > Date.now())) {
      setSnapshot({ owner: userId, phase: "loading", state: null, error: "" });
    }
    void readMfaState(supabase, userId).then(state => { if (active) { verified.current = state; setSnapshot({ owner: userId, phase: state.required ? "challenge" : "ready", state, error: "" }); } }).catch(() => { if (active) { verified.current = null; setSnapshot({ owner: userId, phase: "error", state: null, error: "Your security settings could not be verified. Please try again." }); } });
    return () => { active = false; };
  }, [userId, revision, offline]);
  const current = snapshot.owner === userId ? snapshot : { ...initial, owner: userId };
  return <Context.Provider value={{ ...current, verifiedRevision, retry }}>{children}</Context.Provider>;
}
export const useMfaSession = () => useContext(Context);
