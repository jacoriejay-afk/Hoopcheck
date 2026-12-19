"use client";

import { directoryClubFacts, directoryLeagueHref, directoryWebsite } from "../../../lib/directory/profile-facts";
import { readTeamReviewEligibility, teamReviewEligibilityMessage, teamReviewEligibilityStep, type TeamReviewEligibility } from "../../../lib/career/team-review-eligibility";

import ShareCardButton from "../../../components/ShareCardButton";
import { getEffectiveMembership } from "../../../lib/billing/client-membership";


import HoopFeedFromEntity from "../../../components/HoopFeedFromEntity";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "../../../components/LanguageProvider";

type ReviewVerification = {
  review_id: string;
  player_verified: boolean | null;
};

import Link from "next/link";
import { usePublicTeamIdentity } from "./PublicTeamContext";
import "../../hoopcheck-brand-team.css";
import FanTeamPosts from "../../../components/FanTeamPosts";

import { useParams } from "next/navigation";

import { supabase } from "../../../lib/supabase";
import { getHoopCheckEntitlements } from "../../../lib/membership-tier";
import { submitReviewReport } from "../../../lib/review-reports";
import HoopLoading from "../../../components/HoopLoading";
import { VerifiedBadge } from "../../../components/HoopCheckUI";
import ReviewCommunityActions from "../../../components/ReviewCommunityActions";
import TrustScoreDial from "../../../components/TrustScoreDial";
import Surface from "../../../components/Surface";
import OfficialReviewResponse from "../../../components/OfficialReviewResponse";
import TeamPayTimeline from "../../../components/TeamPayTimeline";
import TeamProfileHero from "../../../components/TeamProfileHero";
import ReviewMembershipGate from "../../../components/ReviewMembershipGate";
import ClubBrandStudio from "../../../components/ClubBrandStudio";
import ClaimedTeamLogoEditor from "../../../components/ClaimedTeamLogoEditor";
import ClaimProfileButton from "../../../components/ClaimProfileButton";
import TeamOfficialUpdates from "../../../components/TeamOfficialUpdates";
import TeamFanGroupEntry from "../../../components/TeamFanGroupEntry";
import FanBasketballSideSwitch from "../../../components/FanBasketballSideSwitch";
import { summarizeRatedCategory } from "../../../lib/team-profile-rating-threshold";

type Team = {
  id: string;
  name: string;
  country: string | null;
  league_name: string | null;
  league_id: string | null;
  city: string | null;
  logo_url?: string | null;
  logo_bg?: "transparent" | "light" | "dark" | null;
  website?: string | null;
};

type Coach = {
  id: string;
  name: string;
  country: string | null;
  city: string | null;
};

type League = {
  season: string | null;
  id: string;
  name: string;
  country: string | null;
  level: string | null;
};

type Review = {
  id: string;
  overall_rating: number;
  communication_rating: number | null;
  professionalism_rating: number | null;
  development_rating: number | null;
  payment_rating: number | null;
  pay_on_time_rating: number | null;
  housing_rating: number | null;
  medical_support_rating: number | null;
  coaching_quality_rating: number | null;
  facilities_rating: number | null;
  playing_time_honesty_rating: number | null;
  title: string | null;
  body: string;
  created_at: string;
  is_anonymous?: boolean;
  player_verified?: boolean;
  player_season?: string | null;
};

function averageCategory(
  reviews: Review[],
  key: "pay_on_time_rating" | "housing_rating" | "medical_support_rating" | "communication_rating" | "coaching_quality_rating" | "facilities_rating" | "playing_time_honesty_rating",
): number | null {
  const values = reviews.map(review => review[key]).filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function RatingBar({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  const percentage = Math.max(
    0,
    Math.min(100, (value / 5) * 100)
  );

  return (
    <div
      style={{
        marginBottom: "18px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: "12px",
          marginBottom: "7px",
          fontSize: "13px",
          fontWeight: 800,
          textTransform: "uppercase",
          letterSpacing: "0.4px",
        }}
      >
        <span>{label}</span>

        <span
          style={{
            color: "var(--orange)",
          }}
        >
          {value.toFixed(1)}
        </span>
      </div>

      <div
        style={{
          height: "8px",
          background: "#252525",
          borderRadius: "999px",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${percentage}%`,
            height: "100%",
            background: "var(--orange)",
            borderRadius: "999px",
          }}
        />
      </div>
    </div>
  );
}

export default function TeamDetailPage() {
  const publicIdentity = usePublicTeamIdentity();
  const { formatDate, t, language } = useLanguage();
  const params = useParams();

  const id = Array.isArray(params.id)
    ? params.id[0]
    : params.id;

  const [team, setTeam] =
    useState<Team | null>(null);

  const [history, setHistory] = useState<any[]>([]);

  const [league, setLeague] =
    useState<League | null>(null);


  const [coaches, setCoaches] =
    useState<Coach[]>([]);
  const [coachesLoadError, setCoachesLoadError] = useState(false);

  const [reviews, setReviews] =
    useState<Review[]>([]);

  const [trustScoreData, setTrustScoreData] = useState<{score:number|null;reviewCount:number;verifiedReviewCount:number;explanation:string;averageRating:number|null}|null>(null);

  const [publicSummary, setPublicSummary] = useState({
    review_count: 0,
    overall_rating: null as number | null,
    communication_rating: null as number | null,
    professionalism_rating: null as number | null,
    development_rating: null as number | null,
    payment_rating: null as number | null,
  });

  const [hasAccess, setHasAccess] =
    useState(false);
  const [accountType, setAccountType] = useState<string>("");
  const [hasApprovedTeamClaim, setHasApprovedTeamClaim] = useState(false);
  const [membershipPlan, setMembershipPlan] = useState<string>("");
  const [knownPlayerFollowers, setKnownPlayerFollowers] = useState<string[]>([]);
  const [teamReviewCount, setTeamReviewCount] = useState(0);
  const [teamFollowerCount, setTeamFollowerCount] = useState(0);
  const [reviewTier, setReviewTier] = useState<"free" | "pro" | "premium" | "member">("free");
  const [canReadFullReviews, setCanReadFullReviews] = useState(false);
  const [writeReceipt, setWriteReceipt] = useState<{teamId:string;allowed:boolean;reason:TeamReviewEligibility|null}|null>(null);
  const reviewAuthGeneration=useRef(0);
  const [reviewAuthRevision,setReviewAuthRevision] = useState(0);
  const canWriteReviews = writeReceipt !== null && writeReceipt.teamId === id && writeReceipt.allowed;
  const teamEligibility = writeReceipt !== null && writeReceipt.teamId === id ? writeReceipt.reason : null;
  useEffect(()=>{
    const {data}=supabase.auth.onAuthStateChange(()=>{reviewAuthGeneration.current++;setAccountType("");setWriteReceipt(null);setReviewAuthRevision(n=>n+1);});
    return ()=>data.subscription.unsubscribe();
  },[]);

  const [loading, setLoading] =
    useState(true);
  const [activeProfileTab, setActiveProfileTab] = useState<"overview" | "reviews" | "pay-transparency" | "fan-group" | "coaches">("overview");

  useEffect(() => {
    const syncTab = () => {
      if (["#reviews", "#team-reviews-panel"].includes(window.location.hash)) setActiveProfileTab("reviews");
      if (["#fan-hq", "#fan-group", "#team-fan-group-panel"].includes(window.location.hash)) setActiveProfileTab("fan-group");
      if (["#roster", "#players", "#team-players-panel", "#roster-board", "#team-roster-board-panel"].includes(window.location.hash)) setActiveProfileTab("overview");
      if (["#coaches", "#team-coaches-panel"].includes(window.location.hash)) setActiveProfileTab("coaches");
      if (["#overview", "#team-overview-panel"].includes(window.location.hash)) setActiveProfileTab("overview");
      if (accountType && accountType !== "fan" && ["#pay-transparency", "#team-pay-transparency-panel"].includes(window.location.hash)) setActiveProfileTab("pay-transparency");
    };
    syncTab();
    window.addEventListener("hashchange", syncTab);
    return () => window.removeEventListener("hashchange", syncTab);
  }, [accountType]);

  useEffect(() => {
    if ((!accountType || accountType === "fan") && activeProfileTab === "pay-transparency") {
      setActiveProfileTab("overview");
    }
  }, [accountType, activeProfileTab]);

  const [reviewLoading, setReviewLoading] =
    useState(false);

  const [reportReviewId, setReportReviewId] =
    useState<string | null>(null);

  const [reportReason, setReportReason] =
    useState("");

  const [reportLoading, setReportLoading] =
    useState(false);

  const [reportMessage, setReportMessage] =
    useState("");

  useEffect(() => {
    let active = true;
    const reviewGeneration=reviewAuthGeneration.current;
    setLoading(true);
    setTeam(null);
    setCoaches([]);
    setCoachesLoadError(false);
    async function loadTeam() {
      if (!id) {
        setLoading(false);
        return;
      }

      const {
        data: teamData,
        error: teamError,
      } = await supabase
        .from("teams")
        .select(
          "id, name, country, league_name, league_id, city, logo_url, logo_bg, website"
        )
        .eq("id", id)
        .maybeSingle();

      if (!active) return;
      if (
        teamError ||
        !teamData
      ) {
        setTeam(null);
        setLoading(false);
        return;
      }

      if (!active) return;
      setTeam(teamData);
      setLoading(false);
      const { count: approvedReviewCount } = await supabase.from("reviews").select("id", { count: "exact", head: true }).eq("team_id", id).eq("status", "approved");
      if (!active) return;
      setTeamReviewCount(approvedReviewCount || 0);

      const { data: membershipData } = await supabase.from("team_league_memberships").select("id,league_id,season,start_date,end_date,active").eq("team_id", id).eq("active", true).order("season", { ascending: false });
      if (!active) return;
      if (membershipData) {
        const leagueIds = membershipData.map((x) => x.league_id);
        const { data: leagueRows } = leagueIds.length ? await supabase.from("leagues").select("id,name").in("id", leagueIds) : { data: [] as any[] };
        if (!active) return;
        setHistory(membershipData.map((x) => ({ ...x, league: leagueRows?.find((l) => l.id === x.league_id) })));
      }

      const [leagueResult, coachesResult] =
        await Promise.all([
          teamData.league_id
            ? supabase
                .from("leagues")
                .select("id, name, country, level, season")
                .eq("id", teamData.league_id)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          supabase
            .from("coaches")
            .select("id, name, country, city")
            .eq("current_team_id", id)
            .eq("active", true)
            .order("name"),
        ]);

      if (!active) return;
      if (!leagueResult.error && leagueResult.data) {
        setLeague(leagueResult.data);
      }

      if (!active) return;
      setCoachesLoadError(Boolean(coachesResult.error));
      if (coachesResult.error) console.error("Unable to load team coaches:", coachesResult.error);
      setCoaches(coachesResult.error ? [] : (coachesResult.data || []));

      const { data: { session } } = await supabase.auth.getSession();
      if (!active) return;
      const user = session?.user;

      if (user) {
        const { data: sharedProfiles } = await supabase.rpc("get_shared_team_followers", { p_team_id: id });
      if (!active) return;
        setKnownPlayerFollowers((sharedProfiles || []).map((row: any) => row.display_name).filter(Boolean));
      }
      if (!active) return;
      if (!user) {
        setLoading(false);
        return;
      }

      const [
        profileResult,
        subscriptionResult,
        adminResult,
      ] = await Promise.all([
        supabase
          .from("profiles")
          .select("account_type")
          .eq("id", user.id)
          .maybeSingle(),

        getEffectiveMembership(user.id),

        supabase.rpc(
          "is_current_user_admin_or_moderator"
        ),
      ]);

      if (!active) return;
      const subscription = subscriptionResult.data;
      setAccountType(profileResult.data?.account_type || "");
      setMembershipPlan(subscription?.plan || "");

      const isAdmin = adminResult.data === true;
      const entitlements = getHoopCheckEntitlements({
        accountType: profileResult.data?.account_type,
        subscription,
        isAdmin,
      });
      setHasAccess(entitlements.hasPaidMembership);

      const response = await fetch(`/api/review-access?entityType=team&entityId=${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${session?.access_token || ""}` },
        cache: "no-store",
      });
      if (!active) return;
      const reviewPayload = response.ok ? await response.json() : null;
      const tier = (reviewPayload?.tier || "free") as typeof reviewTier;
      setReviewTier(tier);
      const fullRead = reviewPayload?.canReadFull === true;
      setCanReadFullReviews(fullRead);
      const after = await supabase.auth.getSession();
      if (!active || reviewGeneration !== reviewAuthGeneration.current || after.error || after.data.session?.user.id !== user.id || after.data.session.access_token !== session?.access_token) return;
      if (reviewPayload?.accountType === "player" && typeof reviewPayload.canWrite === "boolean") {
        setWriteReceipt({teamId:id,allowed:reviewPayload.canWrite,reason:readTeamReviewEligibility(reviewPayload.teamReviewEligibility)});
      }
      setHasAccess(entitlements.hasPaidMembership);
      setReviewLoading(fullRead);
      const summary = reviewPayload?.summary;
      if (summary) {
        setPublicSummary({
          review_count: Number(summary.review_count || 0),
          overall_rating: summary.overall_rating == null ? null : Number(summary.overall_rating),
          communication_rating: summary.communication_rating == null ? null : Number(summary.communication_rating),
          professionalism_rating: summary.professionalism_rating == null ? null : Number(summary.professionalism_rating),
          development_rating: summary.development_rating == null ? null : Number(summary.development_rating),
          payment_rating: summary.payment_rating == null ? null : Number(summary.payment_rating),
        });
      }
      if (fullRead && Array.isArray(reviewPayload?.reviews)) {
        const reviewData = reviewPayload.reviews as Review[];
        const reviewIds = reviewData.map((review) => review.id);
        const { data: verificationData } = reviewIds.length
          ? await supabase.rpc("get_review_verification", { p_review_ids: reviewIds })
          : { data: [] };
        if (!active) return;
      const verifiedByReview = Object.fromEntries((verificationData as ReviewVerification[] | null || []).map((item) => [item.review_id, Boolean(item.player_verified)]));
        setReviews(reviewData.map((review) => ({ ...review, player_verified: verifiedByReview[review.id] || false })));
      } else {
        setReviews([]);
      }
      setReviewLoading(false);

      setLoading(false);
    }

    loadTeam();
    return () => { active = false; };
  }, [id,reviewAuthRevision]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    if (!hasAccess) { setTrustScoreData(null); return () => { active = false; }; }
    void (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch(`/api/trust-score?entityType=team&entityId=${encodeURIComponent(id)}`, {
        headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}, cache: "no-store",
      });
      const payload = response.ok ? await response.json() : null;
      if (active && payload) setTrustScoreData(payload);
    })().catch(() => { if (active) setTrustScoreData(null); });
    return () => { active = false; };
  }, [id, hasAccess]);

  async function submitReport() {
    if (!reportReviewId) {
      return;
    }

    if (!reportReason) {
      setReportMessage(
        "Please select a reason for reporting this review."
      );
      return;
    }

    setReportLoading(true);
    setReportMessage("");

    const result = await submitReviewReport(
      reportReviewId,
      reportReason
    );

    if (!result.success) {
      setReportMessage(result.message);
      setReportLoading(false);
      return;
    }

    setReportMessage(
      "Report submitted. Our moderation team will review it."
    );

    setReportLoading(false);
  }

  function closeReportModal() {
    if (reportLoading) {
      return;
    }

    setReportReviewId(null);
    setReportReason("");
    setReportMessage("");
  }

  if (loading) {
    return (
      <main className="hc-entity-profile-page hc-team-entity-profile">
<section className="hero hc-team-profile-hero">
          <div className="eyebrow">
            HoopCheck
          </div>

          {publicIdentity && <>
            <h1>{publicIdentity.name}</h1>
            {publicIdentity.location && <p>{publicIdentity.location}</p>}
            {publicIdentity.leagueName && <p>League: {publicIdentity.leagueId ? <Link href={`/leagues/${encodeURIComponent(publicIdentity.leagueId)}`}>{publicIdentity.leagueName}</Link> : publicIdentity.leagueName}</p>}
            <p>Explore this basketball club on HoopCheck. Eligible members can research firsthand player experiences before making a career decision.</p>
            <Link href="/teams">Browse basketball teams</Link>
          </>}
          <HoopLoading label={t("loadingTeamIntelligence")} />
        </section>
      </main>
    );
  }

  if (!team) {
    return (
      <main className="hc-entity-profile-page hc-team-entity-profile">
<section className="hero">
          <div className="eyebrow">
            404
          </div>

          <h1>
            Team not found.
          </h1>

          <p>
            We couldn&apos;t find that team
            in the HoopCheck database.
          </p>

          <div className="actions">
            <Link
              href="/teams"
              className="btn"
            >
              Back To Teams
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const average =
    reviews.length > 0
      ? reviews.reduce(
          (
            total,
            review
          ) =>
            total +
            Number(
              review.overall_rating
            ),
          0
        ) / reviews.length
      : 0;

  const communication =
    reviews.length > 0
      ? reviews.reduce(
          (
            total,
            review
          ) =>
            total +
            Number(
              review.communication_rating ||
                0
            ),
          0
        ) / reviews.length
      : 0;

  const professionalism =
    reviews.length > 0
      ? reviews.reduce(
          (
            total,
            review
          ) =>
            total +
            Number(
              review.professionalism_rating ||
                0
            ),
          0
        ) / reviews.length
      : 0;

  const development =
    reviews.length > 0
      ? reviews.reduce(
          (
            total,
            review
          ) =>
            total +
            Number(
              review.development_rating ||
                0
            ),
          0
        ) / reviews.length
      : 0;

  const payment =
    reviews.length > 0
      ? reviews.reduce(
          (
            total,
            review
          ) =>
            total +
            Number(
              review.payment_rating ||
                0
            ),
          0
        ) / reviews.length
      : 0;

  return (
    <main className="hc-entity-profile-page hc-team-entity-profile">

<FanBasketballSideSwitch lockedHint />
      <TeamProfileHero
        teamId={team.id}
        name={team.name}
        country={team.country || t("countryNotListed")}
        city={team.city}
        leagueName={league?.name || team.league_name}
        logoUrl={team.logo_url}
        logoBg={team.logo_bg}
        level={league?.level}
        seasonLabel={history.find(item => item.season)?.season || league?.season || undefined}
        reviewCount={teamReviewCount}
        followerCount={teamFollowerCount}
        trustScore={trustScoreData}
        onFollowerCountChange={setTeamFollowerCount}
        onOpenFanGroup={() => setActiveProfileTab("fan-group")}
      />
      <ShareCardButton key={team.id} kind="team" id={team.id}/>
      <Link className="btn" href={"/pre-sign?directory=men&teamId="+encodeURIComponent(team.id)}>Pre-Sign Check for this club</Link>
      <HoopFeedFromEntity id={team.id} column="club_id" />
      <nav className="hc-team-profile-nav" aria-label="Team profile sections" style={{position:"sticky",top:"var(--hc-header-height, 72px)",zIndex:20,maxWidth:"100%",overflowX:"auto",overscrollBehaviorX:"contain",WebkitOverflowScrolling:"touch",borderRadius:16,backdropFilter:"blur(16px)",WebkitBackdropFilter:"blur(16px)",background:"var(--surface, rgba(24,27,36,.92))"}}>
        <div role="tablist" aria-label="Team profile tabs" style={{display:"flex",flexWrap:"nowrap",width:"max-content",minWidth:"100%"}} onKeyDown={(event) => { if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return; event.preventDefault(); const tabs = ["overview", "coaches", "reviews", "fan-group", ...(accountType && accountType !== "fan" ? ["pay-transparency"] : [])] as Array<typeof activeProfileTab>; const index = tabs.indexOf(activeProfileTab); const next = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs[tabs.length - 1] : tabs[(index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]; setActiveProfileTab(next); const target = document.getElementById(`team-${next}-tab`); target?.focus(); target?.scrollIntoView({block:"nearest",inline:"nearest"}); }}>{(["overview", "coaches", "reviews", "fan-group", ...(accountType && accountType !== "fan" ? ["pay-transparency"] : [])] as Array<typeof activeProfileTab>).map(tab => <button key={tab} type="button" role="tab" style={{minHeight:44,padding:"10px 14px",flexShrink:0,whiteSpace:"nowrap",touchAction:"manipulation"}} id={`team-${tab}-tab`} aria-selected={activeProfileTab === tab} aria-controls={`team-${tab}-panel`} tabIndex={activeProfileTab === tab ? 0 : -1} onClick={() => setActiveProfileTab(tab)}>{tab === "fan-group" ? "Fan Group" : tab === "pay-transparency" ? "Pay Transparency" : tab.charAt(0).toUpperCase() + tab.slice(1)}</button>)}</div>
      </nav>
      <div id="team-overview-panel" role="tabpanel" aria-labelledby="team-overview-tab" hidden={activeProfileTab !== "overview"}><div className="hc-team-profile-overview-grid">
        <section className="hc-team-profile-about" aria-labelledby="hc-team-about-title">
          <p className="hc-team-profile-kicker">CLUB OVERVIEW</p>
          <h2 id="hc-team-about-title">About {team.name}</h2>
          <p>{team.name} is a basketball club{team.city ? ` based in ${team.city}` : team.country ? ` based in ${team.country}` : ""}{league?.name || team.league_name ? `, competing in ${league?.name || team.league_name}` : ""}.</p>
          <dl className="hc-team-profile-facts">
            {directoryClubFacts({...team,league_name:league?.name||team.league_name}).map(fact=>{const leagueHref=fact.label==="League"?directoryLeagueHref("men",team.league_id):null;const website=fact.label==="Website"?directoryWebsite(team.website):null;return <div key={fact.label}><dt>{fact.label}</dt><dd>{leagueHref?<Link href={leagueHref}>{fact.value||"Open league profile"}</Link>:website?<a href={website} target="_blank" rel="noopener noreferrer">{fact.value}</a>:fact.value||"Not listed"}</dd></div>;})}
          </dl>
        </section>
        
        <section className="hc-team-profile-snapshot" aria-labelledby="hc-team-snapshot-title">
          <p className="hc-team-profile-kicker">PLAYER EXPERIENCE</p>
          <h2 id="hc-team-snapshot-title">Trust Snapshot</h2>
          <p className="hc-team-profile-snapshot-note">{teamReviewCount > 0 ? `${teamReviewCount} published team reviews` : "No published reviews yet"}</p>
          {teamReviewCount === 0 ? <p className="hc-team-profile-snapshot-note">No reviews yet — players, be the first.</p> : hasAccess && trustScoreData?.score != null ? <TrustScoreDial score={trustScoreData.score} explanation={trustScoreData.explanation || t("trustScoreUnavailable")} reviewCount={trustScoreData.reviewCount} verifiedReviewCount={trustScoreData.verifiedReviewCount} /> : <p className="hc-team-profile-snapshot-note">{accountType === "fan" ? "Full trust details require an eligible Fan membership." : "Trust details are available with an eligible membership."}</p>}
          {canReadFullReviews && reviews.length > 0 ? <div className="hc-team-look-categories" aria-label="Review category aggregates">
            {([
              ["Pay reliability", "pay_on_time_rating"],
              ["Housing", "housing_rating"],
              ["Coaching", "coaching_quality_rating"],
              ["Medical support", "medical_support_rating"],
              ["Facilities", "facilities_rating"],
              ["Communication", "communication_rating"],
              ["Playing time honesty", "playing_time_honesty_rating"],
            ] as const).map(([label, key]) => {
              const summary = summarizeRatedCategory(reviews, review => review[key]);
              return <div key={key} style={{display:"flex",justifyContent:"space-between",gap:12,padding:"8px 0",borderBottom:"1px solid var(--border, rgba(128,128,128,.2))"}}>
                <span>{label}</span><strong>{summary.percentage === null ? "Not enough reviews yet" : `${summary.percentage}%`}</strong>
              </div>;
            })}
          </div> : null}
          <button type="button" className="hc-team-profile-inline-link" onClick={() => setActiveProfileTab("reviews")}>Explore team reviews</button>
        </section>
      </div>

      {knownPlayerFollowers.length > 0 && <p className="hc-team-social-proof">Followed by players you follow: <strong>{knownPlayerFollowers.join(", ")}</strong></p>}
        <div className="entity-actions">
          {canWriteReviews ? <Link href={`/teams/${team.id}/review`} className="btn">Write a Review</Link> : null}
          <ClaimProfileButton entityType="team" entityId={team.id} entityName={team.name} />
          {["coach", "manager", "club_admin", "admin"].includes(accountType) ? <Link href="/team-dashboard" className="btn dark">Team Portal</Link> : null}
        </div>
        <ClubBrandStudio directory="men" clubId={team.id} edit />
        <ClaimedTeamLogoEditor teamId={team.id} teamName={team.name} onSaved={(logoUrl, logoBg) => setTeam(current => current ? { ...current, logo_url: logoUrl, logo_bg: logoBg } : current)} />
        {canReadFullReviews && reviews[0] && <article className="card hc-team-overview-latest"><p className="eyebrow">LATEST PLAYER REVIEW</p><div className="hc-team-overview-latest__top"><h2>{reviews[0].title || t("playerExperience")}</h2><strong>{Number(reviews[0].overall_rating).toFixed(1)}/5</strong></div><p>{reviews[0].body}</p><p className="muted">{reviews[0].player_season || t("seasonNotRecorded")} · {formatDate(reviews[0].created_at)}</p></article>}
      </div>
      <section className="card" id="team-coaches-panel" role="tabpanel" aria-labelledby="team-coaches-tab" hidden={activeProfileTab !== "coaches"}>
        <p className="eyebrow">TEAM STAFF</p><h2>Coaches</h2>
        {coachesLoadError ? <p role="alert">Coaching information is temporarily unavailable. Please try again later.</p> : coaches.length ? <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12}}>
          {coaches.map(coach => <Link key={coach.id} href={`/coaches/${coach.id}`} className="card" style={{display:"flex",alignItems:"center",gap:12,textDecoration:"none"}}>
            <span aria-hidden="true" style={{width:44,height:44,borderRadius:"50%",display:"grid",placeItems:"center",background:"var(--surface-muted,rgba(128,128,128,.16))",fontWeight:800}}>{coach.name.trim().split(/\s+/).slice(0,2).map(part => part[0]).join("").toUpperCase()}</span>
            <span><strong>{coach.name}</strong><small style={{display:"block"}}>{[coach.city,coach.country].filter(Boolean).join(", ")}</small></span>
          </Link>)}
        </div> : <p className="muted">No coaches are listed for this club yet.</p>}
      </section>
      <div id="team-fan-group-panel" role="tabpanel" aria-labelledby="team-fan-group-tab" hidden={activeProfileTab !== "fan-group"}><div id="fan-hq" className="hc-team-profile-community"><TeamFanGroupEntry teamId={team.id} /></div></div>
      <section className="hero" id="team-reviews-panel" role="tabpanel" aria-labelledby="team-reviews-tab" hidden={activeProfileTab !== "reviews"}>
            {canReadFullReviews ? (
              <Surface as="div" className="hc-entity-trust-score hc-team-reviews-trust-strip"><TrustScoreDial score={trustScoreData?.score ?? null} explanation={trustScoreData?.explanation || (publicSummary.review_count > 0 ? t("trustScoreUnavailable") : t("noApprovedPlayerReviewsYet"))} reviewCount={trustScoreData?.reviewCount ?? publicSummary.review_count} verifiedReviewCount={trustScoreData?.verifiedReviewCount ?? 0} /><div className="hc-team-score-categories" aria-label="Category ratings">{([{label:"Communication",value:publicSummary.communication_rating},{label:"Professionalism",value:publicSummary.professionalism_rating},{label:"Development",value:publicSummary.development_rating},{label:"Payment",value:publicSummary.payment_rating}] as const).filter(item => item.value !== null).map(item => <span key={item.label}><small>{item.label}</small><strong>{Number(item.value).toFixed(1)}</strong></span>)}</div></Surface>
            ) : null}
            <div className="eyebrow">
              {accountType === "fan" ? "TEAM REVIEWS" : t("approvedReviewsHeading")}
            </div>

            <h2>
              {accountType === "fan" ? t("teamRatingsAtGlance") : t("whatPlayersAreSaying")}
            </h2>

            {!canReadFullReviews ? (
              <ReviewMembershipGate
                title="Player reviews require an eligible membership"
                description="Sign in with an eligible active membership to view full player reviews and ratings."
                actionLabel="Upgrade"
                accountType={accountType}
                tier={reviewTier}
              />
            ) : reviewLoading ? (
              <p>
                {t("loadingReviews")}
              </p>
            ) : reviews.length ===
              0 ? (
              <div className="card">
                <h3>
                  {t("noApprovedReviewsYet")}
                </h3>

                <p>
                  {accountType === "fan" ? "No team reviews have been published yet." : t("firstPlayersShare")}
                </p>

                {canWriteReviews && <Link
                  href={`/teams/${team.id}/review`}
                  className="btn"
                >
                  {t("writeAReview")}
                </Link>}
              </div>
            ) : (
              <div
                style={{
                  display: "grid",
                  gap: "18px",
                  marginTop: "30px",
                }}
              >
                {reviews.map(
                  (review) => (
                    <article
                      className="card"
                      key={review.id}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent:
                            "space-between",
                          alignItems:
                            "center",
                          gap: "12px",
                          flexWrap:
                            "wrap",
                        }}
                      >
                        <div>
                          <div className="eyebrow">
                            {accountType === "fan" ? (review.is_anonymous ? "Anonymous review" : "Team review") : (review.is_anonymous ? t("anonymousPlayerReview") : t("playerReview"))}
                          </div>
                          <div style={{ marginTop: "6px", fontSize: "12px", fontWeight: 800, color: "var(--orange)" }}>
                            {accountType === "fan" ? "Season" : t("seasonPlayed")} {review.player_season || t("seasonNotRecorded")}
                          </div>

                          <h3>
                            {review.title || (accountType === "fan" ? "Team review" : t("playerExperience"))}
                          </h3>
                          {review.player_verified && (
                            <div className="hc-review-verified"><VerifiedBadge label={accountType === "fan" ? "Verified review" : t("verifiedPlayer")} /><span>{accountType === "fan" ? "Verified review" : t("verifiedPlayer")}</span></div>
                          )}
                        </div>

                        <strong
                          style={{
                            color:
                              "var(--orange)",
                            fontSize:
                              "24px",
                          }}
                        >
                          {Number(
                            review.overall_rating
                          ).toFixed(1)}
                        </strong>
                      </div>

                      <p>
                        {review.body}
                      </p>
                      <OfficialReviewResponse reviewId={review.id} entityType="team" entityId={team.id} entityName={team.name} />

                      <div className="review-footer">
                        <p
                          className="muted"
                          style={{
                            fontSize:
                              "13px",
                            margin: 0,
                          }}
                        >
                          {formatDate(review.created_at)}
                        </p>

                        <button
                          type="button"
                          className="report-button"
                          onClick={() => {
                            setReportReviewId(
                              review.id
                            );
                            setReportReason("");
                            setReportMessage("");
                          }}
                        >
                          {t("reportReview")}
                        </button>
                      </div>
                    </article>
                  )
                )}
              </div>
            )}
          </section>

      {accountType && accountType !== "fan" && <section className="hero" id="team-pay-transparency-panel" role="tabpanel" aria-labelledby="team-pay-transparency-tab" hidden={activeProfileTab !== "pay-transparency"}>
        <div className="eyebrow">PAY TRANSPARENCY</div>
        <h2>Payment history</h2>
        <TeamPayTimeline teamId={team.id} />
      </section>}

      {team && <><TeamOfficialUpdates teamId={team.id} /><FanTeamPosts teamId={team.id} /></>}

      {accountType === "player" ? <section className="hero hc-team-write-review"><div className="eyebrow">{t("shareYourExperience")}</div><h2>Review eligibility</h2>
        <p className="muted">{teamReviewEligibilityMessage(canWriteReviews ? "eligible" : teamEligibility)}</p>
        {canWriteReviews ? <Link href={`/teams/${team.id}/review`} className="btn">{t("writeAReview")}</Link> : teamReviewEligibilityStep(teamEligibility) ? <Link href={teamEligibility === "membership" ? "/membership" : "/verification"} className="btn">{teamEligibility === "membership" ? "View membership" : "Open Verification Center"}</Link> : null}
      </section> : null}

      {reportReviewId && (
        <div
          className="report-overlay"
          onClick={closeReportModal}
        >
          <div
            className="report-modal"
            onClick={(event) =>
              event.stopPropagation()
            }
          >
            <div className="eyebrow">
              Review Safety
            </div>

            <h2>
              Report this review
            </h2>

            <p className="muted">
              Tell the HoopCheck moderation team
              why this review should be reviewed.
            </p>

            <label
              htmlFor="report-reason"
              className="report-label"
            >
              Reason
            </label>

            <select
              id="report-reason"
              value={reportReason}
              onChange={(event) =>
                setReportReason(
                  event.target.value
                )
              }
              disabled={reportLoading}
              className="report-select"
            >
              <option value="">
                {t("selectReportReason")}
              </option>

              <option value="Spam or advertising">
                {t("spamAdvertising")}
              </option>

              <option value="Harassment or abusive content">
                {t("harassmentAbusive")}
              </option>

              <option value="False or misleading information">
                {t("falseMisleading")}
              </option>

              <option value="Personal information">
                {t("personalInformation")}
              </option>

              <option value="Threats or dangerous content">
                {t("threatsDangerous")}
              </option>

              <option value="Other">
                {t("other")}
              </option>
            </select>

            {reportMessage && (
              <div className="report-message">
                {reportMessage}
              </div>
            )}

            <div className="actions report-actions">
              <button
                type="button"
                className="btn"
                onClick={submitReport}
                disabled={reportLoading}
              >
                {reportLoading
                  ? t("submittingReport")
                  : t("submitReport")}
              </button>

              <button
                type="button"
                className="btn dark"
                onClick={closeReportModal}
                disabled={reportLoading}
              >
                {t("cancel")}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
