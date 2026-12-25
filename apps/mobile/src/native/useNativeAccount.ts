import { reviewCohortHeaders } from "./reviewCohortClient";
import { nativeEnvironment } from "../lib/runtimeEnvironment.ts";
import { readReviewSession } from "../../../../lib/auth/apple-review-context";
import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { randomUUID } from "expo-crypto";
import { fetch as accountFetch } from "expo/fetch";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { AppState } from "react-native";
import { supabase } from "../lib/supabase";
import { useMfaSession } from "./mfa";
import { useNetwork } from "./network";
import { readWithDeadline } from "./readDeadline";
import { awaitAbortable } from "./awaitAbortable";
import { sameAuthSessionToken } from "../../../../lib/auth/mfa-core";
import { requestNativeAccount, loadNativeAccountForSession, NativeAccountEndpointUnavailable, NativeAccountEndpointError, type NativeAccount, type BootstrapStage, type RecordBootstrapStage, type ResponseOriginFailure } from "./accountClient";
const focusFreshnessMs = 15_000;
const runtime = nativeEnvironment();
const origin = runtime.apiOrigin?.trim() || "https://hoopcheck.online";
const guardedAccountFetch:typeof accountFetch=runtime.review?async(url,init)=>{
  const context=runtime.review!;
  if(typeof url!=="string"||url!==context.api+"/api/mobile/bootstrap")throw Error("Review account unavailable.");
  const headers=new Headers(init?.headers);
  const token=headers.get("authorization")?.match(/^Bearer ([^\s]{1,16384})$/i)?.[1];
  if(!token)throw Error("Review account unavailable.");
  const cohort=await reviewCohortHeaders(context,token,accountFetch,init?.signal??undefined);
  headers.set("x-hoopcheck-review-cohort",cohort["x-hoopcheck-review-cohort"]);
  return accountFetch(url,{...init,headers,credentials:"omit"});
}:accountFetch;
function useAccountRequest() {
  const [account, setAccount] = useState<NativeAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const generation = useRef(0);
  const pending = useRef<{ owner: string; generation: number } | null>(null);
  const lastCheck = useRef<{ owner: string; finishedAt: number; verified: boolean } | null>(null);
  const quietOwner = useRef<string | null>(null);
  const observedToken = useRef<string | null>(null);
  const { offline, revision } = useNetwork();
  const security = useMfaSession();
  const retry = useCallback(() => {
    generation.current++;
    pending.current = null;
    lastCheck.current = null;
    quietOwner.current = null;
    // Consumers must see a recheck, not a momentary absent membership.
    setLoading(true);
    setAccount(null);
    setRefresh(value => value + 1);
  }, []);
  const refreshVerified = useCallback((owner: string) => {
    quietOwner.current = owner;
    setRefresh(value => value + 1);
  }, []);
  const refreshOnFocus = useCallback(() => {
    if (pending.current?.owner === security.owner && pending.current.generation === generation.current) return;
    const checked = lastCheck.current;
    if (!offline && security.phase === "ready" && checked && checked.owner === security.owner
      && Date.now() - checked.finishedAt >= focusFreshnessMs) {
      if (checked.verified) refreshVerified(checked.owner);
      else retry();
    }
  }, [offline, refreshVerified, retry, security.owner, security.phase]);
  useEffect(() => {
    const refreshIfIdle = (checkFreshness: boolean) => {
      // A foreground notification during the same verified owner's startup
      // must not cancel and restart the account bootstrap already in progress.
      if (pending.current?.owner === security.owner && pending.current.generation === generation.current) return;
      const checked = lastCheck.current;
      if (checkFreshness && checked?.verified && checked.owner === security.owner && Date.now() - checked.finishedAt < focusFreshnessMs) return;
      if (!offline && security.phase === "ready" && security.owner) {
        if (checked?.verified && checked.owner === security.owner) refreshVerified(checked.owner);
        else retry();
      }
    };
    const listener = AppState.addEventListener("change", state => { if (state === "active") refreshIfIdle(true); });
    const refreshTimer = setInterval(() => { if (AppState.currentState === "active") refreshIfIdle(false); }, 15 * 60 * 1000);
    return () => { listener.remove(); clearInterval(refreshTimer); };
  }, [refreshVerified, retry, offline, security.owner, security.phase]);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const nextId = session?.user.id ?? null;
      const nextToken = session?.access_token ?? null;
      const previousToken = observedToken.current;
      observedToken.current = nextToken;
      const replacedSession = (event === "SIGNED_IN" || event === "TOKEN_REFRESHED")
        && previousToken && nextToken && !sameAuthSessionToken(previousToken, nextToken);
      if (event === "SIGNED_OUT" || event === "USER_UPDATED"
        || (event === "SIGNED_IN" && nextId !== security.owner) || replacedSession) retry();
    });
    return () => data.subscription.unsubscribe();
  }, [retry, security.owner]);
  useEffect(() => {
    let active = true;
    const current = generation.current;
    const requestIdentity = offline || security.phase !== "ready" || !security.owner ? null : { owner: security.owner, generation: current };
    pending.current = requestIdentity;
    // MFA and reachability resolve before this request is eligible. Do not
    // publish an artificial failure, start a timeout, or clear the loading UI
    // while the shared security provider is still restoring the session.
    if (!requestIdentity) {
      quietOwner.current = null;
      lastCheck.current = null;
      setAccount(null);
      setLoading(security.phase === "loading" && !offline);
      setError(offline ? "Reconnect to verify your account and membership."
        : security.phase === "error" ? security.error : "");
      return;
    }
    const keepVerifiedAccount = requestIdentity !== null && quietOwner.current === requestIdentity.owner;
    quietOwner.current = null;
    lastCheck.current = null;
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 15000);
    // All account reads share the same cancellation boundary, including
    // secure-storage calls that cannot themselves be interrupted.
    const readAccount = <T>(read: () => PromiseLike<T>, milliseconds = 10000) =>
      awaitAbortable(() => readWithDeadline(read, milliseconds), controller.signal, "Account verification timed out");
    if (!keepVerifiedAccount) {
      setAccount(null);
      setLoading(true);
    }
    setError("");
    let verified = false;
    let stage: BootstrapStage | "startup-security" = "startup-security";
    const serverReferences: string[] = [];
    let originFailure: ResponseOriginFailure | undefined;
    const recordStage: RecordBootstrapStage = value => { stage = value; };
    const load = async () => {
      try {
        const owner = requestIdentity.owner;
        // Validate the whole initial-session -> bearer request -> refreshed-session
        // sequence. Supabase may rotate the token while preserving this owner.
        const result = await loadNativeAccountForSession(
          owner,
          controller.signal,
          () => readAccount(() => supabase.auth.getSession()),
          () => readAccount(() => supabase.auth.refreshSession()),
          token => readAccount(() => {
            if(runtime.review && readReviewSession(runtime.review,token).owner!==owner)throw Error("Review account changed.");
            return requestNativeAccount(origin, token, controller.signal, guardedAccountFetch, recordStage, ref => serverReferences.push(ref), reason => { originFailure = reason; });
          }, 15000),
          recordStage,
        );
        verified = true;
        if (active && current === generation.current) setAccount(result);
      } catch (failure) {
        if (active && current === generation.current) {
          setAccount(null);
          const reference = serverReferences.at(-1) ?? randomUUID();
          const diagnostic = {
            reference, serverReferences,
            stage, originFailure: stage === "response-origin" ? originFailure : undefined, securityPhase: security.phase, offline, timedOut: controller.signal.aborted,
            iosBuild: /^\d{1,10}$/.test(Constants.platform?.ios?.buildNumber ?? "") ? Constants.platform?.ios?.buildNumber : null,
            updateId: Updates.updateId, runtimeVersion: /^[a-f0-9]{40}$/i.test(Updates.runtimeVersion ?? "") ? Updates.runtimeVersion : null,
            embedded: Updates.isEmbeddedLaunch, emergency: Updates.isEmergencyLaunch,
          };
          console.warn("[account-verification]", diagnostic);
          const message = offline ? "Reconnect to verify your account and membership."
            : controller.signal.aborted ? "Account verification timed out. Retry when your connection is stable."
            : failure instanceof NativeAccountEndpointUnavailable || failure instanceof NativeAccountEndpointError ? failure.message
            : "Your account could not be verified. Try again or sign in again.";
          setError(`${message}\nSupport reference: ${reference}`);
        }
      } finally {
        if (pending.current === requestIdentity) pending.current = null;
        clearTimeout(deadline);
        controller.abort();
        if (active && current === generation.current) {
          if (!offline && security.phase === "ready" && security.owner) {
            lastCheck.current = { owner: security.owner, finishedAt: Date.now(), verified };
          }
          setLoading(false);
        }
      }
    };
    void load();
    return () => { active = false; if (pending.current === requestIdentity) pending.current = null; clearTimeout(deadline); controller.abort(); };
  }, [offline, revision, refresh, security.phase, security.owner, security.error]);
  // The security owner can change before the account request effect runs.
  // Never render the previous account's entitlements or private workspace grants.
  const verifiedAccount = !offline && security.phase === "ready" && account?.user.id === security.owner ? account : null;
  const verifying = loading || (!offline && (security.phase === "loading" || (security.phase === "ready" && Boolean(security.owner) && !account && !error)));
  return useMemo(() => ({ account: verifiedAccount, loading: verifying, error, retry, refreshOnFocus }),
    [verifiedAccount, verifying, error, retry, refreshOnFocus]);
}

const AccountContext = createContext<ReturnType<typeof useAccountRequest>>({ account: null, loading: true, error: "", retry: () => {}, refreshOnFocus: () => {} });
export function NativeAccountProvider({ children }: { children: ReactNode }) {
  const value = useAccountRequest();
  // Profile details stay press-in/in-flight only. Warming an unused own
  // profile on every bootstrap competes with Home and cannot be reused after
  // the in-flight-only handoff completes.
  return createElement(AccountContext.Provider, { value }, children);
}
export function useNativeAccount() { return useContext(AccountContext); }
