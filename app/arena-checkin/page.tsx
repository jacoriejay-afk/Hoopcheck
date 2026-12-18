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
import ArenaNearbyTeams from "../../components/ArenaNearbyTeams";

type Venue = { gameId: string; venueId: string; venueName: string };
type GameOption = {gameId:string;homeName:string;awayName:string;leagueName:string|null;tipoff:string|null};
const selfEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_ARENA_SELF_CHECKIN_ENABLED==="true";
function parseGameOptions(value:unknown):GameOption[]{
 if(!Array.isArray(value)||value.length>100)throw Error("Game list unavailable");
 return value.map(g=>{
  if(!g||typeof g!=="object"||!isUuid(g.gameId)||typeof g.homeName!=="string"||typeof g.awayName!=="string"||(g.leagueName!==null&&typeof g.leagueName!=="string")||(g.tipoff!==null&&(typeof g.tipoff!=="string"||!Number.isFinite(Date.parse(g.tipoff)))))throw Error("Game list unavailable");
  return {gameId:g.gameId,homeName:g.homeName,awayName:g.awayName,leagueName:g.leagueName,tipoff:g.tipoff};
 });
}

export default function ArenaCheckinPage() {
  return <VerifiedAccountBoundary><PrivatePage /></VerifiedAccountBoundary>;
}
function PrivatePage() {
  const [signedIn, setSignedIn] = useState(false);
  const [gameId, setGameId] = useState("");
  const [games,setGames]=useState<GameOption[]>([]);
  const [gameListMessage,setGameListMessage]=useState("");
  const [gameListLoaded,setGameListLoaded]=useState(false);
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

  async function post(body: Record<string, unknown>, endpoint:"verified"|"self"="verified"): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null }> {
    const scope = scopeRef.current;
    if (!scope || pendingRef.current) throw new Error("Sign in required.");
    const controller = new AbortController();
    pendingRef.current = controller;
    const timeout = window.setTimeout(() => controller.abort(),15000);
    try {
      await assertCurrentScope(scope);
      if (controller.signal.aborted) throw new Error("Request cancelled.");
      const response = await fetch(endpoint==="self"?"/api/native2/arena-self-checkin":"/api/native2/arena-checkin", {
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

  function chooseGame(id:string){
    setGameId(id);setVenue(null);setConsent(false);setStatus(null);setMessage("");
  }
  async function loadGames(){
    if(!selfEnabled||busy||pendingRef.current)return;
    setBusy(true);setGameListMessage("");setGameListLoaded(false);setGames([]);
    try{
      const result=await post({action:"eligible"},"self");
      if(!result.ok||result.data?.mode!=="self_reported")throw Error("Unavailable");
      const options=parseGameOptions(result.data.games);
      setGames(options);setGameListLoaded(true);
      setGameListMessage(options.length===0?"No eligible games right now.":result.data.limited===true?"Showing the first 100 eligible games.": "");
    }catch{setGameListMessage("Eligible games are unavailable. Refresh to try again.");}
    finally{setBusy(false);}
  }
  useEffect(()=>{
    if(signedIn&&selfEnabled)void loadGames();
    // The account boundary remounts this view on authentication transitions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[signedIn]);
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
        setMessage("Venue confirmed for this game. Attendance is not verified yet.");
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
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <header className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-widest opacity-70">Game day · Attendance</p>
        <h1 className="text-2xl font-bold">Arena Check-in</h1>
        <p>Choose how to record your attendance. Only approved venue evidence can produce verified attendance. Check-in does not use your device location.</p>
      </header>
      {signedIn&&<ArenaNearbyTeams/>}
      {signedIn&&<nav aria-label="Attendance modes" className="grid gap-3 sm:grid-cols-3">
        <article className="space-y-2 rounded-xl border border-current/20 p-3">
          <h2 className="font-bold">Personal Check-in</h2>
          <p className="text-sm">Unlisted game · Private · Unverified</p>
          {(process.env.NEXT_PUBLIC_HOOPCHECK_ARENA_PERSONAL_CHECKIN_ENABLED==="true"||process.env.NEXT_PUBLIC_HOOPCHECK_ARENA_PERSONAL_PRIVACY_ENABLED==="true")?<a className="btn" href="/arena-personal">Personal Check-in &amp; privacy</a>:<p className="text-sm opacity-70">Not enabled</p>}
        </article>
        <article className="space-y-2 rounded-xl border border-current/20 p-3">
          <h2 className="font-bold">Self Check-in</h2>
          <p className="text-sm">Listed game · Private · Unverified</p>
          {selfEnabled?<a className="btn" href="#listed-attendance">Choose a listed game</a>:<p className="text-sm opacity-70">Not enabled</p>}
        </article>
        <article className="space-y-2 rounded-xl border border-current/20 p-3">
          <h2 className="font-bold">Verified Check-in</h2>
          <p className="text-sm">Authorized venue · Evidence required</p>
          <a className="btn" href="#verified-attendance">Check venue availability</a>
        </article>
      </nav>}
      {signedIn&&process.env.NEXT_PUBLIC_HOOPCHECK_ARENA_SELF_PRIVACY_ENABLED==="true"&&<a className="btn" href="/account/attendance-privacy">Listed-game attendance privacy</a>}
      {!signedIn && <p>Sign in to check in at an arena.</p>}
      {signedIn && (
        <div>
          {selfEnabled?<section id="listed-attendance" className="my-4 space-y-3 rounded-2xl border border-current/15 p-4">
            <h2 className="font-bold">Choose your game</h2>
            <label className="block">Eligible games
              <select className="block w-full rounded-xl border border-current/30 bg-transparent p-3" value={gameId} disabled={busy||!gameListLoaded||games.length===0} onChange={event=>chooseGame(event.target.value)}>
                <option value="">Select a game</option>
                {games.map(game=><option key={game.gameId} value={game.gameId}>{game.homeName} vs {game.awayName}{game.leagueName?" · "+game.leagueName:""}{game.tipoff?" · "+new Date(game.tipoff).toLocaleString():""}</option>)}
              </select>
            </label>
            <button type="button" className="rounded-xl border border-current px-4 py-2" disabled={busy} onClick={()=>void loadGames()}>Refresh eligible games</button>
            {gameListMessage&&<p role="status">{gameListMessage}</p>}
          </section>:<label>
            Game id
            <input type="text" value={gameId} disabled={busy} onChange={(event) => chooseGame(event.target.value)} />
          </label>}
          <ArenaSelfCheckinPanel gameId={gameId}/>
          <h2 id="verified-attendance" className="text-lg font-bold">Verified Check-in</h2>
          <p className="text-sm">Restricted to games with a confirmed venue and authorized evidence review. Submitting a request does not verify attendance.</p>
          <button type="button" disabled={busy} onClick={() => void findVenue()}>Find venue</button>
          {venue && (
            <div>
              <p>Venue: {venue.venueName}</p>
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
