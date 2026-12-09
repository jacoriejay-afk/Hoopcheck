"use client";

// Arena Check-in web journey on top of the existing native2 route
// app/api/native2/arena-checkin. The page only asks for a game id, shows
// the server-verified venue, takes an explicit consent checkbox and
// submits the check-in. Venue verification, eligibility and the consent
// decision stay on the server (the transactional RPC). This page sends
// no location and never overrides the verified venue.
import { useEffect, useRef, useState } from "react";
import {
  arenaCheckinPayload,
  isUuid,
  arenaVenueLookupPayload,
  parseArenaStatus,
  type ArenaCheckinStatus,
} from "../../lib/arena-checkin";
import { verified, assertCurrentScope, type VerifiedScope } from "../../lib/verified-scope";
import VerifiedAccountBoundary from "../../components/VerifiedAccountBoundary";
import ArenaSelfCheckinPanel from "../../components/ArenaSelfCheckinPanel";

type Venue = { gameId: string; venueId: string; venueName: string };

export default function ArenaCheckinPage() {
  return <VerifiedAccountBoundary><PrivatePage /></VerifiedAccountBoundary>;
}
function PrivatePage() {
  const [signedIn, setSignedIn] = useState(false);
  const [gameId, setGameId] = useState("");
  const [venue, setVenue] = useState<Venue | null>(null);
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<ArenaCheckinStatus | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const scopeRef = useRef<VerifiedScope | null>(null);
  const pendingRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const scope = await verified();
        if (!mounted) return;
        scopeRef.current = scope;
        setSignedIn(scope !== null);
      } catch {
        if (mounted) setSignedIn(false);
      }
    })();
    return () => { mounted = false; scopeRef.current = null; pendingRef.current?.abort(); };
  }, []);

  async function post(body: Record<string, unknown>): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null }> {
    const scope = scopeRef.current;
    if (!scope || pendingRef.current) throw new Error("Sign in required.");
    const controller = new AbortController();
    pendingRef.current = controller;
    const timeout = window.setTimeout(() => controller.abort(),15000);
    try {
      await assertCurrentScope(scope);
      if (controller.signal.aborted) throw new Error("Request cancelled.");
      const response = await fetch("/api/native2/arena-checkin", {
        method: "POST",
        headers: { Authorization: scope.bearer, "Content-Type": "application/json" },
        body: JSON.stringify(body), signal:controller.signal, redirect:"error", cache:"no-store",
      });
      const data = await response.json().catch(() => null);
      await assertCurrentScope(scope);
      if (controller.signal.aborted || scopeRef.current !== scope) throw new Error("Request cancelled.");
      return { ok: response.ok, status: response.status, data: data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : null };
    } finally {
      window.clearTimeout(timeout);
      if (pendingRef.current === controller) pendingRef.current = null;
    }
  }

  async function findVenue() {
    if (busy || pendingRef.current) return;
    const payload = arenaVenueLookupPayload(gameId);
    if (!payload) {
      setMessage("Enter a valid game id.");
      return;
    }
    setBusy(true);
    setMessage("");
    setVenue(null);
    setConsent(false);
    setStatus(null);
    try {
      const result = await post(payload);
      if (!result.ok) {
        if (result.status === 404) setMessage("No venue is listed for this game, or Arena Check-in is not enabled.");
        else if (result.status === 503) setMessage("Arena Check-in is unavailable right now.");
        else setMessage(typeof result.data?.error === "string" ? result.data.error : "Venue lookup failed.");
        return;
      }
      if (result.data?.gameId === payload.gameId && typeof result.data?.venueId === "string" && isUuid(result.data.venueId) && typeof result.data.venueName === "string" && result.data.venueName.trim() && result.data.venueName.length <= 160) {
        setVenue({ gameId:payload.gameId, venueId: result.data.venueId, venueName: result.data.venueName });
        setMessage("Venue verified for this game.");
      } else {
        setMessage("Venue lookup failed.");
      }
    } catch {
      setMessage("Venue lookup failed.");
    } finally {
      setBusy(false);
    }
  }

  async function checkIn() {
    if (busy || pendingRef.current) return;
    if (!venue || venue.gameId !== gameId.trim()) {
      setMessage("Find the venue for this game first.");
      return;
    }
    const payload = arenaCheckinPayload(gameId, venue.venueId, consent);
    if (!payload) {
      setMessage("Confirm the consent checkbox to check in.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const result = await post(payload);
      if (!result.ok) {
        if (result.status === 409) setMessage("The venue does not match this game, or this check-in was not accepted.");
        else if (result.status === 503) setMessage("Arena Check-in is unavailable right now.");
        else setMessage(typeof result.data?.error === "string" ? result.data.error : "Check-in failed.");
        return;
      }
      const parsed = result.data?.gameId === payload.gameId && result.data?.venueId === payload.venueId ? parseArenaStatus(result.data?.status) : null;
      if (!parsed) {
        setMessage("Check-in failed.");
        return;
      }
      setStatus(parsed);
      setMessage("Check-in recorded: " + parsed + ".");
    } catch {
      setConsent(false);
      setVenue(null);
      setMessage("Check-in not confirmed. Review your attendance status before retrying.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>Arena Check-in</h1>
      <p>Record your game attendance. Verified attendance requires a confirmed venue and authorized review. This page sends no location.</p>
      {!signedIn && <p>Sign in to check in at an arena.</p>}
      {signedIn && (
        <div>
          <label>
            Game id
            <input type="text" value={gameId} disabled={busy} onChange={(event) => { setGameId(event.target.value); setVenue(null); setConsent(false); setStatus(null); setMessage(""); }} />
          </label>
          <ArenaSelfCheckinPanel gameId={gameId}/>
          <h2>Verified Check-in</h2>
          <button type="button" disabled={busy} onClick={() => void findVenue()}>Find venue</button>
          {venue && (
            <div>
              <p>Venue: {venue.venueName}</p>
              <p>Venue id: {venue.venueId}</p>
              <label>
                <input type="checkbox" checked={consent} disabled={busy} onChange={(event) => setConsent(event.target.checked)} />
                I confirm I am at this venue and consent to this check-in being recorded.
              </label>
              <button type="button" disabled={busy || !consent || status !== null} onClick={() => void checkIn()}>
                {busy ? "Checking in..." : "Check in"}
              </button>
            </div>
          )}
          {status && (
            <p>Check-in status: {status}. {status === "pending" ? "An operator reviews it when needed." : status === "verified" ? "Your attendance is verified." : "This check-in was not accepted."}</p>
          )}
        </div>
      )}
      {message && <p role="alert">{message}</p>}
    </main>
  );
}
