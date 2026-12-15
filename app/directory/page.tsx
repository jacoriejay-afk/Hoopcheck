"use client";

import Link from "next/link";
import "../hoopcheck-brand-directory.css";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";
import SearchBar from "../../components/SearchBar";
import { useAuthState } from "../../components/AuthProvider";
import {directoryExperimentKey,parseDirectoryVariant,assignDirectoryVariant,effectiveDirectoryVariant,type DirectoryVariant} from "../../lib/directory-layout-experiment";

type FeatureCategory = {title:string;description:string;href:string;icon:string;color:string;group:string;access?:string};
const categories: FeatureCategory[] = [
  { title: "Professional Teams", description: "Follow your team and explore first-hand feedback.", href: "/teams", icon: "T", color: "#FF5A1F", group: "Teams" },
  { title: "Women's Basketball", description: "Follow women's teams and explore first-hand feedback.", href: "/womens", icon: "W", color: "#db2777", group: "Teams" },
  { title: "Coaches", description: "Research coaches through first-hand reviews.", href: "/coaches", icon: "C", color: "#2563eb", group: "People" },
  { title: "Agents & Scouts", description: "Find public basketball agent and scout profiles, with clear identity-check labels.", href: "/agents", icon: "A", color: "#f97316", group: "People" },
  { title: "Basketball Creators", description: "Explore opt-in media, podcasters, trainers and basketball storytellers.", href: "/creators", icon: "▶", color: "#0d9488", group: "People" },
  { title: "Find Players", description: "Search for players by username and discover public profiles.", href: "/players", icon: "P", color: "#7c3aed", group: "People" },
  { title: "Leagues & Competitions", description: "Browse national and international leagues.", href: "/leagues", icon: "L", color: "#059669", group: "Competitions" },
  { title: "Reviews & Analytics", description: "Read published reviews and team feedback.", href: "/reviews", icon: "★", color: "#d97706", group: "Feedback" },
  { title: "Alerts & Notifications", description: "Keep up with account and basketball updates.", href: "/notifications", icon: "!", color: "#0891b2", group: "Tools" },
];

const featureCategories: FeatureCategory[] = [
  {
    "title": "Game Schedule",
    "description": "Upcoming games, fixtures and game chat",
    "href": "/live-games",
    "icon": "G",
    "color": "#FF5A1F",
    "group": "Games"
  },
  {
    "title": "HoopFeed",
    "description": "Basketball posts and community",
    "href": "/feed",
    "icon": "F",
    "color": "#FF5A1F",
    "group": "Community",
    "access": "member"
  },
  {
    "title": "HoopChat",
    "description": "Messages and requests",
    "href": "/messages",
    "icon": "C",
    "color": "#FF5A1F",
    "group": "Community",
    "access": "member"
  },
  {
    "title": "HoopGroups",
    "description": "Basketball communities",
    "href": "/hoopgroups",
    "icon": "G",
    "color": "#FF5A1F",
    "group": "Community",
    "access": "member"
  },
  {
    "title": "Connections",
    "description": "People and teams you follow",
    "href": "/connections",
    "icon": "C",
    "color": "#FF5A1F",
    "group": "Community",
    "access": "network"
  },
  {
    "title": "HoopReels",
    "description": "Video browsing and rollout status",
    "href": "/reels",
    "icon": "R",
    "color": "#FF5A1F",
    "group": "Media",
    "access": "member"
  },
  {
    "title": "Creator Studio",
    "description": "Manage your creator showcase",
    "href": "/creator-studio",
    "icon": "C",
    "color": "#FF5A1F",
    "group": "Media",
    "access": "member"
  },
  {
    "title": "My Reel submissions",
    "description": "Submit videos for moderation",
    "href": "/reel-submissions",
    "icon": "R",
    "color": "#FF5A1F",
    "group": "Media",
    "access": "reel"
  },
  {
    "title": "Pre-Sign Check",
    "description": "Contract and club research",
    "href": "/pre-sign",
    "icon": "P",
    "color": "#FF5A1F",
    "group": "Career & Trust",
    "access": "player"
  },
  {
    "title": "Trust Index",
    "description": "Explore team trust and reliability",
    "href": "/trust-index",
    "icon": "T",
    "color": "#FF5A1F",
    "group": "Career & Trust"
  },
  {
    "title": "Scam Alerts",
    "description": "Player safety and suspicious offers",
    "href": "/scam-alerts",
    "icon": "!",
    "color": "#FF5A1F",
    "group": "Career & Trust"
  },
  {
    "title": "Career Passport",
    "description": "Your career profile",
    "href": "/profile#career-passport",
    "icon": "P",
    "color": "#FF5A1F",
    "group": "Career & Trust",
    "access": "player"
  },
  {
    "title": "Career History & Claims",
    "description": "Private career history and affiliation claims",
    "href": "/career-history",
    "icon": "H",
    "color": "#FF5A1F",
    "group": "Career & Trust",
    "access": "career"
  },
  {
    "title": "Verification Center",
    "description": "Professional identity and career verification",
    "href": "/verification",
    "icon": "V",
    "color": "#FF5A1F",
    "group": "Career & Trust",
    "access": "professional"
  },
  {
    "title": "Player Market",
    "description": "Recruitment access and availability",
    "href": "/player-market",
    "icon": "M",
    "color": "#FF5A1F",
    "group": "Recruitment",
    "access": "market"
  },
  {
    "title": "Coach Placement",
    "description": "Coaching opportunities",
    "href": "/coach-placement",
    "icon": "C",
    "color": "#FF5A1F",
    "group": "Recruitment",
    "access": "coach"
  },
  {
    "title": "Agent Studio",
    "description": "Agent and scout showcase",
    "href": "/agent-studio",
    "icon": "A",
    "color": "#FF5A1F",
    "group": "Recruitment",
    "access": "agent"
  },
  {
    "title": "Agents HQ",
    "description": "Agent and scout workspace",
    "href": "/agents-hq",
    "icon": "A",
    "color": "#FF5A1F",
    "group": "Workspaces",
    "access": "agent"
  },
  {
    "title": "Team HQ",
    "description": "Club management workspace",
    "href": "/team-dashboard",
    "icon": "T",
    "color": "#FF5A1F",
    "group": "Workspaces",
    "access": "team"
  },
  {
    "title": "Fan HQ",
    "description": "Follow your teams and games",
    "href": "/team-hub",
    "icon": "F",
    "color": "#FF5A1F",
    "group": "Workspaces",
    "access": "fan"
  },
  {
    "title": "Arena Check-in",
    "description": "Attendance and venue eligibility",
    "href": "/arena-checkin",
    "icon": "A",
    "color": "#FF5A1F",
    "group": "Games",
    "access": "arena"
  },
  {
    "title": "Travel Mode",
    "description": "Basketball discovery by country",
    "href": "/travel-mode",
    "icon": "T",
    "color": "#FF5A1F",
    "group": "Tools",
    "access": "member"
  },
  {
    "title": "Watchlist",
    "description": "Saved teams, leagues and coaches",
    "href": "/watchlist",
    "icon": "W",
    "color": "#FF5A1F",
    "group": "Tools",
    "access": "member"
  },
  {
    "title": "HoopCheck Intelligence",
    "description": "Guidance for basketball research and safety",
    "href": "/search",
    "icon": "I",
    "color": "#FF5A1F",
    "group": "Tools",
    "access": "intelligence"
  },
  {
    "title": "Profile & Account",
    "description": "Profile, settings and private workspaces",
    "href": "/account",
    "icon": "A",
    "color": "#FF5A1F",
    "group": "Account",
    "access": "member"
  },
  {
    "title": "Membership",
    "description": "Plans and subscription management",
    "href": "/membership",
    "icon": "M",
    "color": "#FF5A1F",
    "group": "Account"
  },
  {
    "title": "Privacy Center",
    "description": "Data export and deletion requests",
    "href": "/privacy-center",
    "icon": "P",
    "color": "#FF5A1F",
    "group": "Account",
    "access": "member"
  },
  {
    "title": "FAQ & HoopBot",
    "description": "Help, guidance and support",
    "href": "/support",
    "icon": "?",
    "color": "#FF5A1F",
    "group": "Account"
  }
];
const workspaceCategories: FeatureCategory[] = [
  {title:"Owner HQ",description:"Private owner workspace",href:"/owner-hq",icon:"O",color:"#FF5A1F",group:"Workspaces",access:"owner"},
  {title:"Ambassador HQ",description:"Ambassador workspace",href:"/ambassador-hq",icon:"A",color:"#FF5A1F",group:"Workspaces",access:"ambassador"},
  {title:"Admin Control Center",description:"Authorized staff and moderation tools",href:"/admin/directory",icon:"S",color:"#FF5A1F",group:"Workspaces",access:"staff"},
];
type WorkspaceAccess = {owner:boolean;staff:boolean;ambassador:boolean};
const groups = ["All", "Teams", "People", "Competitions", "Feedback", "Community", "Media", "Games", "Career & Trust", "Recruitment", "Workspaces", "Tools", "Account"] as const;

function canDiscover(access:string|undefined,role:string){
  if(!access)return true;
  if(access==="intelligence")return process.env.NEXT_PUBLIC_HOOPCHECK_INTELLIGENCE_ENABLED==="true";
  if(!role)return false;
  switch(access){
    case "member":return true;
    case "network":return ["player","agent","scout"].includes(role);
    case "player":return role==="player";
    case "professional":return role==="player"||role==="coach";
    case "career":return role==="player"&&process.env.NEXT_PUBLIC_HOOPCHECK_CAREER_CLAIMS_ENABLED==="true";
    case "reel":return role==="player"&&process.env.NEXT_PUBLIC_HOOPCHECK_REEL_SUBMISSIONS_ENABLED==="true";
    case "market":return ["player","coach","agent","scout","manager"].includes(role);
    case "coach":return role==="coach";
    case "agent":return role==="agent"||role==="scout";
    case "team":return ["coach","manager","club_admin"].includes(role);
    case "fan":return role==="fan";
    case "arena":return ["player","fan"].includes(role);
    default:return false;
  }
}

export default function DirectoryPage() {
  const [group, setGroup] = useState<(typeof groups)[number]>("All");
  const [query, setQuery] = useState("");
  const {signedIn,userId}=useAuthState();
  const [identity,setIdentity]=useState<{id:string;role:string}|null>(null);
  const role=signedIn&&identity?.id===userId?identity.role:"";
  const showPlayers=!signedIn||Boolean(role&&role!=="fan");
  const [workspace,setWorkspace]=useState<{id:string;access:WorkspaceAccess}|null>(null);
  const grants=signedIn&&workspace?.id===userId?workspace.access:null;
  useEffect(()=>{
    setWorkspace(null);
    if(!signedIn||!userId)return;
    const controller=new AbortController();
    void fetch("/api/account/workspaces",{cache:"no-store",signal:controller.signal}).then(response=>response.ok?response.json():null).then(result=>{
      if(!controller.signal.aborted&&result)setWorkspace({id:userId,access:{owner:result.owner===true,staff:result.staff===true,ambassador:result.ambassador===true}});
    }).catch(()=>{});
    return ()=>controller.abort();
  },[signedIn,userId]);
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
    return [...categories,...featureCategories,...workspaceCategories].filter((category) => {
      const access=category.access;
      if(access==="owner"||access==="staff"||access==="ambassador"){if(!grants?.[access])return false;}
      else if (!canDiscover(access,role)) return false;
      if (category.href === "/players" && !showPlayers) return false;
      const matchesGroup = group === "All" || category.group === group;
      const matchesQuery = !normalized ||
        category.title.toLowerCase().includes(normalized) ||
        category.description.toLowerCase().includes(normalized) || category.group.toLowerCase().includes(normalized);
      return matchesGroup && matchesQuery;
    });
  }, [group, query, showPlayers, role, grants]);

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
          <Link className="hc-directory-row" href={category.href === "/feed" && role === "fan" ? "/fan-feed" : category.href} prefetch={category.access ? false : undefined} key={category.title}>
            <span className="hc-directory-emblem" style={{ "--emblem-color": category.color } as React.CSSProperties} aria-hidden="true">
              {category.icon}
            </span>
            <span className="hc-directory-copy">
              <strong>{category.title}</strong>
              <small>{category.description}{category.href==="/player-market" ? " · Check current availability" : ""}</small>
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

