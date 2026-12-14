"use client";

// Dedicated Watchlist page. It lists the signed-in user own entries from
// public.user_watchlists through app/api/watchlist, resolves each target
// to its team, coach or league name, and reuses components/WatchButton
// for the per-target follow and alert toggles. Nothing here writes to
// the table directly; the route pins every read and write to the caller.
import { useEffect, useRef, useState } from "react";
import WatchButton from "../../components/WatchButton";
import { verified, assertCurrentScope, type VerifiedScope } from "../../lib/verified-scope";
import VerifiedAccountBoundary from "../../components/VerifiedAccountBoundary";
import { watchlistTargetPath } from "../../lib/watchlist-list";
import {requestWatchlist,parseWatchlist,confirmWatchlistReadback,type WatchEntry} from "../../apps/mobile/src/native/watchlistClient";

type WatchlistEntry = WatchEntry;

type View =
  | { kind: "loading" }
  | { kind: "signed-out" }
  | { kind: "error"; message: string }
  | { kind: "ready" };

export default function WatchlistPage() {
  return <VerifiedAccountBoundary><PrivatePage /></VerifiedAccountBoundary>;
}
function PrivatePage() {
  const [view, setView] = useState<View>({ kind: "loading" });
  const [entries, setEntries] = useState<WatchlistEntry[]>([]);
  const [removing, setRemoving] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const scopeRef = useRef<VerifiedScope | null>(null);
  const pendingRef = useRef<AbortController | null>(null);

  async function load() {
    pendingRef.current?.abort();
    const controller = new AbortController();
    pendingRef.current = controller;
    setView({ kind: "loading" });
    setMessage("");
    const timeout = window.setTimeout(() => { if (pendingRef.current === controller) { controller.abort(); setView({kind:"error",message:"Watchlist is unavailable."}); } }, 15000);
    try {
      const scope = await verified();
      if (controller.signal.aborted) return;
      if (!scope) {
        scopeRef.current = null;
        setView({ kind: "signed-out" });
        return;
      }
      scopeRef.current = scope;
      const response = await fetch("/api/watchlist", {
        headers: { Authorization: scope.bearer },
        signal: controller.signal, redirect:"error", cache:"no-store",
      });
      const body = await response.json().catch(() => null);
      await assertCurrentScope(scope);
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setView({ kind: "error", message: typeof body?.error === "string" ? body.error : "Watchlist is unavailable." });
        return;
      }
      const list = parseWatchlist(body);
      setEntries(list);
      setView({ kind: "ready" });
    } catch {
      if (!controller.signal.aborted) setView({ kind: "error", message: "Watchlist is unavailable." });
    } finally {
      window.clearTimeout(timeout);
      if(pendingRef.current===controller) pendingRef.current=null;
    }
  }

  useEffect(() => {
    void load();
    return () => {
      pendingRef.current?.abort();
    };
  }, []);

  async function remove(entryId: string) {
    const scope = scopeRef.current;
    const entry=entries.find(row=>row.id===entryId);
    if (!scope || !entry || removing || pendingRef.current) return;
    const controller = new AbortController();
    pendingRef.current = controller;
    function showUnconfirmedRemoval() {
      setEntries([]);
      setView({kind:"error",message:"Removal not confirmed. Reload before retrying."});
    }
    const timeout=window.setTimeout(()=>{
      if(pendingRef.current!==controller)return;
      controller.abort();
      pendingRef.current=null;
      setRemoving(null);
      showUnconfirmedRemoval();
    },15000);
    setRemoving(entryId);
    setMessage("");
    try {
      await assertCurrentScope(scope);
      if(controller.signal.aborted)return;
      const response = await fetch("/api/watchlist?id=" + encodeURIComponent(entryId), {
        method: "DELETE",
        headers: { Authorization: scope.bearer },
        signal:controller.signal, redirect:"error", cache:"no-store",
      });
      await assertCurrentScope(scope);
      if(controller.signal.aborted)throw new Error("Removal unconfirmed");
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        if(controller.signal.aborted)return;
        setMessage(typeof body?.error === "string" ? body.error : "Could not remove this entry.");
        return;
      }
      const result=await response.json();
      await assertCurrentScope(scope);
      if(controller.signal.aborted||result?.deleted!==true)throw new Error("Removal unconfirmed");
      const readback=await requestWatchlist(window.location.origin,scope.bearer.slice(7),{kind:"read-target",targetType:entry.targetType,targetId:entry.targetId},controller.signal);
      await assertCurrentScope(scope);
      if(controller.signal.aborted||!confirmWatchlistReadback({kind:"remove",id:entryId},entry,[],readback))throw new Error("Removal unconfirmed");
      setEntries((current) => current.filter((entry) => entry.id !== entryId));
    } catch {
      if(pendingRef.current===controller&&!controller.signal.aborted)showUnconfirmedRemoval();
    } finally {
      window.clearTimeout(timeout);
      if(pendingRef.current===controller){pendingRef.current=null;setRemoving(null);}
    }
  }

  return (
    <main>
      <h1>Watchlist</h1>
      <p>Teams, coaches and leagues you follow. Alerts are managed on each entry.</p>
      {view.kind === "loading" && <p>Loading your watchlist...</p>}
      {view.kind === "signed-out" && <p>Sign in to see your watchlist.</p>}
      {view.kind === "error" && (
        <div>
          <p>{view.message}</p>
          <button type="button" onClick={() => void load()}>Try again</button>
        </div>
      )}
      {view.kind === "ready" && entries.length === 0 && (
        <p>Your watchlist is empty. Follow a team, coach or league to see it here.</p>
      )}
      {view.kind === "ready" && entries.length > 0 && (
        <ul>
          {entries.map((entry) => (
            <li key={entry.id}>
              <div>
                {entry.targetName&&(entry.targetType!=="team"||entry.targetSide)?<a href={watchlistTargetPath(entry.targetType, entry.targetId,entry.targetSide)}>{entry.targetName}</a>:<span>{entry.targetName ?? entry.targetId}</span>}
                <span> {entry.targetType}</span>
              </div>
              <WatchButton targetType={entry.targetType} targetId={entry.targetId} targetName={entry.targetName ?? entry.targetId} />
              <button type="button" disabled={removing !== null} onClick={() => void remove(entry.id)}>
                {removing === entry.id ? "Removing..." : "Remove"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {message && <p role="alert">{message}</p>}
    </main>
  );
}
