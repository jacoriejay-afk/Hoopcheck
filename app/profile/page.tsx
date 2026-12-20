"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import PrivateCoverPhoto from "../../components/PrivateCoverPhoto";
import SocialProfileHeader, { profileCover } from "../../components/SocialProfileHeader";
import { Volume01WebShortcut } from "../../components/Volume01Rewards";
import ProfileCourtPosts from "../../components/ProfileCourtPosts";
import OwnProfilePostsGrid from "../../components/OwnProfilePostsGrid";
import ProfileLatestPost from "../../components/ProfileLatestPost";
import { getCachedSession, supabase } from "../../lib/supabase";
import { readOwnProfile } from "../../lib/read-own-profile";
import { getEffectiveMembership } from "../../lib/billing/client-membership";
import HoopLoading from "../../components/HoopLoading";
import { HoopIcon, VerifiedBadge } from "../../components/HoopCheckUI";
import Surface from "../../components/Surface";
import HoopPassport from "../../components/HoopPassport";
import SocialProfileStats from "../../components/SocialProfileStats";
import ProfileShareButton from "../../components/ProfileShareButton";
import { clearSensitiveCaches } from "../../lib/clear-sensitive-caches";
import { useLanguage } from "../../components/LanguageProvider";
import { calculateProfileCompletion } from "../../lib/profile-completion";
import PlayerProfileCompletionCard from "../../components/PlayerProfileCompletionCard";
import PlayerJourney from "../../components/PlayerJourney";
import { getHoopCheckEntitlements } from "../../lib/membership-tier";

function calculatePostingStreak(rows: { activity_date: string }[]) {
  const dates = new Set(rows.map(row => String(row.activity_date).slice(0, 10)));
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  let cursor = dates.has(today) ? today : dates.has(yesterday) ? yesterday : "";
  if (!cursor) return 0;
  let count = 0;
  while (dates.has(cursor)) {
    count += 1;
    cursor = new Date(Date.parse(cursor + "T00:00:00.000Z") - 86400000).toISOString().slice(0, 10);
  }
  return count;
}

type ProfileSection = "about" | "posts" | "career";
function sectionForHash(hash: string, player: boolean): ProfileSection {
  if (hash === "#profile-about") return "about";
  if (hash === "#career-passport" || hash === "#identity-passport") return "career";
  if (hash === "#profile-latest-post" || hash === "#profile-posts") return "posts";
  return player ? "posts" : "about";
}

export default function ProfilePage() {
  const { t } = useLanguage();
  const [p, setP] = useState<any>(null);
  const [cover, setCover] = useState(profileCover(null));
  const [profileLayout, setProfileLayout] = useState<"standard" | "compact" | "showcase">("standard");
  const [socialLinks, setSocialLinks] = useState<{ label: string; url: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [postingStreak, setPostingStreak] = useState(0);
  const [canManageJourney, setCanManageJourney] = useState(false);
  const [careerShareOwner,setCareerShareOwner]=useState<string|null>(null);
  const [loadError, setLoadError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [section, setSection] = useState<ProfileSection>("about");
  useEffect(() => {
    if (!p?.id || loading) return;
    const sync = () => {
      const hash = window.location.hash;
      setSection(sectionForHash(hash, p.account_type === "player"));
      if (hash === "#profile-latest-post") {
        const latest = document.getElementById("profile-latest-post");
        if (latest instanceof HTMLDetailsElement) latest.open = true;
      }
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [p?.id, p?.account_type, loading]);
  useEffect(() => {
    if (section !== "posts" || window.location.hash !== "#profile-latest-post") return;
    const latest = document.getElementById("profile-latest-post");
    if (latest instanceof HTMLDetailsElement) latest.open = true;
  }, [section]);
  function openSection(next: ProfileSection) {
    setSection(next);
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(false);
    (async () => {
      const { data: { session } } = await getCachedSession();
      const user = session?.user;
      if (!user) {
        setLoading(false);
        return;
      }

      if (!active) return;
      setCover(profileCover(user.user_metadata?.hoopcheck_profile_cover));
      const savedLayout = user.user_metadata?.hoopcheck_profile_layout;
      setProfileLayout(savedLayout === "compact" || savedLayout === "showcase" ? savedLayout : "standard");
      const storedLinks = user.user_metadata?.hoopcheck_social_links;
      const safeLinks: { label: string; url: string }[] = [];
      for (const [key, label, domain] of [["instagram", "Instagram", "instagram.com"], ["tiktok", "TikTok", "tiktok.com"], ["youtube", "YouTube", "youtube.com"], ["website", "Website", ""]] as const) {
        const value = storedLinks?.[key];
        if (typeof value !== "string" || value.length > 250) continue;
        try {
          const parsed = new URL(value);
          if (parsed.protocol !== "https:" || parsed.username || parsed.password) continue;
          if (domain && parsed.hostname !== domain && parsed.hostname !== "www." + domain && !(key === "youtube" && parsed.hostname === "youtu.be")) continue;
          safeLinks.push({ label, url: parsed.href });
        } catch { /* Ignore invalid saved links. */ }
      }
      setSocialLinks(safeLinks);
      const result = await Promise.race([
        readOwnProfile(user.id, "id,display_name,username,first_name,last_name,account_type,bio,position,years_pro,current_country,current_team,height,player_verified,coach_verified,avatar_url,avatar_moderation_status,basketball_type,free_agent,hometown,nationality,interests,favorite_leagues,profile_visibility"),
        new Promise<any>((resolve) => setTimeout(() => resolve({ data: null, error: new Error("Profile request timed out") }), 8000)),
      ]);
      if (!active) return;
      if (result.error) { setLoadError(true); setLoading(false); return; }
      setP(result.data);
      if (result.data) {
        const { data: activity } = await supabase.from("feed_posting_activity").select("activity_date").eq("user_id", user.id).order("activity_date", { ascending: false }).limit(370);
        if (!active) return;
        setPostingStreak(calculatePostingStreak(activity || []));
      }
      setLoading(false);
    })().catch(() => { if (active) { setLoadError(true); setLoading(false); } });
    return () => { active = false; };
  }, [retryKey]);

  // Use provider-aware effective entitlements for Stripe and Apple, not a Stripe-only subscription read.
  useEffect(() => {
    let active = true;
    setCanManageJourney(false);setCareerShareOwner(null);
    if (p?.id && p.account_type === "player") {
      void getEffectiveMembership(p.id).then(({ data, error }) => {
        if (!active || error) return;
        const entitlements=getHoopCheckEntitlements({accountType:p.account_type,subscription:data});
        setCanManageJourney(entitlements.canUseProPassport);
        if(entitlements.canWriteHoopFeed)setCareerShareOwner(p.id);
      }).catch(() => { if (active) setCanManageJourney(false); });
    }
    return () => { active = false; };
  }, [p?.id, p?.account_type]);

  if (loading) {
    return (
      <main className="page-shell hc-member-profile-page" data-profile-layout={profileLayout}>
        <div className="page-container">
          <HoopLoading label={t("loading")} />
        </div>
      </main>
    );
  }

  if (!p) {
    return (
      <main className="page-shell hc-member-profile-page">
        <div className="page-container">
          <section className="hero-card">
            <h1>{t("profileUnavailable")}</h1>
            {loadError ? <p role="alert">Your profile could not be loaded. Please try again.</p> : null}
            {loadError ? <button type="button" className="btn" onClick={() => setRetryKey(v => v + 1)}>Retry profile</button> : <Link href="/account" className="btn">{t("editAccount")}</Link>}
          </section>
        </div>
      </main>
    );
  }

  const name = p.display_name || p.username || "HoopCheck Member";
  const completion = calculateProfileCompletion(p);
  const profileCompletion = completion.percentage;
  const firstMissingField = completion.nextMissing?.label ?? "profile details";
  const nextFieldAnchor = completion.nextMissing?.key ?? "profile-editor";

  return (
    <main className="page-shell hc-member-profile-page" data-profile-layout={profileLayout}>
      <div className="page-container">
        <SocialProfileHeader rewardProfileId={p.id} name={name} handle={p.username} avatarUrl={p.avatar_url} cover={cover} coverPhoto={<PrivateCoverPhoto key={p.id} owner={p.id} />}
          badge={(p.player_verified || p.coach_verified) && <VerifiedBadge label={p.player_verified ? "Verified player" : "Verified coach"} />}
          actions={<><Link href="/account#profile-editor" className="btn">{t("editProfile")}</Link>{p.account_type === "player" && p.profile_visibility === "public" && <ProfileShareButton path={"/players/" + encodeURIComponent(p.id)} title={name + " on HoopCheck"} />}</>}>
          {p.avatar_url && p.avatar_moderation_status === "pending" && <p className="muted">{t("photoReview")}</p>}
          {p.bio && <p className="hc-social-bio">{p.bio}</p>}
          {socialLinks.length > 0 && <nav aria-label="Social links" className="hc-profile-social-links">
            {socialLinks.map(link => <a key={link.label} href={link.url} target="_blank" rel="noopener noreferrer">{link.label}</a>)}
          </nav>}
          {postingStreak > 0 && <p className="hc-social-streak"><span aria-hidden="true">🔥</span> {postingStreak}-day streak</p>}
        </SocialProfileHeader>
        <Volume01WebShortcut owner={p.id}/>
        <SocialProfileStats userId={p.id} isOwn followTarget={p.account_type === "player" ? { type: "player", id: p.id } : null} />
        <nav className="hc-social-profile-nav" aria-label="Profile sections">
          <a href="#profile-posts" aria-current={section === "posts" ? "location" : undefined} onClick={() => openSection("posts")}>Posts</a>
          <a href="#profile-about" aria-current={section === "about" ? "location" : undefined} onClick={() => openSection("about")}>About</a>
          <a href="#career-passport" aria-current={section === "career" ? "location" : undefined} onClick={() => openSection("career")}>Career</a>
          <details className="hc-profile-nav-more">
            <summary>More</summary>
            <div className="hc-profile-nav-more__links">
              <a href="#profile-latest-post" onClick={event => { openSection("posts"); event.currentTarget.closest("details")?.removeAttribute("open"); }}>Latest Post</a>
              <Link href="/account#profile-appearance">Customize</Link>
              {p.account_type === "player" && (p.profile_visibility === "public"
                ? <Link href={"/players/" + encodeURIComponent(p.id)}>{t("profilePublic")}</Link>
                : <Link href="/account#visibility">{t("editVisibility")}</Link>)}
              {p.account_type === "player" && <Link href="/account#team-review-checklist">Team review checklist</Link>}
            </div>
          </details>
        </nav>
          {p.account_type === "player" ? <PlayerProfileCompletionCard profile={p} onPublished={() => setP((current: any) => ({ ...current, profile_visibility: "public" }))} /> : profileCompletion < 100 && <div className="hc-profile-completion">
            <div className="hc-profile-completion-copy"><strong>Profile {profileCompletion}% complete</strong><span>— add your {firstMissingField}</span><Link href={"/account#profile-editor-field-" + nextFieldAnchor}>Complete profile <span aria-hidden="true">→</span></Link></div>
            <div className="hc-profile-completion-track" role="progressbar" aria-label={t("profileCompleteness")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={profileCompletion}><span style={{width: profileCompletion + "%"}} /></div>
          </div>}
        <div className="hc-profile-tab-content" hidden={section !== "about"}>
        <Surface as="section" className="hc-profile-summary" id="profile-about" aria-label={t("profileOverview")}>
          <dl>
            <div><dt>{t("basketball")}</dt><dd>{p.basketball_type === "womens" ? t("womensBasketball") : p.basketball_type === "mens" ? t("mensBasketball") : t(p.account_type)}</dd></div>
            {p.account_type === "player" && (p.position || p.current_team || p.free_agent) &&
              <div><dt>{t("career")}</dt><dd>{[p.position, p.free_agent ? t("freeAgent") : p.current_team].filter(Boolean).join(" · ")}</dd></div>}
            <div><dt>{t("location")}</dt><dd>{[p.hometown, p.current_country || p.nationality].filter(Boolean).join(", ") ||
              <Link href="/account#profile-editor">{t("add")}</Link>}</dd></div>
          </dl>
          {p.interests && <p><strong>{t("interests")}</strong> {p.interests}</p>}
          {p.favorite_leagues && <p><strong>{t("favoriteLeagues")}</strong> {p.favorite_leagues}</p>}
        </Surface>

        </div>
        <div className="hc-profile-tab-content" hidden={section !== "posts"}>
        {section === "posts" && <><details id="profile-latest-post" className="hc-profile-latest-disclosure">
          <summary>Latest post</summary><ProfileLatestPost userId={p.id} />
        </details>
        <div id="profile-posts">{p.account_type === "player" ? <OwnProfilePostsGrid userId={p.id} /> : <ProfileCourtPosts key={p.id} profileId={p.id}/>}</div></>}
        </div>
        <div className="hc-profile-tab-content" hidden={section !== "career"}>

        {p.account_type === "player" && <div className="hc-profile-passport-anchor">
          <PlayerJourney playerId={p.id} isOwnProfile={true} canManage={canManageJourney} canShareCareer={careerShareOwner===p.id}
            playerName={name} verifiedPlayer={p.player_verified === true} />
        </div>}
        <div id={p.account_type === "player" ? "identity-passport" : "career-passport"} className="hc-profile-identity-passport">
          <HoopPassport name={name} accountType={p.account_type||"member"} username={p.username}
            verified={Boolean(p.player_verified||p.coach_verified)} country={p.current_country}
            position={p.account_type==="player"?p.position:null} team={p.account_type==="player"?p.current_team:null}/>
        </div>
        </div>
        <nav className="hc-profile-action-hub" aria-label="Profile quick links">
          <Link href="/membership" className="hc-profile-membership-link"><HoopIcon name="star" size={20} /><span>Membership &amp; Perks</span><HoopIcon name="chevron-right" size={18} /></Link>
          <div className="hc-profile-quick-grid">
            <Link href="/settings" className="hc-profile-quick-link"><HoopIcon name="settings" size={22} /><span>Settings</span></Link>
            <Link href="/messages" className="hc-profile-quick-link"><HoopIcon name="message-square" size={22} /><span>HoopChat</span></Link>
            <Link href="/notifications" className="hc-profile-quick-link"><HoopIcon name="bell" size={22} /><span>Alerts</span></Link>
            <Link href="/search" className="hc-profile-quick-link"><HoopIcon name="search" size={22} /><span>Search</span></Link>
            <Link href="/creator-studio" className="hc-profile-quick-link"><HoopIcon name="users" size={22} /><span>Creator Studio</span></Link>
            {(p.account_type === "agent" || p.account_type === "scout") && <Link href="/agent-studio" className="hc-profile-quick-link"><HoopIcon name="users" size={22} /><span>Professional Studio</span></Link>}
            <Link href={p.account_type === "fan" ? "/team-hub" : p.account_type === "agent" || p.account_type === "scout" ? "/agents-hq" : p.account_type === "coach" ? "/coach-placement" : p.account_type === "manager" || p.account_type === "club_admin" ? "/team-dashboard" : "/pre-sign"} className="hc-profile-quick-link"><HoopIcon name={p.account_type === "player" ? "clipboard-check" : "users"} size={22} /><span>{p.account_type === "fan" ? "Fan HQ" : p.account_type === "agent" || p.account_type === "scout" ? "Agents HQ" : p.account_type === "coach" ? "Coach Placement" : p.account_type === "manager" || p.account_type === "club_admin" ? "Team HQ" : "Pre-Sign"}</span></Link>
          </div>
        </nav>


        <details className="hc-profile-account-controls">
          <summary>{t("accountControls")}</summary>
          <section className="dashboard-card compact-section">
          <p className="muted">{t("hideProfileOrDelete")}</p>
          <div className="actions">
            <button type="button" className="btn dark" onClick={async () => {
              await supabase.auth.signOut();
              await clearSensitiveCaches();
              window.location.replace("/login");
            }}>{t("signOut")}</button>
            <button type="button" className="btn" onClick={async () => {
              if (!window.confirm("Deactivate your account profile? This will hide your profile from public HoopCheck listings and sign you out.")) return;
              const res = await fetch("/api/account/deactivate", { method: "POST" });
              const body = await res.json().catch(() => ({}));
              if (!res.ok) {
                window.alert(body.error || "Unable to deactivate account.");
                return;
              }
              await supabase.auth.signOut();
              await clearSensitiveCaches();
              window.location.replace("/login");
            }}>{t("deactivateAccount")}</button>
            <Link className="btn hc-danger-button" href="/privacy-center?request=deletion">{t("deleteAccount")}</Link>
          </div>
        </section>
        </details>

      </div>
    </main>
  );
}
