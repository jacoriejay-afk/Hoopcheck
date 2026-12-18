import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import { parseArenaTeamArea, readArenaDirectoryTeams, type ArenaDirectoryTeam, type ArenaTeamArea } from "./arena-nearby-teams";

type State =
  | { status: "idle" | "loading" | "invalid" | "error" }
  | { status: "ready"; teams: ArenaDirectoryTeam[]; filter: ArenaTeamArea };

export function useArenaNearbyTeams(client: SupabaseClient) {
  const [country, setCountry] = useState("");
  const [area, setArea] = useState("");
  const [state, setState] = useState<State>({ status: "idle" });
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => { const request = active.current; active.current = null; request?.abort(); }, []);

  async function search() {
    if (active.current) return;
    const filter = parseArenaTeamArea(country, area);
    if (!filter) { setState({ status: "invalid" }); return; }
    const request = new AbortController();
    active.current = request;
    const timer = setTimeout(() => {
      if (active.current !== request) return;
      active.current = null;
      request.abort();
      setState({ status: "error" });
    }, 8000);
    setState({ status: "loading" });
    try {
      const teams = await readArenaDirectoryTeams(client, filter.country, filter.area, request.signal);
      if (active.current === request && !request.signal.aborted) setState({ status: "ready", teams, filter });
    } catch {
      if (active.current === request) setState({ status: "error" });
    } finally {
      clearTimeout(timer);
      if (active.current === request) active.current = null;
    }
  }

  return { country, setCountry, area, setArea, state, search };
}
