import { gameSchedulePublished } from "../../lib/game-schedule/release";
import type { Metadata } from "next";
import Link from "next/link";
import Logo from "../../components/Logo";
import { HoopIcon, type HoopIconName } from "../../components/HoopCheckUI";
import { BioLinkControls, GuestBioNavigation } from "./BioLinkControls";
import { signupLink } from "./campaign.mjs";
import styles from "./links.module.css";

export const metadata: Metadata = {
  title: "Official links",
  description: "Explore HoopCheck, create a free account and research the global basketball world.",
  alternates: { canonical: "/links" },
};

const linkIcons: Record<string, HoopIconName> = { "/":"basketball", "/directory":"search", "/pre-sign":"clipboard-check", "/membership":"shield-check", "/live-games":"calendar", "/feed":"message-square", "/hoopgroups":"users", "/teams":"basketball", "/womens":"users", "/leagues":"trophy", "/players":"user", "/coaches":"whistle", "/agents":"users", "/founder":"user", "/about":"basketball", "/partners":"users", "/support":"message-square" };

const groups = [
  { title: "Start here", compact: false, links: [
    { href: "/", title: "Official website", detail: "Your home for global basketball" },
    { href: "/directory", title: "Explore basketball", detail: "Teams, leagues and people" },
    { href: "/pre-sign", title: "Pre-Sign Check", detail: "Research before you commit" },
    { href: "/membership", title: "Memberships", detail: "Compare available plans" },
  ] },
  { title: "Around the game", compact: false, links: [
    ...(gameSchedulePublished?[{ href: "/live-games", title: "Game Schedule", detail: "Upcoming fixtures and tip-off times" }]:[]),
    { href: "/feed", title: "HoopFeed™", detail: "Member community · sign-in may be required" },
    { href: "/hoopgroups", title: "HoopGroups", detail: "Community spaces · account and availability may vary" },
  ] },
  { title: "Basketball directories", compact: true, links: [
    { href: "/teams", title: "Men’s teams", detail: "Explore the directory" },
    { href: "/womens", title: "Women’s teams", detail: "Explore the directory" },
    { href: "/leagues", title: "Leagues", detail: "Discover competitions" },
    { href: "/players", title: "Players", detail: "Discover basketball profiles" },
    { href: "/coaches", title: "Coaches", detail: "Research coaches" },
    { href: "/agents", title: "Agents & scouts", detail: "Explore professionals" },
  ] },
  { title: "Our story & business", compact: true, links: [
    { href: "/founder", title: "Meet our founder", detail: "The story behind HoopCheck" },
    { href: "/about", title: "About HoopCheck", detail: "Our mission" },
    { href: "/partners", title: "Partnerships", detail: "Work with HoopCheck" },
    { href: "/support", title: "Support", detail: "Get help" },
  ] },
];

export default async function LinksPage({ searchParams }: { searchParams: Promise<{ utm_source?: string | string[] }> }) {
  const params = await searchParams;
  return <main className={styles.root}>
    <div className={styles.hero}>
      <div className={styles.courtArt} aria-hidden="true"><svg viewBox="0 0 240 240" fill="none"><circle cx="120" cy="120" r="104"/><ellipse cx="120" cy="120" rx="48" ry="104"/><ellipse cx="120" cy="120" rx="104" ry="48"/><path d="M16 120h208M120 16v208"/></svg></div>
      <div className={styles.actions}><BioLinkControls /></div>
      <Logo variant="full" size={54} title="HoopCheck™" />
      <p className={styles.eyebrow}>YOUR GLOBAL COURT · OFFICIAL LINKS</p>
      <h1>Know who you’re signing with.</h1>
      <p className={styles.intro}>Research your next team. Discover the game. Connect with the global basketball community.</p>
      <div className={styles.entryActions}><Link className={styles.primary} href={signupLink(params.utm_source)}>Create your account <HoopIcon name="arrow-right" size={17}/></Link>
      <Link className={styles.signin} href="/login">Sign in <HoopIcon name="arrow-right" size={17}/></Link></div>
    </div>
    <section className={styles.socials} aria-label="Follow HoopCheck">
      <h2>Follow HoopCheck</h2>
      <a className={styles.socialLink} href="https://www.instagram.com/_hoopcheck/">
        <span className={styles.socialIcon} aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8">
            <rect x="3" y="3" width="18" height="18" rx="5" />
            <circle cx="12" cy="12" r="4" />
            <circle cx="17.4" cy="6.8" r="1" fill="currentColor" stroke="none" />
          </svg>
        </span>
        <span className={styles.linkCopy}><strong>Instagram</strong><small>@_hoopcheck</small></span>
        <HoopIcon name="arrow-up-right" size={18}/>
      </a>
      <a className={styles.socialLink} href="https://www.facebook.com/share/1E2g32zj8o/?mibextid=wwXIfr">
        <span className={styles.socialIcon} aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
            <path d="M14 21v-8h2.7l.4-3H14V8.1c0-.9.3-1.5 1.6-1.5H17V4a18 18 0 0 0-2.3-.2c-2.4 0-4 1.4-4 4v2.3H8v3h2.7V21z"/>
          </svg>
        </span>
        <span className={styles.linkCopy}><strong>Facebook</strong><small>HoopCheck</small></span>
        <HoopIcon name="arrow-up-right" size={18}/>
      </a>
    </section>
    <div className={styles.hubGrid}>{groups.map(group => {
      const links = <ul>{group.links.map(item => <li key={item.href}><Link className={styles.link} href={item.href}>
        <span className={styles.linkIcon} aria-hidden="true"><HoopIcon name={linkIcons[item.href] ?? "arrow-up-right"} size={24}/></span><span className={styles.linkCopy}><strong>{item.title}</strong><small>{item.detail}</small></span><span className={styles.arrow} aria-hidden="true">›</span>
      </Link></li>)}</ul>;
      return group.compact
        ? <details className={styles.disclosure} key={group.title}><summary>{group.title}</summary>{links}</details>
        : <section className={styles.group} key={group.title} aria-label={group.title}><h2>{group.title}</h2>{links}</section>;
    })}</div>
    <p className={styles.end}>Built for the game. · HoopCheck™</p>
    <GuestBioNavigation />
  </main>;
}
