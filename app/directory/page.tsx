"use client";

import Link from "next/link";
import "../hoopcheck-brand-directory.css";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";
import SearchBar from "../../components/SearchBar";
import { useAuthState } from "../../components/AuthProvider";
import { useAccountWorkspaceAccess } from "../../components/useAccountWorkspaceAccess";
import {directoryExperimentKey,parseDirectoryVariant,assignDirectoryVariant,effectiveDirectoryVariant,type DirectoryVariant} from "../../lib/directory-layout-experiment";

import { categories, featureCategories, workspaceCategories, canDiscover } from "../../lib/directory/web-feature-catalog";
import { useWebMarketNavigationReady } from "../../components/useWebMarketNavigationReady";
import { rankSearch, searchAliases } from "../../lib/directory/search-relevance";

const groups = ["All", "Teams", "People", "Competitions", "Feedback", "Community", "Media", "Games", "Career & Trust", "Recruitment", "Workspaces", "Tools", "Account"] as const;

export default function DirectoryPage() {
  const [group, setGroup] = useState<(typeof groups)[number]>("All");
  const [query, setQuery] = useState("");
  const {signedIn,userId}=useAuthState();
  const [identity,setIdentity]=useState<{id:string;role:string}|null>(null);
  const role=signedIn&&identity?.id===userId?identity.role:"";
  const showPlayers=!signedIn||Boolean(role&&role!=="fan");
  const grants=useAccountWorkspaceAccess(userId,signedIn);
  const marketAvailable=useWebMarketNavigationReady();
  const experimentEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_DIRECTORY_EXPERIMENT_ENABLED==="true";
  const [consented,setConsented]=useState<DirectoryVariant|null>(null);
  useEffect(()=>{if(!experimentEnabled)return;try{setConsented(parseDirectoryVariant(window.localStorage.getItem(directoryExperimentKey)));}catch{}},[experimentEnabled]);
  function optIn(){if(!experimentEnabled)return;try{const seed=window.crypto.getRandomValues(new Uint32Array(1))[0];const variant=assignDirectoryVariant(seed);window.localStorage.setItem(directoryExperimentKey,variant);setConsented(variant);}catch{setConsented(null);}}
  function optOut(){try{window.localStorage.removeItem(directoryExperimentKey);}catch{}setConsented(null);}
  const layout=effectiveDirectoryVariant(experimentEnabled,consented);

  useEffect(() => {
    let active=true;
    setIdentity(null);
    if(signedIn&&userId)void supabase.from("profiles").select("account_type").eq("id",userId).maybeSingle().then(({data,error})=>{
      if(active&&!error&&data?.account_type)setIdentity({id:userId,role:data.account_type});
    });
    return ()=>{active=false;};
  },[signedIn,userId]);

  const visible = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const eligible = [...categories,...featureCategories,...workspaceCategories].filter((category) => {
      const access=category.access;
      if(access==="owner"||access==="staff"||access==="ambassador"){if(!grants?.[access])return false;}
      else if (!canDiscover(access,role,marketAvailable)) return false;
      if (category.href === "/players" && !showPlayers) return false;
      const matchesGroup = group === "All" || category.group === group;
      return matchesGroup;
    });
    return normalized ? rankSearch(eligible,normalized,c=>({primary:[c.title,...searchAliases(c.title)],secondary:[c.description,c.group]}),true) : eligible;
  }, [group, query, showPlayers, role, grants, marketAvailable]);

  return (
    <main className="hc-directory-page hc-unified-pro">
      <header className="hc-directory-intro hc-remodel-directory-banner">
        <div className="hc-remodel-directory-mark" aria-hidden="true"><svg viewBox="0 0 80 80" fill="none"><circle cx="40" cy="40" r="34"/><path d="m28 52 8-16 16-8-8 16-16 8Z"/><circle cx="40" cy="40" r="2"/></svg></div>
        <p className="hc-directory-kicker">Your next move starts here</p>
        <h1>Browse categories</h1>
        <p>Explore basketball directories, community, games, career tools and account services.</p>
      </header>

      <SearchBar className="hc-directory-search" value={query} onChange={setQuery} placeholder="Search HoopCheck features and directories" ariaLabel="Search HoopCheck features and directories" onSubmit={setQuery} />

      <div className="hc-directory-filters" aria-label="Filter directory categories">
        {groups.map((option) => (
          <button
            type="button"
            key={option}
            className="hc-directory-filter"
            aria-pressed={group === option}
            onClick={() => setGroup(option)}
          >
            {option}
          </button>
        ))}
      </div>

      {experimentEnabled?<section className="dashboard-card" aria-label="Optional directory layout experiment"><p>Try an optional directory layout experiment. Your browser stores only the chosen variant. No experiment telemetry or account identifiers are collected. Both layouts contain the same categories and permissions.</p>{consented?<><p role="status">Assigned layout: {layout==="compact"?"Compact grid":"Standard list"}</p><button type="button" className="btn" onClick={optOut}>Leave experiment</button></>:<button type="button" className="btn" onClick={optIn}>Join layout experiment</button>}</section>:null}
      <section className="hc-directory-list" aria-label="HoopCheck categories" style={layout==="compact"?{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,300px),1fr))",gap:8}:undefined}>
        {visible.length ? visible.map((category) => (
          <Link className="hc-directory-row" href={category.href} prefetch={category.access ? false : undefined} key={category.title}>
            <span className="hc-directory-emblem" style={{ "--emblem-color": category.color } as React.CSSProperties} aria-hidden="true">
              {category.icon}
            </span>
            <span className="hc-directory-copy">
              <strong>{category.title}</strong>
              <small>{category.description}</small>
            </span>
            <span className="hc-directory-arrow" aria-hidden="true">›</span>
          </Link>
        )) : (
          <p className="hc-directory-empty">No categories match your search.</p>
        )}
      </section>
    </main>
  );
}

