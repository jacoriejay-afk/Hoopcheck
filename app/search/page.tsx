"use client";

import {directoryCountryLabel,directoryDiscoveryText} from "../../lib/mobile-copy/directory-discovery-copy";
import {countryFlag} from "../../lib/countryFlag";
import {nativeFeatureText} from "../../apps/mobile/src/native/featureCopy";
import {searchSurfaceText,type SearchSurfaceKey} from "../../lib/mobile-copy/search-surface-copy";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import FanBasketballSideSwitch from "../../components/FanBasketballSideSwitch";
import Link from "next/link";
import IntelligenceGuide from "../../components/IntelligenceGuide";
import {useSearchHistory,SearchHistory} from "../../components/SearchHistory";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase, supabaseUrl } from "../../lib/supabase";
import { directoryNameFilter } from "../../lib/directory/name-search";
import PlayerContactButton from "../../components/PlayerContactButton";
import FollowButton from "../../components/FollowButton";
import { VerifiedBadge } from "../../components/HoopCheckUI";
import HoopLoading from "../../components/HoopLoading";
import { useAuthState } from "../../components/AuthProvider";
import { useAccountWorkspaceAccess } from "../../components/useAccountWorkspaceAccess";
import { categories, featureCategories, workspaceCategories, canDiscover } from "../../lib/directory/web-feature-catalog";
import { useWebMarketNavigationReady } from "../../components/useWebMarketNavigationReady";
import { rankSearch, searchAliases } from "../../lib/directory/search-relevance";
import { useGlobalGroupSearch } from "../../apps/mobile/src/native/useGlobalGroupSearch";
import {usePeopleSearch} from "../../lib/social/use-people";
import {personLabel,peopleOwnsUnifiedResults} from "../../lib/social/people-contract";
import {peopleText} from "../../lib/mobile-copy/people-copy";
import "./search.css";
import TeamDirectoryRow from "../../components/TeamDirectoryRow";
import TeamLogo from "../../components/TeamLogo";
import { useLanguage, type Language } from "../../components/LanguageProvider";

const singleResultLabel: Record<Language, string> = {
  en: "result", es: "resultado", fr: "résultat", de: "Ergebnis", tr: "sonuç",
  pt: "resultado", it: "risultato", el: "αποτέλεσμα", ar: "نتيجة", ru: "результат",
  az: "nəticə", pl: "wynik", zh: "条结果", ja: "件の結果", sr: "rezultat",
  fi: "tulos", he: "תוצאה", lt: "rezultatas", uk: "результат",
};

const pageSize = 12;

type DirectoryOverview = {
  mens: number;
  womens: number;
  coaches: number;
  leagues: number;
  countries: { country: string; total: number }[];
};

type Coach = { id: string; name: string; country: string | null; city: string | null };
type Team = { id: string; name: string; country: string | null; city: string | null; league_name: string | null; logo_url?: string | null; logo_bg?: "transparent" | "light" | "dark" | null };
type WomensTeam = { id: string; name: string; country: string | null; city: string | null; league_name: string | null; logo_url?: string | null; logo_bg?: "transparent" | "light" | "dark" | null };
type League = { id: string; name: string; country: string | null; level: string | null; logo_url?: string | null };
type SocialSuggestion = { entity_type: "player" | "team"; entity_id: string; display_name: string; avatar_url: string | null; detail: string | null; player_verified: boolean };
type Player = {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  country: string | null;
  player_position: string | null;
  years_pro: number | null;
  current_country: string | null;
  current_team: string | null;
  player_verified: boolean;
  username?: string;
};

function SearchContent() {
  const { language, t,formatNumber } = useLanguage();
  const searchParams = useSearchParams();
  const router = useRouter();
  const query = searchParams.get("q")?.trim() || "";
  const initialType = searchParams.get("type");
  const countryFilter = searchParams.get("country") || "";
  const requestedPage = Number(searchParams.get("page"));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 1000) : 1;
  const offset = (page - 1) * pageSize;
  const { userId, signedIn } = useAuthState();
  const grants=useAccountWorkspaceAccess(userId,signedIn);
  const marketAvailable=useWebMarketNavigationReady();
  const [roleContext, setRoleContext] = useState<{
    userId: string;
    accountType: string | null;
    suggestions: SocialSuggestion[];
  } | null>(null);
  const currentRole = roleContext?.userId === userId ? roleContext : null;
  // Preserve anonymous public search; signed-in viewers require a resolved eligible role.
  const isFanAccount = !!userId && !["player","coach","agent","scout","manager","club_admin"].includes(currentRole?.accountType ?? "");
  const roleReady = !userId || currentRole !== null;
  const suggestions = currentRole?.suggestions ?? [];
  useEffect(() => {
    if (!userId) return;
    let active = true;
    void Promise.all([
      supabase.from("profiles").select("account_type").eq("id", userId).maybeSingle(),
      supabase.rpc("get_social_suggestions"),
    ]).then(([profile, graph]) => {
      if (!active) return;
      const accountType = profile.data?.account_type ?? null;
      const items = (graph.data ?? []) as SocialSuggestion[];
      setRoleContext({
        userId,
        accountType,
        suggestions: items.filter(item => item.entity_type === "team" || (accountType && accountType !== "fan")),
      });
    }, () => {
      if (active) setRoleContext({ userId, accountType: null, suggestions: [] });
    });
    return () => { active = false; };
  }, [userId]);

  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [womensTeams, setWomensTeams] = useState<WomensTeam[]>([]);
  const [leagues, setLeagues] = useState<League[]>([]);
  const [womensLeagues, setWomensLeagues] = useState<League[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<SearchSurfaceKey | "">("");
  const [searchInput, setSearchInput] = useState(query);
  const typeFilter = (initialType === "players" && !isFanAccount) || initialType === "coaches"
    || initialType === "mens-teams" || initialType === "womens-teams" || initialType === "leagues" || initialType === "womens-leagues" ? initialType : "all";
  const [hasMore, setHasMore] = useState(false);
  const [overview, setOverview] = useState<DirectoryOverview | null>(null);
  useEffect(() => {
    let active = true;
    void supabase.rpc("search_directory_overview").then(({ data, error }) => {
      if (active && !error && data && Array.isArray(data.countries)) setOverview(data as DirectoryOverview);
    });
    return () => { active = false; };
  }, []);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const peopleEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_PEOPLE_DISCOVERY_ENABLED==="true"&&signedIn&&typeFilter==="all"&&!countryFilter&&!verifiedOnly;
  const people=usePeopleSearch(supabase,userId,query,peopleEnabled,supabaseUrl);
  const peopleRows=people.result?.status==="ok"?people.result.rows:[];
  // People owns social identity in All; the explicit eligible Players filter remains a directory view.
  const peopleOwnsAll=peopleOwnsUnifiedResults(people.active,people.loading,people.result?.status);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [selectedSuggestion, setSelectedSuggestion] = useState(-1);
  const [settledQuery, setSettledQuery] = useState("");
  const resultScope = JSON.stringify([userId, currentRole?.accountType, query, countryFilter, verifiedOnly, typeFilter, page]);
  const [settledScope, setSettledScope] = useState("");
  const resultsCurrent = settledScope === resultScope;
  const history = useSearchHistory(userId);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (window.matchMedia("(min-width: 900px) and (pointer: fine)").matches) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const signal = controller.signal;
    const deadline = window.setTimeout(() => {
      controller.abort();
      if (active) { setError("timeout"); setLoading(false); }
    }, 15000);

    async function search() {
      if (!query) {
        if (!active) return;
        setCoaches([]);
        setTeams([]);
        setWomensTeams([]);
        setLeagues([]);
        setWomensLeagues([]);
        setPlayers([]);
        setLoading(false);
        setHasMore(false);
        setError("");
        return;
      }

      setLoading(true);
      setPlayers([]); setCoaches([]); setTeams([]); setWomensTeams([]); setLeagues([]); setWomensLeagues([]);
      setHasMore(false);
      setError("");

      try {
        const normalizedQuery = query.replace(/[,%"()\\*]/g, " ").trim();
        const username = /^@[a-z0-9_]{3,20}$/i.test(query) ? query.slice(1).toLowerCase() : null;
        const searchTerm = `%${normalizedQuery.replace(/_/g, " ")}%`;
        if (normalizedQuery.replace(/_/g, " ").trim().length < 2 || (query.startsWith("@") && !username)) {
          setPlayers([]);
          setCoaches([]);
          setTeams([]);
          setWomensTeams([]);
          setLeagues([]);
        setWomensLeagues([]);
          return;
        }
        const wantsPlayers = roleReady && !isFanAccount && (typeFilter === "all" || typeFilter === "players");
        const wantsCoaches = !username && (typeFilter === "all" || typeFilter === "coaches");
        const wantsMensTeams = !username && (typeFilter === "all" || typeFilter === "mens-teams");
        const wantsWomensTeams = !username && (typeFilter === "all" || typeFilter === "womens-teams");
        const wantsLeagues = !username && (typeFilter === "all" || typeFilter === "leagues");
        const wantsWomensLeagues = !username && (typeFilter === "all" || typeFilter === "womens-leagues");

        const [playerResult, coachResult, teamResult, womensTeamResult, leagueResult, womensLeagueResult, usernameResult] = await Promise.all([
          wantsPlayers && !username
            ? supabase.rpc("search_public_players_page", {
                p_query: normalizedQuery,
                p_country: countryFilter,
                p_position: "",
                p_verified_only: verifiedOnly,
                p_limit: pageSize + 1,
                p_offset: offset,
              }).abortSignal(signal)
            : Promise.resolve({ data: [], error: null }),
          wantsCoaches
            ? (() => {
                let request = supabase.from("coaches").select("id, name, country, city")
                  .or(`name.ilike.${searchTerm},country.ilike.${searchTerm},city.ilike.${searchTerm}`)
                  .order("name").order("id").range(offset, offset + pageSize);
                if (countryFilter) request = request.eq("country", countryFilter);
                return request.abortSignal(signal);
              })()
            : Promise.resolve({ data: [], error: null }),
          wantsMensTeams
            ? (() => {
                let request = supabase.from("teams").select("id, name, country, city, league_name, logo_url, logo_bg")
                  .eq("basketball_type", "mens")
                  .eq("active", true)
                  .or(directoryNameFilter(normalizedQuery, ["name","country","city","league_name"], "mens", countryFilter))
                  .order("name").order("id").range(offset, offset + pageSize);
                if (countryFilter) request = request.eq("country", countryFilter);
                return request.abortSignal(signal);
              })()
            : Promise.resolve({ data: [], error: null }),
          wantsWomensTeams
            ? (() => {
                let request = supabase.from("womens_teams").select("id, name, country, city, league_name, logo_url, logo_bg")
                  .eq("active", true)
                  .or(directoryNameFilter(normalizedQuery, ["name","country","city","league_name"], "womens", countryFilter))
                  .order("name").order("id").range(offset, offset + pageSize);
                if (countryFilter) request = request.eq("country", countryFilter);
                return request.abortSignal(signal);
              })()
            : Promise.resolve({ data: [], error: null }),
          wantsLeagues
            ? (() => {
                let request = supabase.from("leagues").select("id, name, country, level, logo_url")
                  .eq("active", true).eq("basketball_type", "mens")
                  .or(`name.ilike.${searchTerm},country.ilike.${searchTerm},level.ilike.${searchTerm}`)
                  .order("name").order("id").range(offset, offset + pageSize);
                if (countryFilter) request = request.eq("country", countryFilter);
                return request.abortSignal(signal);
              })()
            : Promise.resolve({ data: [], error: null }),
          wantsWomensLeagues
             ? (() => {
                 let request = supabase.from("womens_leagues").select("id, name, country, level, logo_url")
                   .eq("active", true).or(`name.ilike.${searchTerm},country.ilike.${searchTerm}`)
                   .order("name").order("id").range(offset, offset + pageSize);
                 if (countryFilter) request = request.eq("country", countryFilter);
                 return request.abortSignal(signal);
               })()
             : Promise.resolve({ data: [], error: null }),
           wantsPlayers && username && page === 1
            ? supabase.rpc("search_public_players_by_username", { p_username: username, p_country: countryFilter || null, p_limit: 101, p_offset: 0 }).abortSignal(signal)
                .then(result => { const row = (result.data ?? []).find((row: { username: string | null }) => row.username?.toLowerCase() === username.toLowerCase()); return { error: result.error, data: row ? { ...row, player_position: row.position } : null }; })
            : Promise.resolve({ data: null, error: null }),
        ]);

        if (!active || signal.aborted) return;
        const failures = [playerResult, coachResult, teamResult, womensTeamResult, leagueResult, womensLeagueResult, usernameResult].filter(result => result.error);
        if (failures.length) {
          console.error("Some search categories failed:", failures.map(result => result.error));
          setError("partial");
        }
        const playerMatches = (playerResult.error ? [] : playerResult.data ?? []) as Player[];
        const usernameMatch = (usernameResult.error ? null : usernameResult.data) as Player | null;
        const exactPlayer = usernameMatch && (!verifiedOnly || usernameMatch.player_verified) ? usernameMatch : null;
        setHasMore([playerResult, coachResult, teamResult, womensTeamResult, leagueResult, womensLeagueResult]
          .some(result => !result.error && (result.data?.length ?? 0) > pageSize));
        setPlayers(exactPlayer ? [exactPlayer] : playerMatches.slice(0, pageSize));
        setCoaches(coachResult.error ? [] : (coachResult.data ?? []).slice(0, pageSize));
        setTeams(teamResult.error ? [] : (teamResult.data ?? []).slice(0, pageSize));
        setWomensTeams(womensTeamResult.error ? [] : (womensTeamResult.data ?? []).slice(0, pageSize));
        setLeagues(leagueResult.error ? [] : (leagueResult.data ?? []).slice(0, pageSize));
        setWomensLeagues(womensLeagueResult.error ? [] : (womensLeagueResult.data ?? []).slice(0, pageSize));
      } catch (err) {
        console.error(err);
        if (active && !signal.aborted) setError("error");
      } finally {
        if (active && !signal.aborted) {
          setLoading(false);
          setSettledQuery(query);
          setSettledScope(resultScope);
        }
      }
    }

    void search().finally(() => window.clearTimeout(deadline));
    return () => { active = false; controller.abort(); window.clearTimeout(deadline); };
  }, [query, countryFilter, verifiedOnly, typeFilter, roleReady, isFanAccount, offset, page, resultScope]);

  useEffect(() => { setSearchInput(query); }, [query]);

  function updateQuery(value: string) {
    const params = new URLSearchParams(window.location.search);
    if (params.get("q") !== value) params.delete("page");
    if (!value) params.delete("country");
    if (value) params.set("q", value);
    else params.delete("q");
    const suffix = params.toString();
    window.history.replaceState(null, "", suffix ? `/search?${suffix}` : "/search");
  }

  useEffect(() => {
    const nextQuery = searchInput.trim();
    if (nextQuery === query) return;
    const timer = window.setTimeout(() => updateQuery(nextQuery), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, query]);

  const countries = useMemo(() => Array.from(new Set([
    ...(overview?.countries.map(item => item.country) ?? []),
    ...players.map((x) => x.country),
    ...players.map((x) => x.current_country),
    ...coaches.map((x) => x.country),
    ...teams.map((x) => x.country),
    ...womensTeams.map((x) => x.country),
    ...leagues.map((x) => x.country),
    ...womensLeagues.map((x) => x.country),
    countryFilter,
  ].filter(Boolean) as string[])).sort(), [players, coaches, teams, womensTeams, leagues, womensLeagues, countryFilter, overview]);

  const rankPlayers=(items:Player[])=>rankSearch(items,query,item=>({primary:[item.display_name??"",item.username??""],secondary:[item.current_team??"",item.current_country??"",item.country??""]}));
  const rankDirectory=<T extends {name:string;country:string|null}>(items:T[])=>rankSearch(items,query,item=>({primary:[item.name],secondary:[item.country??""]}));
  const visiblePlayers = !peopleOwnsAll && resultsCurrent && roleReady && !isFanAccount && (typeFilter === "all" || typeFilter === "players")
    ? rankPlayers(players.filter((x) => (!verifiedOnly || x.player_verified === true) && (!countryFilter || x.country === countryFilter || x.current_country === countryFilter)))
    : [];
  const visibleCoaches = resultsCurrent && (typeFilter === "all" || typeFilter === "coaches")
    ? rankDirectory(coaches.filter((x) => !countryFilter || x.country === countryFilter))
    : [];
  const visibleTeams = resultsCurrent && (typeFilter === "all" || typeFilter === "mens-teams")
    ? rankDirectory(teams.filter((x) => !countryFilter || x.country === countryFilter))
    : [];
  const visibleWomensTeams = resultsCurrent && (typeFilter === "all" || typeFilter === "womens-teams")
    ? rankDirectory(womensTeams.filter((x) => !countryFilter || x.country === countryFilter))
    : [];
  const visibleLeagues = resultsCurrent && (typeFilter === "all" || typeFilter === "leagues")
    ? rankDirectory(leagues.filter((x) => !countryFilter || x.country === countryFilter))
    : [];

  const visibleWomensLeagues = resultsCurrent && (typeFilter === "all" || typeFilter === "womens-leagues")
    ? rankDirectory(womensLeagues.filter(x => !countryFilter || x.country === countryFilter)) : [];

  const featureMatches = useMemo(()=> {
    const term=searchInput.trim();
    if(term.length<2 || term.startsWith("@") || typeFilter!=="all" || countryFilter || verifiedOnly)return [];
    const eligible=[...categories,...featureCategories,...workspaceCategories].filter(category=>{
      const access=category.access;
      if(category.href==="/players"&&(!roleReady||isFanAccount))return false;
      if(access==="owner"||access==="staff"||access==="ambassador")return Boolean(grants?.[access]);
      return canDiscover(access,signedIn?currentRole?.accountType??"":"",marketAvailable);
    });
    return rankSearch(eligible,term,c=>({primary:[c.title,nativeFeatureText(language,c.title),...searchAliases(c.title)],secondary:[c.description,c.group]}),true).slice(0,8);
  },[searchInput,typeFilter,countryFilter,verifiedOnly,roleReady,isFanAccount,grants,currentRole?.accountType,language,signedIn,marketAvailable]);
  const groupMatches=useGlobalGroupSearch(supabase,userId,searchInput,signedIn&&roleReady&&typeFilter==="all"&&!countryFilter&&!verifiedOnly&&process.env.NEXT_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED==="true"&&process.env.NEXT_PUBLIC_HOOPGROUPS_PRIVATE_ACCESS_ENABLED==="true"&&process.env.NEXT_PUBLIC_HOOPGROUPS_DIRECTORY_ENABLED==="true");
  const feedTerm=searchInput.trim().slice(0,100);
  const feedSearchLink=signedIn&&roleReady&&typeFilter==="all"&&!countryFilter&&!verifiedOnly&&feedTerm.length>=2&&!feedTerm.startsWith("@") ? "/feed?"+new URLSearchParams({q:feedTerm}) : null;
  const totalResults = peopleRows.length + (roleReady && !isFanAccount ? visiblePlayers.length : 0) + visibleCoaches.length + visibleTeams.length + visibleWomensTeams.length + visibleLeagues.length + visibleWomensLeagues.length;

  const directoryLinks = [
    { href: "/teams", label: t("mensTeams"), count: overview?.mens },
    { href: "/womens", label: t("womensTeams"), count: overview?.womens },
    ...(roleReady && !isFanAccount ? [{ href: "/players", label: t("players"), count: undefined }] : []),
    { href: "/coaches", label: t("coaches"), count: overview?.coaches },
    { href: "/leagues", label: t("leagues"), count: overview?.leagues },
  ];
  const suggestionGroups = [
    {label:peopleText(language,"people"),rows:peopleRows.slice(0,3).map(person=>({href:"/people/"+person.id,title:personLabel(person),detail:person.username?"@"+person.username:peopleText(language,person.role)}))},
    { label: t("teams"), rows: [
      ...visibleTeams.map(team => ({ href: `/teams/${team.id}`, title: team.name, detail: team.country })),
      ...visibleWomensTeams.map(team => ({ href: `/womens/${team.id}`, title: team.name, detail: team.country })),
    ].slice(0, 3) },
    { label: t("players"), rows: visiblePlayers.slice(0, 3).map(player => ({
      href: `/players/${player.id}`, title: player.display_name || t("hoopCheckPlayer"),
      detail: player.username ? `@${player.username}` : player.current_team,
    })) },
    { label: t("coaches"), rows: visibleCoaches.slice(0, 2).map(coach => ({
      href: `/coaches/${coach.id}`, title: coach.name, detail: coach.country,
    })) },
    { label: t("leagues"), rows: [
      ...visibleLeagues.map(league => ({href: `/leagues/${league.id}`, title: league.name, detail: league.country})),
      ...visibleWomensLeagues.map(league => ({href: `/womens/leagues/${league.id}`, title: league.name, detail: league.country})),
    ].slice(0, 3) },
  ].filter(group => group.rows.length > 0);
  const currentSuggestions=query===searchInput.trim()&&query===settledQuery&&!loading&&resultsCurrent?suggestionGroups:[];
  const shortcutGroup={label:t("explore"),rows:featureMatches.map(c=>({href:c.href,title:nativeFeatureText(language,c.title),detail:c.description}))};
  const groupSuggestions={label:"HoopGroups",rows:groupMatches.map(g=>({href:"/hoopgroups/"+encodeURIComponent(g.slug),title:g.name,detail:g.category}))};
  const dropdownGroups=[...(shortcutGroup.rows.length?[shortcutGroup]:[]),...(groupSuggestions.rows.length?[groupSuggestions]:[]),...currentSuggestions];
  const rows = dropdownGroups.flatMap(group => group.rows);
  const showDropdown = suggestionsOpen && !!searchInput.trim() && rows.length > 0;
  const activeSuggestion = showDropdown ? rows[selectedSuggestion] : undefined;
  const activeOptionId = activeSuggestion ? `search-option-${selectedSuggestion}` : undefined;

  function updateSearchParams(changes: Record<string, string>) {
    const params = new URLSearchParams(window.location.search);
    for (const [name, value] of Object.entries(changes)) {
      if (value) params.set(name, value);
      else params.delete(name);
    }
    const suffix = params.toString();
    window.history.pushState(null, "", suffix ? `/search?${suffix}` : "/search");
  }

  const numberFormat = {format:formatNumber};
  const countryLabel=(value:string)=>directoryCountryLabel(language,value,countryFlag(value));

  function rememberQuery() { if(!people.active)history.remember(searchInput); }

  function showResults() {
    rememberQuery();
    setSuggestionsOpen(false);
    setSelectedSuggestion(-1);
    updateQuery(searchInput.trim());
  }

  return (
    <main className="search-page hc-global-search-page" dir={language==="ar"||language==="he"?"rtl":"ltr"}>
      <header className="hc-discovery-heading hc-remodel-search-banner"><div><p className="hc-remodel-kicker">HOOPCHECK</p><h1>{t("search")}</h1><p className="hc-remodel-search-description">{t("browseDirectoriesLabel")}</p></div><svg className="hc-remodel-search-art" viewBox="0 0 80 80" fill="none" aria-hidden="true"><circle cx="35" cy="35" r="25"/><path d="m53 53 17 17"/></svg></header>
      {process.env.NEXT_PUBLIC_HOOPCHECK_INTELLIGENCE_ENABLED === "true" && !query ? <IntelligenceGuide /> : null}
      <div className="hc-live-search">
        <form role="search" className="hc-live-search__form" onSubmit={event => {
          event.preventDefault();
          if (activeSuggestion) {
            rememberQuery();
            router.push(activeSuggestion.href);
          }
          else showResults();
        }} onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setSuggestionsOpen(false);
        }}>
          <div className="hc-live-search__field">
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="10.8" cy="10.8" r="6.5" /><path d="m16 16 4.2 4.2" />
            </svg>
            <input
              ref={inputRef}
              type="search"
              role="combobox"
              aria-label={t("globalSearch")}
              aria-autocomplete="list"
              aria-expanded={showDropdown}
              aria-controls={showDropdown ? "search-suggestions" : undefined}
              aria-activedescendant={activeOptionId}
              autoComplete="off"
              maxLength={120}
              value={searchInput}
              onClick={() => setSuggestionsOpen(true)}
              onChange={event => {
                setSearchInput(event.target.value);
                setSelectedSuggestion(-1);
                setSuggestionsOpen(true);
              }}
              onKeyDown={event => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  setSuggestionsOpen(false);
                  setSelectedSuggestion(-1);
                }
                if ((event.key === "ArrowDown" || event.key === "ArrowUp") && rows.length) {
                  event.preventDefault();
                  setSuggestionsOpen(true);
                  setSelectedSuggestion(index => event.key === "ArrowDown"
                    ? (index + 1) % rows.length
                    : index <= 0 ? rows.length - 1 : index - 1);
                }
              }}
              placeholder={peopleEnabled?peopleText(language,"placeholder"):roleReady && !isFanAccount ? t("searchPeoplePlaceholder") : t("searchBasketballWorld")}
            />
            {searchInput && <button type="button" aria-label={nativeFeatureText(language,"Clear search")} onClick={() => {
              setSearchInput("");
              setSelectedSuggestion(-1);
              updateQuery("");
              inputRef.current?.focus();
            }}>×</button>}
          </div>
          {showDropdown && <div className="hc-live-search__dropdown">
            <div id="search-suggestions" role="listbox" aria-label={t("searchResults")}>
              {dropdownGroups.map((group,groupIndex) => <div key={groupIndex+":"+group.label} role="group" aria-label={group.label}>
                <strong className="hc-live-search__label">{group.label}</strong>
                {group.rows.map(row => {
                  const index = rows.indexOf(row);
                  return <Link key={row.href} id={`search-option-${index}`} href={row.href} prefetch={row.href.startsWith("/people/")?false:undefined}
                    role="option" aria-selected={index === selectedSuggestion} tabIndex={-1}
                    onMouseDown={event => event.preventDefault()} onClick={rememberQuery}>
                    <span>{row.title}</span>{row.detail && <small>{row.detail}</small>}
                  </Link>;
                })}
              </div>)}
            </div>
            <button className="hc-live-search__all" type="button" onClick={showResults}>{t("searchResults")}</button>
          </div>}
        </form>
      </div>
      {featureMatches.length>0 && <section className="hc-search-browse" aria-label={t("explore")}><h2>{t("explore")}</h2><div>{featureMatches.map(c=><Link key={c.title} href={c.href} prefetch={c.access?false:undefined} onClick={rememberQuery}><span className="hc-directory-tile-label">{nativeFeatureText(language,c.title)}</span><small>{c.description}</small><span aria-hidden="true">›</span></Link>)}</div></section>}
      {groupMatches.length>0&&<section className="hc-search-browse" aria-label="HoopGroups"><h2>HoopGroups</h2><div>{groupMatches.map(g=><Link key={g.slug} href={"/hoopgroups/"+encodeURIComponent(g.slug)} prefetch={false} onClick={rememberQuery}><span className="hc-directory-tile-label">{g.name}</span><small>{g.category}</small><span aria-hidden="true">›</span></Link>)}</div></section>}
      {feedSearchLink&&<div className="actions"><Link className="btn dark" href={feedSearchLink} prefetch={false} onClick={rememberQuery}>{nativeFeatureText(language,"HoopFeed")} · {t("search")}: {feedTerm}</Link></div>}
      {!query && <nav className="hc-search-browse" aria-label={t("browseDirectoriesLabel")}>
        <h2>{t("browseDirectoriesLabel")}</h2>
        <Link className="btn" href="/directory">{t("explore")}</Link>
        <div>{directoryLinks.map(link => <Link key={link.href} href={link.href}><span className="hc-directory-tile-label">{link.label}</span>{link.count != null && <small>{numberFormat.format(link.count)}</small>}<span aria-hidden="true">↗︎</span></Link>)}</div>
      </nav>}
      {!query && Boolean(overview?.countries.length) && <section className="hc-search-recent">
        <h2>{directoryDiscoveryText(language,"topCountries")}</h2>
        <ul>{overview?.countries.map(({ country, total }) => <li key={country}>
          <Link href={`/search?${new URLSearchParams({ q: country, country })}`}>
            {countryLabel(country)} <small>{numberFormat.format(total)}</small>
          </Link>
        </li>)}</ul>
      </section>}
      {!query && userId && <SearchHistory items={history.items} error={history.error} language={language} onRemove={history.remove} onClear={history.clear} onSelect={item=>{
        setSearchInput(item);setSelectedSuggestion(-1);updateQuery(item);
      }}/>}
      {!query && <FanBasketballSideSwitch />}

      {roleReady && !query && suggestions.length > 0 && (
        <section className="hc-suggested-for-you" aria-label="Suggested for you">
          <div className="group-heading"><span>HC</span><h2>Suggested for you</h2></div>
          <div className="hc-suggested-row">
            {suggestions.map((item) => <Link key={item.entity_type + item.entity_id} href={item.entity_type === "team" ? "/teams/" + item.entity_id : "/players/" + item.entity_id} className="hc-suggested-card">
              {item.avatar_url ? <img src={item.avatar_url} alt="" /> : <span className="hc-suggested-avatar">{(item.display_name || "HC").slice(0,1).toUpperCase()}</span>}
              <strong>{item.display_name} {item.player_verified && <VerifiedBadge label="Verified player" />}</strong>
              <small>{item.entity_type === "team" ? "Team" : "Player"} · {item.detail}</small>
            </Link>)}
          </div>
        </section>
      )}

      {query && (
        <section className="results-section">
          <div className="results-header">
            <div>
              <div className="eyebrow">{t("searchResults")}</div>
              <h2>{t("resultsFor")} &quot;{query}&quot;</h2>
            </div>
            {!loading && resultsCurrent && <div className="result-count">{numberFormat.format(totalResults)} {totalResults === 1 ? singleResultLabel[language] : t("resultCount")}{(page > 1 || hasMore) && (" · "+searchSurfaceText(language,"page",formatNumber(page)))}</div>}
          </div>

          {(
            <div className="hc-search-results-filters">
              {(roleReady && !isFanAccount ? (["all", "players", "coaches", "mens-teams", "womens-teams", "leagues", "womens-leagues"] as const) : (["all", "coaches", "mens-teams", "womens-teams", "leagues", "womens-leagues"] as const)).map((type) => (
                <button
                  key={type}
                  type="button"
                  className="hc-discovery-filter"
                  onClick={() => updateSearchParams({ type: type === "all" ? "" : type, page: "" })}
                  aria-pressed={typeFilter === type}
                >
                  {type === "all" ? t("all") : type === "mens-teams" ? t("mensTeams") : type === "womens-teams" ? t("womensTeams") : type === "players" ? t("players") : type === "coaches" ? t("coaches") : type === "womens-leagues" ? (nativeFeatureText(language,"Women’s leagues")) : t("leagues")}
                </button>
              ))}
              <select value={countryFilter} onChange={(e) => updateSearchParams({ country: e.target.value, page: "" })} aria-label={t("country")}>
                <option value="">{t("allCountries")}</option>
                {countries.slice().sort((a,b)=>countryLabel(a).localeCompare(countryLabel(b),language)).map((country) => <option key={country} value={country}>{countryLabel(country)}</option>)}
              </select>
              <button type="button" className="hc-discovery-filter" onClick={() => { setVerifiedOnly(value => !value); updateSearchParams({ page: "" }); }} aria-pressed={verifiedOnly}>
                {verifiedOnly ? <><VerifiedBadge label={t("verifiedFilterActive")} /> {t("verifiedOnly")}</> : t("verifiedOnly")}
              </button>
            </div>
          )}

          {loading && <HoopLoading variant="inline" label={t("searchingHoopCheck")} />}
          {error && <div className="state-card error" role="alert"><p>{searchSurfaceText(language,error)}</p></div>}

          {!loading && !people.loading && (!people.active||people.result?.status!=="unavailable") && resultsCurrent && !error && totalResults === 0 && featureMatches.length===0 && groupMatches.length===0 && (
            <div className="state-card">
              <div className="eyebrow">{t("noMatches")}</div>
              <h3>{t("nothingFound")}</h3>
              <p>{t("tryDifferentSearch")}</p>
            </div>
          )}

          {people.active&&people.result?.status!=="held"&&<section className="result-group" aria-label={peopleText(language,"people")}>
            <div className="group-heading"><h3>{peopleText(language,"people")}</h3></div>
            {people.loading?<HoopLoading variant="inline" label={t("searchingHoopCheck")}/>:people.result?.status==="unavailable"?<div role="status"><p>{searchSurfaceText(language,"partial")}</p><button type="button" className="btn dark" onClick={people.refresh}>{searchSurfaceText(language,"retry")}</button></div>:<>
              {peopleRows.length?<div className="result-grid">{peopleRows.map(person=><Link key={person.id} href={"/people/"+person.id} prefetch={false} className="result-card" onClick={rememberQuery}>
               {person.avatar?<img className="hc-connection-avatar" src={person.avatar} alt="" referrerPolicy="no-referrer"/>:null}
               <h4>{personLabel(person)}</h4>{person.username&&person.name?<p className="muted">@{person.username}</p>:null}
               <p>{peopleText(language,person.role)}</p><span className="result-link">{peopleText(language,"profile")}</span>
              </Link>)}</div>:<p className="muted">{searchSurfaceText(language,"emptyDirectory")}</p>}
              {(people.offset>0||people.result?.status==="ok"&&people.result.has_more)&&<nav className="actions" aria-label={peopleText(language,"people")}>
               <button className="btn dark" type="button" disabled={!people.offset} onClick={people.previous}>{nativeFeatureText(language,"Previous")}</button>
               <button className="btn dark" type="button" disabled={people.result?.status!=="ok"||!people.result.has_more} onClick={people.next}>{nativeFeatureText(language,"Next results")}</button>
              </nav>}
            </>}
          </section>}

          {!loading && visiblePlayers.length > 0 && (
            <section className="result-group">
              <div className="group-heading"><h3>{t("players")}</h3></div>
              <div className="result-grid">
                {visiblePlayers.map((player) => (
                  <article className="result-card" key={player.id}>
                    <Link href={`/players/${player.id}`} className="hc-search-player-result">
                      <div className="result-type">{t("players").toUpperCase()}</div>
                      <h4>{player.display_name || t("hoopCheckPlayer")} {player.player_verified && <VerifiedBadge label={t("verifiedPlayer")} />}</h4>
                      <p>{[player.player_position, player.years_pro ? `${player.years_pro} years pro` : null, player.current_team, player.current_country || player.country].filter(Boolean).join(" · ") || t("professionalProfile")}</p>
                      <span className="result-link">{t("viewPlayerProfile")}</span>
                    </Link>
                    {player.username && <p className="muted">@{player.username}</p>}
                    <FollowButton targetType="player" targetId={player.id} showNotifications={false} />
                    {userId && userId !== player.id && <PlayerContactButton playerId={player.id} compact />}
                  </article>
                ))}
              </div>
            </section>
          )}

          {!loading && visibleCoaches.length > 0 && (
            <section className="result-group">
              <div className="group-heading"><h3>{t("coaches")}</h3></div>
              <div className="result-grid">
                {visibleCoaches.map((coach) => (
                  <Link href={`/coaches/${coach.id}`} key={coach.id} className="result-card">
                    <div className="result-type">{t("coaches").toUpperCase()}</div>
                    <h4>{coach.name}</h4>
                    <p>{coach.city && coach.country ? `${coach.city}, ${coach.country}` : coach.country || coach.city || t("locationUnavailable")}</p>
                    <span className="result-link">{t("researchCoach")}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {!loading && visibleTeams.length > 0 && (
            <section className="result-group">
              <div className="group-heading"><h3>{t("mensTeams")}</h3></div>
              <div className="result-grid">
                {visibleTeams.map((team) => (
                  <TeamDirectoryRow key={team.id} id={team.id} name={team.name} city={team.city} country={team.country} leagueName={team.league_name} href={`/teams/${team.id}`} kind="mens" logoUrl={team.logo_url} logoBg={team.logo_bg} />
                ))}
              </div>
            </section>
          )}

          {!loading && visibleWomensTeams.length > 0 && (
            <section className="result-group">
              <div className="group-heading"><h3>{t("womensTeams")}</h3></div>
              <div className="result-grid">
                {visibleWomensTeams.map((team) => (
                  <TeamDirectoryRow key={team.id} id={team.id} name={team.name} city={team.city} country={team.country} leagueName={team.league_name} href={`/womens/${team.id}`} kind="womens" logoUrl={team.logo_url} logoBg={team.logo_bg} />
                ))}
              </div>
            </section>
          )}

          {!loading && visibleLeagues.length > 0 && (
            <section className="result-group">
              <div className="group-heading"><h3>{t("leagues")}</h3></div>
              <div className="result-grid">
                {visibleLeagues.map((league) => (
                  <Link href={`/leagues/${league.id}`} key={league.id} className="result-card">
                    <div className="result-type">{t("leagues").toUpperCase()} · {t("mensTeams")}</div>
                    <div style={{display:"flex",alignItems:"center",gap:10}}><TeamLogo name={league.name} logoUrl={league.logo_url} size={38}/><h4>{league.name}</h4></div>
                    <p>{league.country || t("countryUnavailable")}</p>
                    {league.level && <div className="result-meta">{t("level")}: {league.level}</div>}
                    <span className="result-link">{t("researchLeague")}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}
          {!loading && visibleWomensLeagues.length > 0 && (
            <section className="result-group">
              <div className="group-heading"><h3>{nativeFeatureText(language,"Women’s leagues")}</h3></div>
              <div className="result-grid">
                {visibleWomensLeagues.map(league => (
                  <Link href={`/womens/leagues/${league.id}`} key={league.id} className="result-card">
                    <div className="result-type">{nativeFeatureText(language,"Women’s leagues")}</div>
                    <div style={{display:"flex",alignItems:"center",gap:10}}><TeamLogo name={league.name} logoUrl={league.logo_url} size={38}/><h4>{league.name}</h4></div>
                    <p>{league.country || t("countryUnavailable")}</p>
                    {league.level && <div className="result-meta">{t("level")}: {league.level}</div>}
                    <span className="result-link">{t("researchLeague")}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}
          {!loading && resultsCurrent && (page > 1 || hasMore) && <nav className="actions" aria-label={t("searchResults")}>
            <button type="button" className="btn dark" disabled={page === 1} onClick={() => updateSearchParams({ page: page > 2 ? String(page - 1) : "" })}>
              {nativeFeatureText(language,"Previous")}
            </button>
            <span aria-live="polite">{searchSurfaceText(language,"page",formatNumber(page))}</span>
            <button type="button" className="btn dark" disabled={!hasMore || page >= 1000} onClick={() => updateSearchParams({ page: String(page + 1) })}>
              {nativeFeatureText(language,"Next results")}
            </button>
          </nav>}
        </section>
      )}

    </main>
  );
}

export default function SearchPage() {
  const { t } = useLanguage();
  return (
    <Suspense fallback={<HoopLoading label={t("preparingSearchResults")} />}>
      <SearchContent />
    </Suspense>
  );
}
