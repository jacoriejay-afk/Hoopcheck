"use client";

// Dedicated Watchlist page. It lists the signed-in user own entries from
// public.user_watchlists through app/api/watchlist, resolves each target
// to its team, coach or league name, and reuses components/WatchButton
// for the per-target follow and alert toggles. Nothing here writes to
// the table directly; the route pins every read and write to the caller.
import { useEffect, useRef, useState } from "react";
import WatchButton from "../../components/WatchButton";
import { verified, type VerifiedScope } from "../../lib/verified-scope";
import { watchlistTargetPath } from "../../lib/watchlist-list";

type WatchlistEntry = {
  id: string;
  targetType: "team" | "coach" | "league";
  targetId: string;
  targetName: string | null;
  notify: boolean;
  follow: boolean;
  createdAt: string;
};

type View =
  | { kind: "loading" }
  | { kind: "signed-out" }
  | { kind: "error"; message: string }
  | { kind: "ready" };

export default function WatchlistPage() {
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
    const timeout = window.setTimeout(() => controller.abort(), 15000);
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
        signal: controller.signal,
      });
      const body = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setView({ kind: "error", message: typeof body?.error === "string" ? body.error : "Watchlist is unavailable." });
        return;
      }
      const list = Array.isArray(body?.entries) ? (body.entries as WatchlistEntry[]) : [];
      setEntries(list);
      setView({ kind: "ready" });
    } catch {
      if (!controller.signal.aborted) setView({ kind: "error", message: "Watchlist is unavailable." });
    } finally {
      window.clearTimeout(timeout);
    }
  }

  useEffect(() => {
    void load();
    return () => {
      pendingRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function remove(entryId: string) {
    const scope = scopeRef.current;
    if (!scope || removing) return;
    setRemoving(entryId);
    setMessage("");
    try {
      const response = await fetch("/api/watchlist?id=" + encodeURIComponent(entryId), {
        method: "DELETE",
        headers: { Authorization: scope.bearer },
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setMessage(typeof body?.error === "string" ? body.error : "Could not remove this entry.");
        return;
      }
      setEntries((current) => current.filter((entry) => entry.id !== entryId));
    } catch {
      setMessage("Could not remove this entry.");
    } finally {
      setRemoving(null);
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
                <a href={watchlistTargetPath(entry.targetType, entry.targetId)}>{entry.targetName ?? entry.targetId}</a>
                <span> {entry.targetType}</span>
              </div>
              <WatchButton targetType={entry.targetType} targetId={entry.targetId} targetName={entry.targetName ?? entry.targetId} />
              <button type="button" disabled={removing === entry.id} onClick={() => void remove(entry.id)}>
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
