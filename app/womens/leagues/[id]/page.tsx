"use client";

import { directoryLeagueFacts, directoryWebsite } from "../../../../lib/directory/profile-facts";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { countryFlag } from "../../../../lib/countryFlag";
import { supabase } from "../../../../lib/supabase";
import HoopFeedFromEntity from "../../../../components/HoopFeedFromEntity";
import HoopLoading from "../../../../components/HoopLoading";
import TeamLogo, { type LogoBackground } from "../../../../components/TeamLogo";
import DirectoryCorrectionLink from "../../../../components/DirectoryCorrectionLink";
import "../../../hoopcheck-brand-team.css";

type League = { id:string; name: string; country: string | null; level: string | null; logo_url: string | null; season?: string | null; website?: string | null };
type Club = { id: string; name: string; city: string | null; country: string | null; logo_url: string | null; logo_bg: LogoBackground | null };

export default function WomensLeaguePage() {
  const { id } = useParams<{ id: string }>();
  const [league, setLeague] = useState<League | null>();
  const [clubs, setClubs] = useState<Club[] | null>(null);
  useEffect(() => {
    let active = true;
    setLeague(undefined);
    setClubs(null);
    const controller = new AbortController();
    async function loadClubs() {
      const byId = new Map<string, Club>();
      for (let offset = 0; offset < 10000; offset += 100) {
        const result = await supabase.from("womens_teams").select("id,name,city,country,logo_url,logo_bg")
          .eq("league_id", id).eq("active", true).order("id").range(offset, offset + 99).abortSignal(controller.signal);
        if (result.error || !result.data || controller.signal.aborted) throw Error("Women's league clubs unavailable");
        for (const row of result.data) {
          if (byId.has(row.id)) throw Error("Women's league membership changed during paging");
          byId.set(row.id, row);
        }
        if (result.data.length < 100) return [...byId.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
      }
      throw Error("Women's league club paging limit reached");
    }
    void (async()=>{
      const leagueQuery=process.env.NEXT_PUBLIC_HOOPCHECK_DIRECTORY_PARITY_COLUMNS_ENABLED==="true"
        ? supabase.from("womens_leagues").select("id,name,country,level,logo_url,season,website").eq("id",id).eq("active",true).abortSignal(controller.signal).maybeSingle()
        : supabase.from("womens_leagues").select("id,name,country,level,logo_url").eq("id",id).eq("active",true).abortSignal(controller.signal).maybeSingle();
      const leagueResult=await leagueQuery;
      if(!active)return;
      setLeague(leagueResult.error||leagueResult.data?.id!==id?null:leagueResult.data as League);
      if(leagueResult.error||leagueResult.data?.id!==id)return;
      try{
        const rows=await loadClubs();
        if(active)setClubs(rows);
      }catch{if(active)setClubs(null);}
    })().catch(()=>{if(active){setLeague(null);setClubs(null);}});
    return () => { active = false; controller.abort(); };
  }, [id]);

  return <main className="hc-entity-profile-page hc-league-entity-profile">
    <nav className="hc-directory-switcher hc-profile-directory-switcher" aria-label="Browse HoopCheck directories">
      <Link href="/teams">Men’s Teams</Link>
      <Link href="/womens">Women’s Teams</Link>
      <Link href="/coaches">Coaches</Link>
      <Link href="/leagues">Leagues</Link>
      <Link href="/search">Global Search</Link>
    </nav>
    {league === undefined ? <HoopLoading /> : league?.id===id ? <>
      <section className="hero hc-team-look-hero hc-league-look-hero hc-league-look-hero--womens">
        <p className="eyebrow">Women’s League Research</p>
        <div className="hc-league-hero-id">
          <span className="hc-dir-crest hc-dir-crest--league"><TeamLogo name={league.name} logoUrl={league.logo_url} size={72} /></span>
        </div>
        <h1>{league.name}</h1>
        <p className="hc-team-hero-location">{countryFlag(league.country)} {league.country || "Country not listed"}</p>
        {league.level && <p className="hc-team-hero-kicker">{league.level}</p>}
        <div className="actions"><Link href="/womens" className="btn dark">Browse women’s teams</Link><DirectoryCorrectionLink kind="womens/leagues" id={league.id}/></div>
      </section>
      <section className="card" aria-label="League details"><dl className="hc-team-profile-facts">{directoryLeagueFacts(league).map(fact=>{const website=fact.label==="Website"?directoryWebsite(league.website):null;return <div key={fact.label}><dt>{fact.label}</dt><dd>{website?<a href={website} target="_blank" rel="noopener noreferrer">{fact.value}</a>:fact.value||"Not listed"}</dd></div>;})}</dl></section>
      <nav className="hc-league-profile-jumps" aria-label="League profile sections"><a href="#womens-league-history">Team history</a><a href="#womens-league-current-clubs">Current clubs</a></nav>
      <section id="womens-league-history" className="hero"><p className="eyebrow">Team Membership History</p><h2>Teams by season</h2><p>Verified season-by-season memberships are not available in this directory. Current affiliations are listed below.</p></section>
      <section id="womens-league-current-clubs" className="hero" aria-labelledby="womens-league-clubs">
        <p className="eyebrow">Teams in this league</p>
        <h2 id="womens-league-clubs">Professional organizations</h2>
        {clubs === null ? <p role="status">Teams could not load. Refresh the page to try again.</p> :
          clubs.length === 0 ? <p>No active teams are linked to this league yet.</p> :
          <div className="grid">
            {clubs.map(club => <Link className="card" key={club.id} href={`/womens/${club.id}`}>
              <TeamLogo name={club.name} logoUrl={club.logo_url} logoBg={club.logo_bg} size={40} /><h3>{club.name}</h3>
              <p>{[club.city, club.country].filter(Boolean).join(", ") || "Location not listed"}</p>
            </Link>)}
          </div>}
      </section>
      <HoopFeedFromEntity id={id} column="womens_league_id" />
    </> : <section className="hero"><h1>League unavailable</h1></section>}
  </main>;
}
