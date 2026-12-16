"use client";
import { fanBriefingCopy, followedTeamBriefing } from "../../lib/game-schedule/fan-briefing";
import { useLanguage } from "../../components/LanguageProvider";
import { getEffectiveMembership } from "../../lib/billing/client-membership";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import FanBasketballSideSwitch from "../../components/FanBasketballSideSwitch";
import { useFanBasketballSide } from "../../components/FanBasketballSideSwitch";
import Link from "next/link";
import { supabase } from "../../lib/supabase";
import HoopLoading from "../../components/HoopLoading";
import VerifiedAccountBoundary from "../../components/VerifiedAccountBoundary";
import CourtLines from "../../components/CourtLines";
import { getGameAvailability, formatViewerLocalTime, getViewerUpcomingTimeBucket } from "../../lib/game-availability";
import { readScheduleDirectory } from "../../lib/game-schedule/directory-batches";
import { followsFixture, scheduleFacetCounts, scheduleLabels, schedulePastDay, scheduleSearchKey } from "../../lib/game-schedule/browse";
import { fixtureScheduleState, scheduleRefreshMs } from "../../lib/game-schedule";
import { verifiedReminderIds } from "../../lib/game-schedule/reminders";
import { readScheduleTab, scheduleLoginHref, scheduleTabLocation, type ScheduleTab } from "../../lib/game-schedule/web-tab";
import { HoopIcon } from "../../components/HoopCheckUI";
import TeamLogo from "../../components/TeamLogo";
import "./live-games-chat.css";
import { getHoopCheckEntitlements } from "../../lib/membership-tier";

type Game = {
  id: string;
  team_id: string;
  opponent_team_id: string | null;
  opponent_name: string;
  status: string;
  started_at: string | null;
  ends_at: string | null;
  scheduled_at: string | null;
  league_id: string | null;
  league_name: string | null;
  country: string | null;
};
type Team = { id: string; name: string; logo_url?: string | null; logo_bg?: "transparent" | "light" | "dark" | null; country?: string | null; league_name?: string | null };
type LoadIssue = "access" | "schedule" | null;



export default function LiveGamesPage() {
  return <VerifiedAccountBoundary><PrivateGameSchedule /></VerifiedAccountBoundary>;
}
function PrivateGameSchedule() {
  const {language} = useLanguage();
  const [briefingOwner,setBriefingOwner]=useState<string|null>(null);
  const [games, setGames] = useState<Game[]>([]);
  const [teams, setTeams] = useState<Record<string, Team>>({});
  const [followedIds, setFollowedIds] = useState<string[]|null>(null);
  const [reminders, setReminders] = useState<string[]|null>(null);
  const [urlTab, setUrlTab] = useState<ScheduleTab | null>(null);
  const filter = urlTab ?? "upcoming";
  const tabReady = urlTab !== null;
  const [collapsedLeagues, setCollapsedLeagues] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [countryFocus, setCountryFocus] = useState("");
  const [leagueFocus, setLeagueFocus] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [allowed, setAllowed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [loadIssue, setLoadIssue] = useState<LoadIssue>(null);
  const loadGeneration = useRef(0);
  const accountScope = useRef("");
  const verifiedScope=useRef("");
  const [reminding, setReminding] = useState<string | null>(null);
  const reminderWrite=useRef<AbortController|null>(null);
  const reminderRevision=useRef(0);
  const [clock, setClock] = useState(() => new Date());
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const basketballSide = useFanBasketballSide();
  useEffect(() => {
    const readTab = () => setUrlTab(readScheduleTab(window.location.search));
    readTab();
    window.addEventListener("popstate", readTab);
    return () => window.removeEventListener("popstate", readTab);
  }, []);

  useEffect(() => () => {
    accountScope.current = "";
    verifiedScope.current = "";
    reminderWrite.current?.abort();
    reminderWrite.current = null;
  }, []);

  function selectTab(next: ScheduleTab) {
    const url = new URL(window.location.href);
    window.history.replaceState(null, "", scheduleTabLocation(url.search, url.hash, next));
    setUrlTab(next);
    setCountryFocus(""); setLeagueFocus(""); setCollapsedLeagues([]);
  }

  const load = useCallback(async (showLoader = false) => {
    if (!tabReady) return;
    const generation = ++loadGeneration.current;
    const current = () => generation === loadGeneration.current;
    let stage: NonNullable<LoadIssue> | "optional" = "access";
    if (showLoader) setLoading(true);
    const clearGameData = () => {
      verifiedScope.current="";
      setBriefingOwner(null);
      setGames([]); setTeams({}); setFollowedIds(null); setReminders(null); setLastCheckedAt(null);
    };
    const unavailable = () => {
      if (!current()) return;
      if (stage === "optional") {
        return;
      }
      if (stage === "access") setAllowed(false);
      if(stage!=="schedule"||verifiedScope.current!==accountScope.current)clearGameData();
      setLoadIssue(stage); setLoading(false);
    };
    // A stall during access verification is not evidence that the member is Free.
    const watchdog = window.setTimeout(() => {
      if (!current()) return;
      unavailable(); setRefreshing(false); loadGeneration.current++;
    }, 15_000);
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (!current()) return;
      if (sessionError) { unavailable(); return; }
      const user = session?.user;
      if (!session || !user) {
        accountScope.current = "";
        setUserId(null); setAllowed(false); clearGameData(); setLoadIssue(null); setLoading(false); return;
      }
      const bearer = "Bearer " + session.access_token;
      const sameSession = async () => {
        const latest = await supabase.auth.getSession();
        return current() && !latest.error && latest.data.session?.user.id===user.id && latest.data.session.access_token===session.access_token;
      };
      const stillAuthorized = async () => {
        if(await sameSession())return true;
        if(current()){stage="access";unavailable();}
        return false;
      };
      const scope = user.id + ":" + basketballSide + ":" + filter;
      if (accountScope.current !== scope) {
        accountScope.current = scope;
        setAllowed(false); clearGameData(); setCountryFocus(""); setLeagueFocus(""); setLoading(true);
      }
      setUserId(user.id);
      const [{ data: profile, error: profileError }, { data: subscription, error: membershipError }] = await Promise.all([
        supabase.from("profiles").select("account_type").eq("id", user.id).setHeader("Authorization",bearer).maybeSingle(),
        getEffectiveMembership(user.id),
      ]);
      if (!await stillAuthorized()) return;
      if (profileError || membershipError) { unavailable(); return; }
      const entitlements = getHoopCheckEntitlements({ accountType: profile?.account_type, subscription });
      const isAllowed = entitlements.canUseLiveGameHub;
      setAllowed(isAllowed);
      if(profile?.account_type!=="fan"||entitlements.tier!=="premium")setBriefingOwner(null);
      if (!isAllowed) { clearGameData(); setLoadIssue(null); setLoading(false); return; }
      stage = "schedule";

      const readGames = () => supabase.from("fan_live_games")
        .select("id,team_id,opponent_team_id,opponent_name,status,started_at,ends_at,scheduled_at,league_id,league_name,country")
        .in("status", filter==="past" ? ["scheduled","live","final","finished","postponed","cancelled","abandoned"] : ["scheduled","postponed","cancelled","abandoned"])
        .gte("scheduled_at",new Date(Date.now()-(filter==="past"?48*3600000:0)).toISOString())
        .lte("scheduled_at",new Date(Date.now()+(filter==="past"?-1:7*86400000)).toISOString())
        .order("scheduled_at",{ascending:true}).order("id").limit(1000).setHeader("Authorization",bearer);
      const reminderReadRevision=reminderRevision.current;
      const [followsResult, gamesResult, remindersResult] = await Promise.all([
        supabase.from("follow_relationships").select("target_id").eq("follower_id", user.id).eq("target_type", "team").limit(500).setHeader("Authorization",bearer),
        readGames(),
        supabase.from("fan_live_game_reminders").select("game_id",{count:"exact"}).eq("user_id", user.id).setHeader("Authorization",bearer),
      ]);
      if (!current()) return;
      if (gamesResult.error) { unavailable(); return; }
      const rawGames = (gamesResult.data || []) as unknown as Game[];
      const candidateIds = Array.from(new Set(rawGames.flatMap(game => [game.team_id, game.opponent_team_id].filter((id): id is string => Boolean(id)))));
      const [sideRows,womensSideRows] = await Promise.all([
        readScheduleDirectory(candidateIds,ids=>supabase.from("teams").select("id").in("id",ids)
          .eq("basketball_type",basketballSide).setHeader("Authorization",bearer),current),
        basketballSide==="womens" ? readScheduleDirectory(candidateIds,ids=>supabase.from("womens_teams").select("id").in("id",ids)
          .setHeader("Authorization",bearer),current) : Promise.resolve([]),
      ]);
      if(!await stillAuthorized())return;
      verifiedScope.current=scope; setLastCheckedAt(new Date()); setLoadIssue(null);
      const sideIds = new Set([...sideRows,...womensSideRows].map(row=>row.id));
      const nextGames = rawGames.filter(game => sideIds.has(game.team_id) || sideIds.has(game.opponent_team_id || ""));
      const follows = (followsResult.data || []).map((row: {target_id:string}) => row.target_id);
      setFollowedIds(followsResult.error||follows.length>=500?null:follows);
      setBriefingOwner(profile?.account_type==="fan"&&entitlements.tier==="premium"&&rawGames.length<1000?user.id:null);
      setGames(nextGames);
      if(!reminderWrite.current && reminderReadRevision===reminderRevision.current){
        setReminders(verifiedReminderIds(remindersResult));
      }
      stage = "optional";
      // A valid schedule does not depend on the optional team labels or chat presence.
      setLoading(false);

      const ids = Array.from(new Set(nextGames.flatMap(game => [game.team_id, game.opponent_team_id].filter((id): id is string => Boolean(id)))));
      if (ids.length) {
        const columns="id,name,logo_url,logo_bg,country,league_name";
        const [teamRows,womensTeamRows] = await Promise.all([
          readScheduleDirectory<Team>(ids,chunk=>supabase.from("teams").select(columns).in("id",chunk)
            .setHeader("Authorization",bearer),current).catch(()=>[]),
          basketballSide==="womens" ? readScheduleDirectory<Team>(ids,chunk=>supabase.from("womens_teams").select(columns).in("id",chunk)
            .setHeader("Authorization",bearer),current).catch(()=>[]) : Promise.resolve([]),
        ]);
        if(!await stillAuthorized())return;
        setTeams(Object.fromEntries([...teamRows,...womensTeamRows].map(team=>[team.id,team])));
      } else setTeams({});

    } catch { unavailable(); }
    finally { window.clearTimeout(watchdog); if (current()) setRefreshing(false); }
  }, [basketballSide,filter,tabReady]);

  useEffect(() => {
    const generation = loadGeneration;
    void load(true);
    return () => { generation.current++; };
  }, [load]);
  useEffect(() => {
    const refresh = window.setInterval(() => {
      setClock(new Date());
      if(document.visibilityState==="visible")void load();
    }, scheduleRefreshMs);
    const onVisible = () => { if (document.visibilityState === "visible") { setClock(new Date()); void load(); } };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(refresh); document.removeEventListener("visibilitychange", onVisible); };
  }, [load]);

  const prepared = useMemo(() => games.map(game => ({
    game,
    fixture: fixtureScheduleState(game,clock.getTime()),
    availability: getGameAvailability({
      status: game.status,
      scheduledAt: game.scheduled_at,
      startedAt: game.started_at,
      endsAt: game.ends_at,
      now: clock,
    }),
    home: teams[game.team_id],
    away: teams[game.opponent_team_id || ""] || { id: game.opponent_team_id || "", name: game.opponent_name },
  })), [games, teams, clock]);

  const selectedWindow = useMemo(()=>{
    const followed = new Set(followedIds??[]);
    return prepared.filter(({game,fixture})=>filter==="past"
      ? Number.isFinite(fixture.tipoff)&&fixture.tipoff<clock.getTime()
      : fixture.upcoming&&(filter!=="my-teams"||(followedIds!==null&&followsFixture(game,followed))));
  },[clock,filter,followedIds,prepared]);
  const briefing = useMemo(() => {
    if (process.env.NEXT_PUBLIC_HOOPCHECK_PREMIUM_FAN_BRIEFING !== "true" || !userId || briefingOwner !== userId || filter !== "my-teams" || loadIssue || followedIds === null) return null;
    return followedTeamBriefing(games,new Set(followedIds),clock.getTime(),language);
  },[briefingOwner,clock,filter,followedIds,games,language,loadIssue,userId]);
  const [briefingTitle,briefingNote,briefingEmpty]=fanBriefingCopy(language);
  const discoveryShortcuts = useMemo(() => {
    const result = scheduleFacetCounts(selectedWindow.map(({game,home})=>scheduleLabels(game,home)),countryFocus);
    const top = (items:[string,number][])=>items.map(([name,games])=>({name,games}));
    return {countries:top(result.countries),leagues:top(result.leagues)};
  },[countryFocus,selectedWindow]);
  const filtered = useMemo(() => {
    const search=scheduleSearchKey(query);
    return selectedWindow.filter(({game,home,away})=>{
      const {country,league}=scheduleLabels(game,home);
      return (!countryFocus||country===countryFocus)&&(!leagueFocus||league===leagueFocus)
        &&(!search||[home?.name,away?.name,game.opponent_name,league,country,away?.country]
          .some(value=>typeof value==="string"&&scheduleSearchKey(value).includes(search)));
    });
  },[selectedWindow,query,countryFocus,leagueFocus]);

  async function refreshNow() {
    if (refreshing) return;
    setRefreshing(true);
    setClock(new Date()); await load();
  }

  async function toggleReminder(gameId: string) {
    const scope=accountScope.current;
    if (!userId || !allowed || reminders===null || reminderWrite.current || verifiedScope.current!==scope) return;
    const write=new AbortController();
    reminderWrite.current=write; reminderRevision.current++;
    const stillCurrent=()=>reminderWrite.current===write&&accountScope.current===scope&&verifiedScope.current===scope;
    const timeout=window.setTimeout(()=>write.abort(),7500);
    setReminding(gameId); setMessage("");
    try {
      const before=await supabase.auth.getSession(), session=before.data.session;
      if(before.error||session?.user.id!==userId||!stillCurrent()) return;
      if(write.signal.aborted) throw Error("Reminder not confirmed");
      const existing=reminders.includes(gameId), bearer="Bearer "+session.access_token;
      const mutation=existing
        ? supabase.from("fan_live_game_reminders").delete().eq("user_id",userId).eq("game_id",gameId)
        : supabase.from("fan_live_game_reminders").insert({user_id:userId,game_id:gameId});
      let result=await mutation.select("game_id").setHeader("Authorization",bearer).abortSignal(write.signal).maybeSingle();
      if(!existing&&result.error?.code==="23505"&&stillCurrent()&&!write.signal.aborted){
        result=await supabase.from("fan_live_game_reminders").select("game_id")
          .eq("user_id",userId).eq("game_id",gameId)
          .setHeader("Authorization",bearer).abortSignal(write.signal).maybeSingle();
      }
      const after=await supabase.auth.getSession();
      if(!stillCurrent()||after.error||after.data.session?.user.id!==userId||after.data.session.access_token!==session.access_token) return;
      if(write.signal.aborted||result.error||result.data?.game_id!==gameId) throw Error("Reminder not confirmed");
      setReminders(current => current===null?null:existing ? current.filter(id => id !== gameId) : [...new Set([...current,gameId])]);
    } catch {
      if(stillCurrent()){setReminders(null);setMessage("We couldn't confirm that reminder. Refresh the schedule before trying again.");}
    } finally {
      window.clearTimeout(timeout);
      if(reminderWrite.current===write){
        reminderRevision.current++; reminderWrite.current=null; setReminding(null);
      }
    }
  }

  function GameCard({entry}:{entry:typeof prepared[number]}) {
    const {game,availability,home,away,fixture}=entry;
    const league=game.league_name||home?.league_name||"League not listed";
    const country=game.country||home?.country;
    const canJoin=availability.chatOpen&&!fixture.changed;
    return <article className="hc-live-hub-card" data-testid="scheduled-game-card">
      <div className="hc-live-hub-card__top"><span className="hc-live-state">{fixture.label}</span><span className="hc-live-card__league">{league}{country?" · "+country:""}</span></div>
      <div className="hc-live-card__teams">
        <div className="hc-live-card__side"><TeamLogo name={home?.name||"Team"} logoUrl={home?.logo_url} logoBg={home?.logo_bg} size={44}/><strong>{home?.name||"Team"}</strong></div>
        <span className="hc-live-card__vs">VS</span>
        <div className="hc-live-card__side"><TeamLogo name={away?.name||game.opponent_name} logoUrl={away?.logo_url} logoBg={away?.logo_bg} size={44}/><strong>{away?.name||game.opponent_name}</strong></div>
      </div>
      <div className="hc-live-card__meta"><span><HoopIcon name="calendar" size={15}/> {formatViewerLocalTime(game.scheduled_at)}{fixture.changed?" · Original time":""}</span></div>
      {!fixture.changed?<div className="hc-live-card__actions">
        <Link href={`/fan-live/room/${encodeURIComponent(game.id)}`} className={canJoin?"btn hc-live-join":"hc-live-room-view"}>{canJoin?"Join chat":"View room"}</Link>
        {fixture.upcoming?<button type="button" className={`hc-remind-button ${reminders?.includes(game.id)?"is-set":""}`} aria-pressed={reminders?.includes(game.id)} disabled={reminders===null||reminding!==null} onClick={()=>void toggleReminder(game.id)}><HoopIcon name="bell" size={16}/> {reminders===null?"Reminder unavailable":reminders.includes(game.id)?"Reminder set":"Remind me"}</button>:null}
      </div>:null}
    </article>;
  }

  if (loading) return <main className="page-shell hc-live-hub-page"><div className="page-container"><section className="hero-card"><h1>Basketball Game Schedule</h1><p>Find upcoming fixtures and local tip-off times. Sign in with an eligible Pro or Premium membership to access the game schedule and game conversations.</p><Link href="/leagues">Explore basketball leagues</Link><HoopLoading label="Loading game schedule…" /></section></div></main>;
  if (loadIssue && (loadIssue==="access"||!lastCheckedAt)) return <main className="page-shell hc-live-hub-page"><div className="page-container">
    <section className="hero-card" aria-label="Game schedule availability">
      <p className="eyebrow">GAME SCHEDULE</p><h1>{loadIssue === "access" ? "Game schedule access could not be verified" : "Game schedules are unavailable"}</h1>
      <p role="alert">{loadIssue === "access" ? "Check your connection and try again. Your membership and billing are unchanged." : "The schedule could not be loaded right now. This does not mean there are no upcoming games."}</p>
      <button type="button" className="btn" disabled={refreshing} onClick={() => void refreshNow()}>{refreshing ? "Checking…" : "Retry schedule"}</button>
    </section>
  </div></main>;
  if (!userId) return <main className="page-shell hc-live-hub-page"><div className="page-container"><section className="hero-card"><h1>Game Schedule</h1><p className="muted">Sign in to discover upcoming games and join game conversations.</p><Link href={scheduleLoginHref(filter)} className="btn">Sign in</Link></section></div></main>;
  if (!allowed) return <main className="page-shell hc-live-hub-page"><div className="page-container"><section className="hero-card"><p className="eyebrow">PRO & PREMIUM MEMBERS</p><h1>MEMBERSHIP REQUIRED</h1><p className="muted">Find upcoming games and join eligible game conversations.</p><p className="muted">An active Pro or Premium membership is required to open the game schedule and join game chats.</p><Link href="/membership" className="btn">Explore Membership</Link></section></div></main>;

  return <main className="page-shell hc-live-hub-page">
      <FanBasketballSideSwitch /><div className="page-container">
    <header className="hc-remodel-game-banner"><div><p className="hc-remodel-kicker">YOUR GAME CENTER</p><h1>Game Schedule</h1><p>Upcoming basketball fixtures and tip-off times in your local time.</p></div><Link href="/fan-live" className="hc-remodel-banner-link">Game chat →</Link></header>
    <section aria-label="Schedule status" className="hc-live-hub-section hc-remodel-game-pulse">
      <div className="hc-live-section-heading"><div><p className="eyebrow">{filter==="past"?"LAST 48 HOURS":"NEXT 7 DAYS"}</p><h2>{filter==="past"?"Past fixtures":filter==="my-teams"&&followedIds===null?"My Teams":filtered.length.toLocaleString()+" upcoming "+(filtered.length===1?"game":"games")}</h2></div>
      <button type="button" className="btn dark" disabled={refreshing} onClick={()=>void refreshNow()}>{refreshing?"Checking…":"Refresh schedule"}</button></div>
      <p className="muted" role="status">{lastCheckedAt?"Schedule last checked "+lastCheckedAt.toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"}):"Schedule not checked yet."}</p>
    </section>
    {briefing ? <section className="dashboard-card" aria-label={briefingTitle}>
      <p className="eyebrow">FAN PREMIUM</p><h2>{briefingTitle}</h2><p className="muted">{briefingNote}</p>
      {briefing.length ? <ul>{briefing.map(day => <li key={day.key}><strong>{day.label}</strong> · {new Intl.NumberFormat(language).format(day.count)} · {[teams[day.first.team_id]?.name,teams[day.first.opponent_team_id || ""]?.name || day.first.opponent_name].filter(Boolean).join(" / ")}</li>)}</ul> : <p>{briefingEmpty}</p>}
    </section> : null}
    <section className="hc-live-hub-filters" aria-label="Browse the schedule">
      <div className="hc-live-hub-filter-tabs">
        {([{value:"upcoming",label:"Upcoming"},{value:"my-teams",label:"My Teams"},{value:"past",label:"Past fixtures"}] as const).map(option =>
          <button key={option.value} type="button" className={filter===option.value ? "is-active" : ""} aria-pressed={filter===option.value} onClick={() => selectTab(option.value)}>{option.label}</button>
        )}
      </div>
      <div className="hc-live-hub-filter-tools">
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search teams, leagues, countries…" aria-label="Search games" className="hc-live-hub-search" />
      </div>
      {(countryFocus || leagueFocus || query) && <button type="button" className="hc-live-clear-filters" onClick={() => { setCountryFocus(""); setLeagueFocus(""); setQuery(""); }}>Clear all filters</button>}
      <details className="hc-live-discovery-toggle"><summary>Browse countries &amp; leagues</summary><div className="hc-live-discovery" aria-label="Browse schedules by region">
        {discoveryShortcuts.countries.length > 0 && <div className="hc-live-shortcut-section">
          <strong>Countries with fixtures</strong>
          <div className="hc-live-shortcut-chips">
            {discoveryShortcuts.countries.map(({name,games}) => <button key={name} type="button" aria-pressed={countryFocus === name}
              onClick={() => { setCountryFocus(current => current === name ? "" : name); setLeagueFocus(""); }} title={name + ": " + games + " fixtures"}>
              {name} <span>{games}</span>
            </button>)}
          </div>
        </div>}
        {discoveryShortcuts.leagues.length > 0 && <div className="hc-live-shortcut-section">
          <strong>Leagues to browse</strong>
          <div className="hc-live-shortcut-chips">
            {discoveryShortcuts.leagues.map(({name,games}) => <button key={name} type="button" aria-pressed={leagueFocus === name}
              onClick={() => setLeagueFocus(current => current === name ? "" : name)} title={name + ": " + games + " fixtures"}>
              {name} <span>{games}</span>
            </button>)}
          </div>
        </div>}
      </div></details>
    </section>
    {loadIssue==="schedule"?<p role="alert">Refresh failed. These are the previously loaded fixtures, and times may have changed.</p>:null}
    {message && <p className="hc-live-hub-message" role="status">{message}</p>}
    {filter!=="past"&&reminders===null&&!message?<p role="status">Saved reminders could not load. Refresh the schedule to try again.</p>:null}

    {(() => {
      const ordered=[...filtered].sort((a,b)=>filter==="past" ? b.fixture.tipoff-a.fixture.tipoff : a.fixture.tipoff-b.fixture.tipoff);
      const groups = new Map<string, typeof prepared>();
      for (const entry of ordered) {
        const country = entry.game.country || entry.home?.country || "Other countries";
        const league = entry.game.league_name || entry.home?.league_name || "Other leagues";
        const timeBucket = filter==="past" ? schedulePastDay(entry.game.scheduled_at) : getViewerUpcomingTimeBucket(entry.game.scheduled_at, clock);
        const key = (timeBucket ? timeBucket + " · " : "") + country + " / " + league;
        groups.set(key, [...(groups.get(key) || []), entry]);
      }
      return <section className="hc-live-hub-section" aria-label={filter === "my-teams" ? "My team games" : filter==="past" ? "Past fixtures" : "Upcoming games"}>

        {[...groups.entries()].map(([key, entries]) => <section key={key} className="hc-live-hub-section">
          <button type="button" aria-expanded={!collapsedLeagues.includes(key)} className="hc-live-section-heading" onClick={() => setCollapsedLeagues(current => current.includes(key) ? current.filter(value => value !== key) : [...current,key])}>
            <strong>{key}</strong><span>{entries.length} games {collapsedLeagues.includes(key) ? "＋" : "−"}</span>
          </button>
          {!collapsedLeagues.includes(key) && <div className="hc-live-hub-grid">{entries.map(entry =>
            <GameCard key={entry.game.id} entry={entry}/>)}</div>}
        </section>)}
      </section>;
    })()}

    {!filtered.length && <section className="hc-live-no-games"><CourtLines variant="circle" className="hc-court-empty-art" />
      {filter==="my-teams"&&followedIds===null
        ? <><h2>Could not confirm followed teams</h2><p>Refresh the schedule and try again.</p><button type="button" onClick={()=>void refreshNow()}>Refresh schedule</button></>
        : <><h2>{selectedWindow.length ? "No games match these filters" : filter==="my-teams" ? "No upcoming games for your followed teams" : filter==="past"?"No past fixtures in this window":"No games scheduled yet"}</h2><p>{selectedWindow.length?"Clear the filters or try another search.":"Browse the team directory while waiting for more fixtures."}</p><Link href="/teams" className="btn">Browse Teams</Link></>}
    </section>}
    <div className="hc-live-hub-footer"><span>Times and availability can change. Only approved league coverage is shown.</span><Link href="/teams">Explore teams <span aria-hidden="true">→</span></Link></div>
  </div></main>;
}
