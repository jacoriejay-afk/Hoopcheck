"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import DirectoryLayout from "../../components/DirectoryLayout";
import { marketRole } from "../../lib/player-market-release";
import { useAuthState } from "../../components/AuthProvider";
import { useWebMarketNavigationReady } from "../../components/useWebMarketNavigationReady";
import { supabase } from "../../lib/supabase";
import HoopLoading from "../../components/HoopLoading";
import FollowButton from "../../components/FollowButton";
import SearchBar from "../../components/SearchBar";
import { VerifiedBadge } from "../../components/HoopCheckUI";
import { opportunityMatches, emptyOpportunityCriteria, matchExplanation } from "../../apps/mobile/src/native/opportunityMatches";
import { availablePlayerMatches } from "../../lib/marketplace-discovery";

type Player = {
  id: string;
  display_name: string | null;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  country: string | null;
  current_country: string | null;
  current_team: string | null;
  position: string | null;
  years_pro: number | null;
  player_verified: boolean;
  avatar_url: string | null;
  basketball_type: string | null;
  free_agent: boolean;
};

export default function PlayersPage() {
  const { signedIn, userId } = useAuthState();
  const marketAvailable = useWebMarketNavigationReady();
  const [marketIdentity,setMarketIdentity]=useState<{owner:string;role:string}|null>(null);
  const canFindMarket=marketAvailable&&signedIn&&marketIdentity!==null&&marketIdentity.owner===userId&&Boolean(marketRole(marketIdentity.role));
  const [players, setPlayers] = useState<Player[]>([]);
  const [roleReady, setRoleReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [matching,setMatching]=useState(false),[criteria,setCriteria]=useState(emptyOpportunityCriteria);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const size = 24;

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { if (active) setRoleReady(true); return; }
        const { data: profile, error } = await supabase.from("profiles").select("account_type").eq("id", user.id).maybeSingle();
        if (!active) return;
        if (error || !profile || profile.account_type === "fan") { window.location.replace("/dashboard"); return; }
        setMarketIdentity({owner:user.id,role:profile.account_type});
        setRoleReady(true);
      } catch {
        if (active) window.location.replace("/dashboard");
      }
    })();
    return () => { active = false; };
  }, [userId]);

  const withTimeout = <T,>(promise: PromiseLike<T>, ms = 8000, fallback?: T) =>
    Promise.race([
      Promise.resolve(promise),
      new Promise<T>((resolve) => setTimeout(() => resolve(fallback as T), ms)),
    ]);

  useEffect(() => {
    let mounted = true;
    if (!roleReady) return;
    const username = query.trim();

    if (!username) {
      setPlayers([]);
      setHasMore(false);
      setSearchError("");
      setLoading(false);
      return () => {
        mounted = false;
      };
    }

    const timer = window.setTimeout(() => {
      void (async () => {
        setLoading(true);
        setSearchError("");
        const request = supabase.rpc("search_public_players_by_username", {
          p_username: username, p_country: country.trim() || null, p_limit: size, p_offset: page * size,
        });

        const { data, error } = await withTimeout<any>(
          request,
          5000,
          { data: [], error: new Error("Search timed out") },
        );

        if (mounted) {
          setPlayers(error ? [] : ((data || []) as Player[]));
          setSearchError(error ? "Search could not be completed. Please try again." : "");
          setHasMore(!error && (data?.length || 0) === size);
          setLoading(false);
        }
      })();
    }, 250);

    return () => {
      mounted = false;
      window.clearTimeout(timer);
    };
  }, [query, country, page, retryCount, roleReady]);

  const matchingEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_OPPORTUNITY_MATCHING_ENABLED==="true" && matching;
  const visiblePlayers = matchingEnabled ? opportunityMatches(players,criteria) : availablePlayerMatches(players, onlyAvailable);
  if (!roleReady) return <main className="page-shell"><div className="page-container"><section className="hero-card"><h1>Professional Basketball Players</h1><p>Find public basketball profiles by username and explore career information that players choose to share. Profile visibility and account access rules apply.</p><HoopLoading label="Loading directory…"/></section></div></main>;

  return (
    <main className="page-shell hc-player-directory-page">
      <div className="page-container">
        <DirectoryLayout current="players" />
        {canFindMarket&&<Link className="btn dark" href="/player-market">Player Market</Link>}

        <section className="dashboard-card" style={{ marginTop: 18 }}>
          <div className="research-search">
            <div className="search-label">PLAYER SEARCH</div>
            <SearchBar value={query} onChange={(value) => { setQuery(value); setPage(0); }} onSubmit={(value) => { setQuery(value); setPage(0); }} placeholder="Search players, coaches, teams, or leagues" ariaLabel="Search by player username" />
            <div className="team-filter-row">
              <input
                value={country}
                onChange={(event) => {
                  setCountry(event.target.value);
                  setPage(0);
                }}
                placeholder="Optional country filter"
                aria-label="Filter matching players by country"
                autoComplete="country-name"
              />
              {(query || country) && <button type="button" className="btn dark" onClick={() => { setQuery(""); setCountry(""); setPage(0); setOnlyAvailable(false); setMatching(false); setCriteria(emptyOpportunityCriteria); }} aria-label="Clear player search">Clear search</button>}
            </div>
            <label style={{display:"flex",alignItems:"center",gap:8,minHeight:44}}><input type="checkbox" checked={onlyAvailable} onChange={event=>setOnlyAvailable(event.target.checked)}/> Show self-listed free agents on this results page</label>
            {process.env.NEXT_PUBLIC_HOOPCHECK_OPPORTUNITY_MATCHING_ENABLED==="true"?<section aria-label="Opportunity matching"><label><input type="checkbox" checked={matching} onChange={e=>setMatching(e.target.checked)}/> Match available players on this search page</label>{matching?<><label>Exact listed position<input maxLength={30} value={criteria.position} onChange={e=>setCriteria(v=>({...v,position:e.target.value}))}/></label><label>Minimum listed pro years (0–50)<input inputMode="numeric" maxLength={2} value={criteria.minimumYears} onChange={e=>setCriteria(v=>({...v,minimumYears:e.target.value}))}/></label><label><input type="checkbox" checked={criteria.verifiedOnly} onChange={e=>setCriteria(v=>({...v,verifiedOnly:e.target.checked}))}/> Verified professional players only</label><p>{matchExplanation(criteria)}. Matches are not job offers or verified availability. Filters apply only to returned records.</p></>:null}</section>:null}
            <p className="muted">Availability is self-reported, not a verified recruiting or contract status. Search by username first; this filter does not list private profiles or search all players.</p>
          </div>
        </section>

        {!query.trim() ? (
          <div className="dashboard-card" style={{ marginTop: 18 }}>
            <h2>Search by username</h2>
            <p className="muted">Player profiles stay hidden until you enter a username above.</p>
          </div>
        ) : loading ? (
          <div className="dashboard-card" style={{ marginTop: 18 }}>
            <HoopLoading variant="inline" label="Searching usernames..." />
          </div>
        ) : searchError ? (
          <div className="dashboard-card" style={{ marginTop: 18 }} role="alert">
            <h2>Search unavailable</h2>
            <p className="muted">{searchError}</p>
            <button className="btn dark" type="button" onClick={() => setRetryCount((current) => current + 1)}>Try again</button>
          </div>
        ) : (
          <>
          <div className="hc-player-result-count" role="status" aria-live="polite">{matchingEnabled ? `Showing ${visiblePlayers.length} opportunity matches on this page` : onlyAvailable ? `Showing ${visiblePlayers.length} self-listed free agent${visiblePlayers.length === 1 ? "" : "s"} on this results page` : players.length ? `Showing ${players.length} player${players.length === 1 ? "" : "s"}` : "No matching players"}</div>
          <section className="grid hc-player-results" style={{ marginTop: 18 }}>
            {visiblePlayers.map((player) => {
              const name =
                player.display_name ||
                [player.first_name, player.last_name].filter(Boolean).join(" ") ||
                player.username ||
                "HoopCheck Player";

              return (
                <article className="dashboard-card" key={player.id}>
                  <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
                    {player.avatar_url ? (
                      <img
                        src={player.avatar_url}
                        alt=""
                        style={{
                          width: 58,
                          height: 58,
                          borderRadius: "50%",
                          objectFit: "cover",
                          border: "1px solid var(--border)",
                        }}
                      />
                    ) : (
                      <div className="player-avatar-fallback">HC</div>
                    )}
                    <div>
                      <span className="card-kicker">PLAYER</span>
                      <h2>
                        {name}{" "}
                        {player.player_verified && (
                          <VerifiedBadge label="Verified professional player" />
                        )}
                      </h2>
                    </div>
                  </div>
                  <p className="muted">
                    {player.position || "Position not listed"} ·{" "}
                    {player.years_pro == null ? "Years pro not listed" : `${player.years_pro} years pro`}
                  </p>
                  <p>
                    {player.free_agent === true ? "🟠 Free agent · self-listed" : player.current_team || "Team not listed"}
                    {player.current_country ? ` · ${player.current_country}` : ""}
                  </p>
                  <div className="actions">
                    <FollowButton targetType="player" targetId={player.id} />
                    <Link href={`/players/${player.id}`} className="btn dark">View Profile</Link>
                  </div>
                </article>
              );
            })}
            {!visiblePlayers.length && (
              <div className="dashboard-card">
                <h2>{onlyAvailable ? "No self-listed free agents on this page." : "No players found."}</h2>
                <p className="muted">{onlyAvailable ? "Clear the availability filter or browse another results page if available." : "Try another username or adjust the country filter."}</p>
              </div>
            )}
          </section>
          </>
        )}

        {query.trim() && !loading && !searchError && players.length > 0 && (
          <div style={{ display: "flex", justifyContent: "center", gap: 12, padding: "20px 0 40px", flexWrap: "wrap" }}>
            <button className="btn dark" disabled={page === 0} onClick={() => setPage((current) => Math.max(0, current - 1))}>
              ← Previous
            </button>
            <span style={{ display: "inline-flex", alignItems: "center", color: "var(--page-muted)", padding: "0 8px" }}>
              Page {page + 1}
            </span>
            <button className="btn dark" disabled={!hasMore} onClick={() => setPage((current) => current + 1)}>
              Next →
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
