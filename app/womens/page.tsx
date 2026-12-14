"use client";

import {directoryCountryLabel} from "../../lib/mobile-copy/directory-discovery-copy";
import {countryFlag as flagForDirectoryCountry} from "../../lib/countryFlag";
import Link from "next/link";
import { supabase } from "../../lib/supabase";
import { matchesDirectoryName } from "../../lib/directory/name-search";
import FanBasketballSideSwitch from "../../components/FanBasketballSideSwitch";
import "../hoopcheck-reference-team-list.css";
import { useEffect, useMemo, useState } from "react";
import TeamDirectoryRow from "../../components/TeamDirectoryRow";
import HoopLoading from "../../components/HoopLoading";
import SearchBar from "../../components/SearchBar";
import TeamMap from "../../components/TeamMap";
import { useLanguage } from "../../components/LanguageProvider";


type WomensTeam = {
  id: string;
  name: string;
  country: string | null;
  city: string | null;
  league_id: string | null;
  league_name: string | null;
  logo_url?: string | null;
  logo_bg?: "transparent" | "light" | "dark" | null;
};

export default function Womens() {
  const { t,language } = useLanguage();
  const countryLabel=(value:string)=>directoryCountryLabel(language,value,flagForDirectoryCountry(value));
  const [teams, setTeams] = useState<WomensTeam[]>([]);
  const [leagues, setLeagues] = useState<{id:string;name:string;country:string|null;level:string|null}[]>([]);
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");
  const [league, setLeague] = useState("");
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"list" | "map">("list");

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        // Page through the directory rather than silently truncating at the API row limit.
        const allTeams: WomensTeam[] = [];
        for (let offset = 0; offset < 10000; offset += 500) {
          const result = await supabase.from("womens_teams")
            .select("id,name,country,city,league_id,league_name,logo_url,logo_bg")
            .eq("active", true).order("name").order("id")
            .range(offset, offset + 499);
          if (result.error) throw result.error;
          if (!mounted) return;
          allTeams.push(...((result.data || []) as WomensTeam[]));
          if (!result.data || result.data.length < 500) break;
        }
        const leagueResult = await supabase.from("womens_leagues")
          .select("id,name,country,level")
          .eq("active", true).order("name");
        if (!mounted) return;
        if (leagueResult.error) console.error("Unable to load women's leagues:", leagueResult.error);
        setTeams(Array.from(new Map(allTeams.map((team) => [team.id, team])).values()));
        setLeagues(leagueResult.data || []);
      } catch (error) {
        console.error("Unable to load women's directory:", error);
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void load();
    return () => { mounted = false; };
  }, []);

  const countries = useMemo(
    () => Array.from(new Set(teams.map(team => team.country).filter(Boolean) as string[])).sort(),
    [teams]
  );
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return teams.filter(team =>
      matchesDirectoryName(team, term, "womens") &&
      (!country || team.country === country) &&
      (!league || team.league_id === league)
    );
  }, [teams, query, country, league]);

  return (
    <main className="page-shell hc-womens-directory-page">
      <FanBasketballSideSwitch lockedHint />
      <div className="page-container">
        <header className="hc-discovery-heading"><h1>{t("womensTeams")}</h1></header>
        <nav className="hc-team-discovery-links" aria-label={t("browseDirectories")}>
          <Link href="/teams">{t("mensTeams")}</Link>
          <Link href="/womens" aria-current="page">{t("womensTeams")}</Link>
          <Link href="/search">{t("search")}</Link>
        <Link href="/trust-index">Trust Index</Link>
        </nav>

        <section className="hc-womens-search-panel" aria-label={t("womensTeamDirectoryView")}>
          <SearchBar inputId="womens-team-search" value={query} onChange={setQuery} placeholder={t("womensSearchPlaceholder")} ariaLabel={t("womensTeamDirectoryView")} onSubmit={(value) => setQuery(value)} />
          <div className="hc-womens-filters">
            <label>
              <span>{t("countryLabel")}</span>
              <select value={country} onChange={event => setCountry(event.target.value)}>
                <option value="">{t("allCountries")}</option>
                {countries.slice().sort((a,b)=>countryLabel(a).localeCompare(countryLabel(b),language)).map(item => <option key={item} value={item}>{countryLabel(item)}</option>)}
              </select>
            </label>
            <label>
              <span>{t("leagueLabel")}</span>
              <select value={league} onChange={event => setLeague(event.target.value)}>
                <option value="">{t("allLeagues")}</option>
                {leagues.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            {(query || country || league) && <button type="button" className="hc-womens-reset" onClick={() => { setQuery(""); setCountry(""); setLeague(""); }}>{t("clearFilters")}</button>}
          </div>
        </section>

        <div className="hc-womens-results-heading">
          <h2>{t("teams")}</h2>
          <span>{loading ? t("loading") : `${filtered.length} ${filtered.length === 1 ? t("teamCountSingular") : t("teamCountPlural")}`}</span>
        </div>

        <div className="hc-directory-view-toggle hc-womens-view-toggle" role="group" aria-label={t("womensTeamDirectoryView")}>
          <span>{t("directoryView")}</span>
          <button type="button" className={viewMode === "list" ? "is-active" : ""} onClick={() => setViewMode("list")}>☷ {t("list")}</button>
          <button type="button" className={viewMode === "map" ? "is-active" : ""} onClick={() => setViewMode("map")}>◎ {t("map")}</button>
        </div>
        {loading ? <div className="hc-womens-loading"><HoopLoading variant="inline" label={t("loadingWomensTeams")} /></div> : viewMode === "map" ? (
          <TeamMap profileBasePath="womens" teams={filtered.map(team => ({...team, latitude:null, longitude:null}))} />
        ) : filtered.length ? (
          <section className="hc-womens-team-list" aria-label={t("womensTeamResults")}>
            {filtered.map(team => (
              <TeamDirectoryRow key={team.id} id={team.id} name={team.name} city={team.city} country={team.country} leagueName={team.league_name} href={`/womens/${team.id}`} kind="womens" logoUrl={team.logo_url} logoBg={team.logo_bg} />
            ))}
          </section>
        ) : (
          <section className="hc-womens-empty-state">
            <h2>{t("noTeamsMatchSearch")}</h2>
            <p>{t("tryAnotherTeamOrClearFilters")}</p>
            <button type="button" onClick={() => { setQuery(""); setCountry(""); setLeague(""); }}>{t("resetSearch")}</button>
          </section>
        )}
      </div>
    </main>
  );
}
