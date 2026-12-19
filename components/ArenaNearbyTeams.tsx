"use client";

import Link from "next/link";
import { arenaDirectoryTeamHref } from "../lib/directory/arena-nearby-teams";
import { useArenaNearbyTeams } from "../lib/directory/use-arena-nearby-teams";
import { supabase } from "../lib/supabase";

export default function ArenaNearbyTeams() {
  const { country, setCountry, area, setArea, state, search } = useArenaNearbyTeams(supabase);
  const busy = state.status === "loading";
  return <section aria-labelledby="arena-nearby-title" className="space-y-3 rounded-2xl border border-current/15 p-4">
    <h2 id="arena-nearby-title" className="text-lg font-bold">Find teams near you</h2>
    <p className="text-sm">Enter a country and an optional city or area. Results are team profiles, not games or check-in venues. No device location is used.</p>
    <form className="space-y-3" onSubmit={event => { event.preventDefault(); void search(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Country<input required maxLength={80} value={country} onChange={event => setCountry(event.target.value)} className="block w-full rounded-xl border border-current/30 bg-transparent p-3" /></label>
        <label>City or area (optional)<input maxLength={80} value={area} onChange={event => setArea(event.target.value)} className="block w-full rounded-xl border border-current/30 bg-transparent p-3" /></label>
      </div>
      <button type="submit" className="btn" disabled={busy}>{busy ? "Finding teams…" : "Find teams"}</button>
    </form>
    {state.status === "invalid" && <p role="status">Enter a country and, if needed, a city or area.</p>}
    {state.status === "error" && <p role="status">Could not load teams. Try again.</p>}
    {state.status === "ready" && <div className="space-y-2">
      <p role="status">{state.teams.length ? `Directory matches for ${[state.filter.area, state.filter.country].filter(Boolean).join(", ")}.` : "No teams match. Try the country alone or browse the directory."}</p>
      <ul className="grid gap-2 sm:grid-cols-2">{state.teams.map(team => {
        const href = arenaDirectoryTeamHref(team);
        return href ? <li key={`${team.women}:${team.id}`}><Link href={href} className="block rounded-xl border border-current/15 p-3">
          <strong>{team.name}</strong><span className="block text-sm">{[team.city, team.country].filter(Boolean).join(", ")} · {team.women ? "Women’s" : "Men’s"}</span>
        </Link></li> : null;
      })}</ul>
    </div>}
    <Link href="/directory" className="text-sm underline">Browse the full directory</Link>
  </section>;
}
