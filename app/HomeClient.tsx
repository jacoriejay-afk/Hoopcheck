"use client";

import Link from "next/link";
import "./hoopcheck-brand-home.css";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { getCachedSession, supabase } from "../lib/supabase";
import HoopLoading from "../components/HoopLoading";
import CategoryTile, { type CategoryTileKind } from "../components/CategoryTile";
import SearchBar from "../components/SearchBar";
import { HoopIcon } from "../components/HoopCheckUI";
import HomeDirectoryStats, { useHomeDirectoryStats } from "../components/HomeDirectoryStats";
import HomeDesktopIdentity from "../components/HomeDesktopIdentity";

const desktopViewport = "(min-width: 1024px)";
function subscribeToDesktopViewport(onChange: () => void) {
 const viewport = window.matchMedia(desktopViewport);
 viewport.addEventListener("change", onChange);
 return () => viewport.removeEventListener("change", onChange);
}
function getDesktopViewport() {
 return window.matchMedia(desktopViewport).matches;
}
function getServerDesktopViewport() {
 return false;
}

const categories:{label:string;subtitle:string;href:string;category:CategoryTileKind}[]=[
 {label:"Men’s Teams",subtitle:"Research teams before you sign",href:"/teams",category:"teams"},
 {label:"Women’s Teams",subtitle:"Explore women’s basketball",href:"/womens",category:"womens"},
 {label:"Coaches",subtitle:"Check coaching reputations",href:"/coaches",category:"coaches"},
 {label:"Leagues",subtitle:"Compare competitions",href:"/leagues",category:"leagues"},
 {label:"Players",subtitle:"Discover basketball players",href:"/players",category:"players"},
 {label:"Reviews",subtitle:"Real feedback from basketball players",href:"/reviews",category:"reviews"},
 {label:"Alerts",subtitle:"Follow important updates",href:"/notifications",category:"alerts"}
];

export default function Home({ sessionHint = false }: { sessionHint?: boolean }) {
 const router = useRouter();
 // A cookie name is only a rendering hint. Never use it to authorize access.
 const [phase, setPhase] = useState<"checking" | "guest" | "redirecting" | "error">(sessionHint ? "checking" : "guest");
 const [revision, setRevision] = useState(0);
 useEffect(() => {
   let active = true;
   let eventSeen = false;
   const settle = (signedIn: boolean) => {
     if (!active) return;
     clearTimeout(timer);
     setPhase(signedIn ? "redirecting" : "guest");
   };
   const timer = setTimeout(() => {
     if (active && !eventSeen && sessionHint) setPhase("error");
   }, 12000);
   const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
     if (!active) return;
     if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "TOKEN_REFRESHED") {
       eventSeen = true;
       settle(Boolean(session?.user));
     }
   });
   void getCachedSession().then(({ data, error }) => {
     if (!active || eventSeen) return;
     if (error) { clearTimeout(timer); if (sessionHint) setPhase("error"); return; }
     settle(Boolean(data.session?.user));
   }).catch(() => { if (active && !eventSeen && sessionHint) { clearTimeout(timer); setPhase("error"); } });
   return () => { active = false; clearTimeout(timer); listener.subscription.unsubscribe(); };
 }, [sessionHint, revision]);
 useEffect(() => {
   if (phase === "redirecting") router.replace("/dashboard");
 }, [phase, router]);
 if (phase === "checking" || phase === "redirecting") return <main className="page-shell"><HoopLoading label="Opening HoopCheck…"/></main>;
 if (phase === "error") return <main className="page-shell"><div className="page-container"><section className="hero-card"><h1>Session could not be restored</h1><p role="alert">Check your connection and try again.</p><button className="btn" onClick={() => { setPhase("checking"); setRevision(value => value + 1); }}>Try again</button> <Link className="btn dark" href="/login">Sign in</Link> <Link href="/directory">Browse directory</Link></section></div></main>;
 return <PublicHome/>;
}

function PublicHome(){
 const isDesktop = useSyncExternalStore(subscribeToDesktopViewport, getDesktopViewport, getServerDesktopViewport);
 const stats = useHomeDirectoryStats();
 useEffect(()=>{if(window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;const nodes=Array.from(document.querySelectorAll<HTMLElement>(".hc-ia-door,.hc-d3-membership-band"));nodes.forEach((node,index)=>{node.classList.add("hc-d3-reveal");node.style.transitionDelay=`${Math.min(index,4)*.06}s`;});const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add("is-visible");observer.unobserve(entry.target);}}),{threshold:.12});nodes.forEach(node=>observer.observe(node));return()=>observer.disconnect();},[]);
 return <main className="hc-template-home hc-home-redesign hc-ia-home hc-ia-public-home hc-courtside-remodel">
   <div className="hc-d3-desktop-only">{isDesktop && <HomeDesktopIdentity enabled={true} stats={stats}/>}</div>
   <div className="page-container">
   <div className="hc-d3-mobile-only">
   <header className="hc-ia-welcome"><div className="hc-remodel-court-art" aria-hidden="true"><svg viewBox="0 0 240 240" fill="none"><circle cx="120" cy="120" r="104"/><ellipse cx="120" cy="120" rx="48" ry="104"/><ellipse cx="120" cy="120" rx="104" ry="48"/><path d="M16 120h208M120 16v208"/></svg></div><p className="eyebrow">YOUR GLOBAL COURT</p><h1>Know who you’re <span>signing with.</span></h1><p className="muted">Research your next team. Discover the game. Connect with the global basketball community.</p><div className="hc-home-hero-actions"><Link href="/signup" className="hc-template-cta hc-home-cta">Create your account <HoopIcon name="arrow-right" size={17}/></Link><Link href="/login" className="hc-home-signin">Sign in <HoopIcon name="arrow-right" size={15}/></Link></div></header>
   <div className="hc-remodel-search-block"><p>Find your next opportunity</p><SearchBar className="hc-ia-search" name="q" placeholder="Search basketball…" ariaLabel="Search basketball directory: teams, leagues, coaches or players"/></div>
   <nav className="hc-public-quick-links" aria-label="Basketball shortcuts">
     <Link href="/live-games" className="hc-public-quick-link"><span className="hc-remodel-action-icon"><HoopIcon name="basketball" size={28}/></span><span><strong>Game Schedule</strong><small>Upcoming fixtures and tip-off times</small></span><HoopIcon name="arrow-right" size={18}/></Link>
     <Link href="/pre-sign" className="hc-public-quick-link"><span className="hc-remodel-action-icon"><HoopIcon name="clipboard-check" size={28}/></span><span><strong>Pre-sign check</strong><small>Six checks before signing</small></span><HoopIcon name="arrow-right" size={18}/></Link>
   </nav>
   <HomeDirectoryStats stats={isDesktop ? [] : stats} />
   </div>
   <div className="hc-d3-desktop-search"><SearchBar className="hc-ia-search" name="q" placeholder="Search basketball…" ariaLabel="Search basketball directory: teams, leagues, coaches or players"/></div>
   <div className="hc-d3-desktop-only"><Link href="/pre-sign" className="hc-smooth-presign-link"><strong>PRE-SIGN CHECK</strong><span>Research the club before you commit</span><HoopIcon name="arrow-right" size={18}/></Link></div>
   <section className="hc-ia-section"><div className="hc-ia-section-heading"><div><h2>Explore basketball</h2></div><Link href="/directory">All directories <HoopIcon name="arrow-right" size={15}/></Link></div><div className="hc-template-category-grid hc-home-category-grid hc-ia-door-grid">{categories.map(category=><CategoryTile key={category.label} label={category.label} category={category.category} href={category.href} description={category.subtitle} className="hc-home-category-tile"/>)}</div></section>
   <div className="hc-d3-live-band hc-d3-desktop-only"><Link href="/live-games"><span>GAME SCHEDULE</span><span>SEE UPCOMING GAMES →</span></Link></div>
   <section className="hc-d3-membership-band hc-d3-desktop-only"><Link href="/membership"><span>MEMBERSHIP</span><span>EXPLORE OPTIONS →</span></Link></section>
   <section className="hc-remodel-community" aria-labelledby="hc-remodel-community-title"><div className="hc-ia-section-heading"><h2 id="hc-remodel-community-title">Beyond the court</h2></div><div className="hc-remodel-community-grid"><Link href="/feed"><HoopIcon name="message-square" size={28}/><strong>HoopFeed™</strong><small>The basketball conversation</small><HoopIcon name="arrow-up-right" size={18}/></Link><Link href="/hoopgroups"><HoopIcon name="users" size={28}/><strong>HoopGroups</strong><small>Find your community</small><HoopIcon name="arrow-up-right" size={18}/></Link><Link href="/membership"><HoopIcon name="shield-check" size={28}/><strong>Membership</strong><small>Explore eligible member tools</small><HoopIcon name="arrow-up-right" size={18}/></Link></div></section>
   <section className="hc-ia-section" aria-labelledby="hc-about-platform-title"><div className="hc-ia-section-heading"><div><h2 id="hc-about-platform-title">What is HoopCheck?</h2></div><Link href="/about">About HoopCheck <HoopIcon name="arrow-right" size={15}/></Link></div><p>HoopCheck is a global basketball discovery and research platform. Professional players can research teams, coaches and leagues before considering an overseas contract. Fans can follow basketball organizations and find upcoming games, while eligible members can explore firsthand player feedback.</p><p>Start with the <Link href="/directory">basketball directory</Link> or use <Link href="/pre-sign">Pre-Sign Check</Link> to prepare questions about a potential contract. Learn about our <Link href="/community-guidelines">community standards</Link> and how <Link href="/membership">membership access</Link> works.</p></section>
 </div></main>;
}
