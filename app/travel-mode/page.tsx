"use client";

// Travel Mode web parity with apps/mobile/app/account/travel-mode.tsx.
// The same table (public.native2_travel_preferences) is read and written
// the same way mobile does it: a direct Supabase select and an upsert on
// user_id, under the verified scope. Saving while disabled clears the
// saved country, exactly as on mobile. This is a private preference.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import TravelDirectory from "../../components/TravelDirectory";
import { supabase } from "../../lib/supabase";
import {
  isCountryCode,
  parseTravelPreference,
  travelPreferenceRow,
  type TravelPreference,
} from "../../lib/travel-mode";
import { verified, assertCurrentScope, type VerifiedScope } from "../../lib/verified-scope";
import VerifiedAccountBoundary from "../../components/VerifiedAccountBoundary";

type View =
  | { kind: "loading" }
  | { kind: "signed-out" }
  | { kind: "error"; message: string }
  | { kind: "ready" };

const FIELDS = "user_id,enabled,country_code,selection_mode";

export default function TravelModePage() {
  return <VerifiedAccountBoundary><PrivatePage /></VerifiedAccountBoundary>;
}
function PrivatePage() {
  const [view, setView] = useState<View>({ kind: "loading" });
  const [enabled, setEnabled] = useState(false);
  const [country, setCountry] = useState("");
  const [saved, setSaved] = useState<TravelPreference | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const scopeRef = useRef<VerifiedScope | null>(null);
  const pendingRef = useRef<AbortController | null>(null);

  async function load() {
    pendingRef.current?.abort();
    const controller = new AbortController();
    pendingRef.current = controller;
    setView({ kind: "loading" });
    setMessage("");
    const timeout = window.setTimeout(() => { if (pendingRef.current === controller) { controller.abort(); setView({kind:"error",message:"Travel preference is unavailable."}); } }, 15000);
    try {
      const scope = await verified();
      if (controller.signal.aborted) return;
      if (!scope) {
        scopeRef.current = null;
        setView({ kind: "signed-out" });
        return;
      }
      scopeRef.current = scope;
      const read = await supabase
        .from("native2_travel_preferences")
        .select(FIELDS)
        .eq("user_id", scope.owner)
        .setHeader("Authorization", scope.bearer)
        .abortSignal(controller.signal)
        .maybeSingle();
      if (controller.signal.aborted) return;
      await assertCurrentScope(scope);
      if (controller.signal.aborted) return;
      if (read.error || (read.data !== null && read.data?.user_id !== scope.owner)) throw new Error("Travel preference is unavailable.");
      const parsed = parseTravelPreference(read.data);
      if (read.data !== null && (!parsed || (parsed.enabled ? !parsed.countryCode || parsed.countryCode !== read.data.country_code : parsed.countryCode !== null))) throw new Error("Travel preference is unavailable.");
      if (parsed) {
        setEnabled(parsed.enabled);
        setCountry(parsed.countryCode ?? "");
        setSaved(parsed);
      } else {
        setEnabled(false);
        setCountry("");
        setSaved(null);
      }
      setView({ kind: "ready" });
    } catch {
      if (pendingRef.current === controller) setView({ kind: "error", message: "Travel preference is unavailable." });
    } finally {
      window.clearTimeout(timeout);
      if (pendingRef.current === controller) pendingRef.current = null;
    }
  }

  useEffect(() => {
    void load();
    return () => {
      pendingRef.current?.abort();
    };
  }, []);

  async function save() {
    const scope = scopeRef.current;
    if (!scope || busy || pendingRef.current) return;
    if (enabled && !isCountryCode(country)) {
      setMessage("Enter a two-letter country code, for example US.");
      return;
    }
    const controller = new AbortController();
    pendingRef.current = controller;
    const timeout = window.setTimeout(() => {
      if (pendingRef.current !== controller) return;
      controller.abort(); pendingRef.current = null; setBusy(false); setSaved(null);
      setView({kind:"error",message:"Save not confirmed. Reload before retrying."});
    },15000);
    setBusy(true);
    setMessage("");
    try {
      await assertCurrentScope(scope);
      if (controller.signal.aborted) return;
      const expected = travelPreferenceRow(scope.owner, enabled, country, new Date().toISOString());
      const savedRow = await supabase
        .from("native2_travel_preferences")
        .upsert(expected, { onConflict: "user_id" })
        .setHeader("Authorization", scope.bearer)
        .abortSignal(controller.signal)
        .select(FIELDS)
        .single();
      await assertCurrentScope(scope);
      if (pendingRef.current !== controller || controller.signal.aborted || savedRow.error || savedRow.data?.user_id !== scope.owner) throw new Error("Travel preference could not be saved.");
      const parsed = parseTravelPreference(savedRow.data);
      if (!parsed || parsed.enabled !== expected.enabled || parsed.countryCode !== expected.country_code || savedRow.data.country_code !== expected.country_code) throw new Error("Travel preference could not be saved.");
      setSaved(parsed);
      setEnabled(parsed.enabled);
      setCountry(parsed.countryCode ?? "");
      setMessage("Travel preference saved.");
    } catch {
      if (pendingRef.current === controller) {
        setSaved(null);
        setView({kind:"error",message:"Save not confirmed. Reload before retrying."});
      }
    } finally {
      window.clearTimeout(timeout);
      if (pendingRef.current === controller) { pendingRef.current = null; setBusy(false); }
    }
  }

  return (
    <main>
      <h1>Travel Mode</h1>
      <p>Travel Mode is a private preference. It follows the same manual country setting as the mobile app.</p>
      {view.kind === "loading" && <p>Loading your travel preference...</p>}
      {view.kind === "signed-out" && <p>Sign in to manage Travel Mode.</p>}
      {view.kind === "error" && (
        <div>
          <p>{view.message}</p>
          <button type="button" onClick={() => void load()}>Try again</button>
        </div>
      )}
      {view.kind === "ready" && (
        <div>
          <label>
            <input type="checkbox" checked={enabled} disabled={busy} onChange={(event) => {setEnabled(event.target.checked);if(!event.target.checked)setCountry("");}} />
            Enable manual Travel Mode
          </label>
          <label>
            Country code (for example US, AZ, PT)
            <input type="text" value={country} maxLength={2} disabled={busy||!enabled} autoCapitalize="characters" onChange={(event) => setCountry(event.target.value)} />
          </label>
          <p>Saving while disabled clears your saved country.</p>
          <button type="button" disabled={busy || (enabled && !isCountryCode(country))} onClick={() => void save()}>
            {busy ? "Saving..." : "Save travel preference"}
          </button>
          <button type="button" disabled={busy} onClick={() => void load()}>Reload preferences</button>
          {saved && (
            <p>Saved: Travel Mode {saved.enabled ? "on" : "off"}{saved.countryCode ? ", country " + saved.countryCode : ", no country saved"}.</p>
          )}
          <p>Browse the <Link href="/leagues">leagues directory</Link> or the country-specific catalog below.</p>
          {saved?.enabled && saved.countryCode && !busy && enabled && country.trim().toUpperCase()===saved.countryCode ? <TravelDirectory key={saved.countryCode} countryCode={saved.countryCode}/> : null}
        </div>
      )}
      {message && <p role="alert">{message}</p>}
    </main>
  );
}
