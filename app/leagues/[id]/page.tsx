"use client";

import { directoryLeagueFacts, directoryWebsite } from "../../../lib/directory/profile-facts";
import HoopFeedFromEntity from "../../../components/HoopFeedFromEntity";
import {
  useEffect,
  useState,
} from "react";

import Link from "next/link";
import "../../hoopcheck-brand-team.css";

import { useParams } from "next/navigation";

import { supabase } from "../../../lib/supabase";
import ReviewMembershipGate from "../../../components/ReviewMembershipGate";
import { useLanguage } from "../../../components/LanguageProvider";
import { submitReviewReport } from "../../../lib/review-reports";
import HoopLoading from "../../../components/HoopLoading";
import ReviewCommunityActions from "../../../components/ReviewCommunityActions";
import WatchButton from "../../../components/WatchButton";
import DirectoryCorrectionLink from "../../../components/DirectoryCorrectionLink";
import { VerifiedBadge } from "../../../components/HoopCheckUI";
import GeoBadge from "../../../components/GeoBadge";
import TeamLogo from "../../../components/TeamLogo";
import { countryFlag } from "../../../lib/countryFlag";

type League = {
  id: string;
  name: string;
  country: string | null;
  level: string | null;
  season?: string | null;
  website?: string | null;
  logo_url?: string | null;
};

type Team = {
  id: string;
  name: string;
  country: string | null;
  city: string | null;
  league_id: string | null;
  logo_url?: string | null;
  logo_bg?: "transparent" | "light" | "dark" | null;
};

type MembershipRow = {
  id: string;
  team_id: string;
  season: string | null;
  start_date: string | null;
  end_date: string | null;
  active: boolean | null;
};

type PageResult<T> = { data: T[] | null; error: unknown };
const ROSTER_PAGE_SIZE = 100;
async function readRosterPages<T>(query: (from: number, to: number) => PromiseLike<PageResult<T>>) {
  const rows: T[] = [];
  // Bound safety, not a silent roster truncation.
  for (let page = 0; page < 100; page++) {
    const { data, error } = await query(page * ROSTER_PAGE_SIZE, (page + 1) * ROSTER_PAGE_SIZE - 1);
    if (error || !data) throw new Error("League roster lookup failed");
    rows.push(...data);
    if (data.length < ROSTER_PAGE_SIZE) return rows;
  }
  throw new Error("League roster exceeds the safe retrieval limit");
}

type ReviewVerification = {
  review_id: string;
  player_verified: boolean | null;
};

type Review = {
  id: string;
  overall_rating: number;
  communication_rating: number | null;
  professionalism_rating: number | null;
  development_rating: number | null;
  payment_rating: number | null;
  title: string | null;
  body: string;
  created_at: string;
  is_anonymous?: boolean;
  player_verified?: boolean;
};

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

export default function LeagueDetailPage() {
  const { t } = useLanguage();
  const params = useParams();

  const id = Array.isArray(params.id)
    ? params.id[0]
    : params.id;

  const [league, setLeague] =
    useState<League | null>(null);

  const [reviews, setReviews] =
    useState<Review[]>([]);

  const [publicSummary, setPublicSummary] = useState({
    review_count: 0,
    overall_rating: null as number | null,
    communication_rating: null as number | null,
    professionalism_rating: null as number | null,
    development_rating: null as number | null,
    payment_rating: null as number | null,
  });

  const [teams, setTeams] =
    useState<Team[]>([]);

  const [teamHistory, setTeamHistory] = useState<(MembershipRow & { team: Team })[]>([]);
  const [rosterError, setRosterError] = useState(false);

  const [hasAccess, setHasAccess] =
    useState(false);
  const [accountType, setAccountType] = useState<string>("");
  const [canReadFullReviews, setCanReadFullReviews] = useState(false);
  const [canWriteReviews, setCanWriteReviews] = useState(false);
  const [reviewTier, setReviewTier] = useState<"free" | "pro" | "premium" | "member">("free");

  const [loading, setLoading] =
    useState(true);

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
    const controller = new AbortController();
    setLoading(true);
    setLeague(null);
    setTeams([]);
    setTeamHistory([]);
    setRosterError(false);
    setReviews([]);
    setReviewLoading(false);
    setPublicSummary({review_count:0,overall_rating:null,communication_rating:null,professionalism_rating:null,development_rating:null,payment_rating:null});
    setHasAccess(false);
    setCanReadFullReviews(false);
    setCanWriteReviews(false);
    setReviewTier("free");
    setAccountType("");
    async function loadLeague() {
      if (!id) {
        setLoading(false);
        return;
      }

      const {
        data: leagueData,
        error: leagueError,
      } = await supabase
        .from("leagues")
        .select(
          "id, name, country, level, logo_url, season, website"
        )
        .eq("id", id)
        .abortSignal(controller.signal)
        .maybeSingle();
      if (!active) return;

      if (
        leagueError ||
        !leagueData
      ) {
        setLeague(null);
        setLoading(false);
        return;
      }

      setLeague(leagueData);

      // Current clubs retain legacy direct links plus active memberships in the
      // recorded season. History is independent and keeps inactive memberships.
      setRosterError(false);
      setTeams([]);
      setTeamHistory([]);
      try {
        const [directRows, membershipRows] = await Promise.all([
          readRosterPages<Team>((from, to) => supabase.from("teams")
            .select("id,name,country,city,league_id,logo_url,logo_bg").eq("league_id", id)
            .eq("active", true).order("id").range(from, to).abortSignal(controller.signal)),
          readRosterPages<MembershipRow>((from, to) => supabase.from("team_league_memberships")
            .select("id,team_id,season,start_date,end_date,active")
            .eq("league_id", id).order("id").range(from, to).abortSignal(controller.signal)),
        ]);
        if (!active) return;
        const teamIds = [...new Set(membershipRows.map(row => row.team_id))];
        const details: (Team & {active: boolean | null})[] = [];
        for (let offset = 0; offset < teamIds.length; offset += ROSTER_PAGE_SIZE) {
          if (!active) return;
          const batch = teamIds.slice(offset, offset + ROSTER_PAGE_SIZE);
          details.push(...await readRosterPages<Team & {active: boolean | null}>((from, to) =>
            supabase.from("teams").select("id,name,country,city,league_id,active,logo_url,logo_bg")
              .in("id", batch).order("id").range(from, to).abortSignal(controller.signal)));
        }
        if (!active) return;
        const byId = new Map(details.map(team => [team.id, team]));
        const currentIds = new Set(membershipRows.filter(row =>
          row.active && (!leagueData.season || row.season === leagueData.season)).map(row => row.team_id));
        const current = new Map<string, Team>(directRows.map(team => [team.id, team]));
        for (const team of details) {
          if (team.active && currentIds.has(team.id)) current.set(team.id, team);
        }
        setTeams([...current.values()].sort((a,b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)));
        setTeamHistory(membershipRows.flatMap(row => {
          const team = byId.get(row.team_id);
          return team ? [{ ...row, team }] : [];
        }).sort((a,b) => (b.season || "").localeCompare(a.season || "") || a.team.name.localeCompare(b.team.name) || a.id.localeCompare(b.id)));
      } catch (error) {
        if (!active) return;
        console.error("League roster lookup failed:", error);
        setRosterError(true);
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (!active) return;
      const user = session?.user;
      if (user) {
        const { data: profile } = await supabase.from("profiles")
          .select("account_type")
          .eq("id", user.id)
          .abortSignal(controller.signal)
          .maybeSingle();
        if (!active) return;
        setAccountType(profile?.account_type || "");
      } else {
        setAccountType("");
      }

      const accessResponse = await fetch(`/api/review-access?entityType=league&entityId=${encodeURIComponent(id)}`, {
        headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
        cache: "no-store",
        signal: controller.signal,
      });
      const accessPayload = accessResponse.ok ? await accessResponse.json() : null;
      if (!active) return;
      const tier = (accessPayload?.tier || "free") as typeof reviewTier;
      const fullRead = accessPayload?.canReadFull === true;
      setReviewTier(tier);
      setHasAccess(tier !== "free");
      setCanReadFullReviews(fullRead);
      setCanWriteReviews(accessPayload?.canWrite === true);

      const summary = accessPayload?.summary;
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

      if (fullRead && Array.isArray(accessPayload?.reviews)) {
        setReviewLoading(true);
        const reviewData = accessPayload.reviews as Review[];
        const reviewIds = reviewData.map(review => review.id);
        const { data: verificationData } = reviewIds.length
          ? await supabase.rpc("get_review_verification", { p_review_ids: reviewIds })
          : { data: [] };
        if (!active) return;
        const verifiedByReview = Object.fromEntries((verificationData as ReviewVerification[] | null || []).map(item => [item.review_id, Boolean(item.player_verified)]));
        setReviews(reviewData.map(review => ({ ...review, player_verified: verifiedByReview[review.id] || false })));
        setReviewLoading(false);
      } else {
        setReviews([]);
      }

      setLoading(false);
    }

    void loadLeague().catch(error => {
      if (!active) return;
      console.error("League profile lookup failed:", error);
      setReviews([]);
      setHasAccess(false);
      setCanReadFullReviews(false);
      setCanWriteReviews(false);
      setReviewTier("free");
      setReviewLoading(false);
      setLoading(false);
    });
    return () => { active = false; controller.abort(); };
  }, [id]);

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

  if (loading || (league && league.id !== id)) {
    return (
      <main className="hc-entity-profile-page hc-league-entity-profile">
<section className="hero hc-team-profile-hero hc-league-profile-hero">
          <div className="eyebrow">
            HoopCheck
          </div>

          <HoopLoading label="Loading league intelligence..." />
        </section>
      </main>
    );
  }

  if (!league) {
    return (
      <main className="hc-entity-profile-page hc-league-entity-profile">
<section className="hero">
          <div className="eyebrow">
            404
          </div>

          <h1>
            League not found.
          </h1>

          <p>
            We couldn&apos;t find that league
            in the HoopCheck database.
          </p>

          <div className="actions">
            <Link
              href="/leagues"
              className="btn"
            >
              {t("backToLeagues")}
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
      : (publicSummary.overall_rating ?? 0);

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
    <main className="hc-entity-profile-page hc-league-entity-profile">
      <nav className="hc-directory-switcher hc-profile-directory-switcher" aria-label="Browse HoopCheck directories">
        <span className="hc-directory-switcher-label">EXPLORE HOOPCHECK</span>
        <Link href="/teams">Men’s Teams</Link>
        <Link href="/womens">Women’s Teams</Link>
        <Link href="/coaches">Coaches</Link>
        <Link href="/leagues">Leagues</Link>
        {accountType !== "fan" && <Link href="/players">Players</Link>}
        <Link href="/search">Global Search</Link>
      </nav>
      <section id="league-insights" className="hero hc-team-look-hero hc-league-look-hero">
        <div className="eyebrow">League Research
        </div>

        <div className="hc-league-hero-id">
          <span className="hc-dir-crest hc-dir-crest--league"><TeamLogo name={league.name} logoUrl={league.logo_url} size={72} /></span>
          {league.country ? <span className="hc-dir-flagchip">{countryFlag(league.country) ? <span className="hc-dir-flag" aria-hidden="true">{countryFlag(league.country)}</span> : null}<span>{league.country}</span></span> : null}
        </div>

        <h1>
          {league.name}
        </h1>

        <div className="entity-actions"><GeoBadge country={league.country} regional={league.country === "Europe"} /><WatchButton targetType="league" targetId={league.id} targetName={league.name} /><DirectoryCorrectionLink kind="leagues" id={league.id}/></div>
        {!league.logo_url && <p className="muted">Official league crest pending. The current badge is a temporary visual placeholder.</p>}

        <p className="hc-team-hero-location">
          {league.country ||
            t("countryNotListed")}
        </p>

        {league.level && (
          <p
            className="hc-team-hero-kicker"
            style={{
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: "0.5px",
              fontSize: "13px",
            }}
          >
            {league.level}
          </p>
        )}

        <div className="actions">
          {accountType === "player" ? (
            <Link href={canWriteReviews ? `/leagues/${league.id}/review` : "/membership"} className="btn">
              {canWriteReviews ? t("writeAReview") : t("becomeMemberToReview")}
            </Link>
          ) : null}

          <Link
            href="/leagues"
            className="btn dark"
          >
            {t("backToLeagues")}
          </Link>
        </div>
      </section>

      <section className="card" aria-label="League details"><dl className="hc-team-profile-facts">{directoryLeagueFacts(league).map(fact=>{const website=fact.label==="Website"?directoryWebsite(league.website):null;return <div key={fact.label}><dt>{fact.label}</dt><dd>{website?<a href={website} target="_blank" rel="noopener noreferrer">{fact.value}</a>:fact.value||"Not listed"}</dd></div>;})}</dl></section>
      <nav className="hc-league-profile-jumps" aria-label="League profile sections">
        {process.env.NEXT_PUBLIC_HOOPDATA_STANDINGS_WEB_PREVIEW_ENABLED === "true" && league.season && /^\d{4}(?:-\d{4})?$/.test(league.season) ? <Link prefetch={false} href={`/leagues/${league.id}/standings?season=${encodeURIComponent(league.season)}`}>Standings</Link> : null}<a href="#league-history">Team history</a><a href="#league-clubs">Current clubs</a><a href="#league-insights">League insights</a>
      </nav>
      <section id="league-history" className="hero">
        <div className="eyebrow">Team Membership History</div>
        <h2>Teams by season</h2>
        {rosterError ? <p role="alert">League membership history is temporarily unavailable.</p> : teamHistory.length ? <div className="grid" style={{ marginTop: "25px" }}>{teamHistory.map((item) => <div className="card" key={item.id}><div className="eyebrow">{item.season || t("seasonNotListed")}</div><h3>{item.team?.name || t("teamNotListed")}</h3><p>{item.start_date || t("startNotListed")} → {item.end_date || (item.active ? t("present") : "End date not listed")}</p></div>)}</div> : <div className="card"><p>{t("noHistoricalMemberships")}</p></div>}
      </section>

      <section id="league-clubs" className="hero">
        <div className="eyebrow">Teams In This League</div>
        <h2>Professional organizations</h2>
        <p>
          {rosterError ? "League clubs are temporarily unavailable. Refresh to retry." : teams.length > 0
            ? teams.length + " active team" + (teams.length === 1 ? "" : "s") + " currently linked to this league."
            : "No active teams are linked to this league yet."}
        </p>

        {teams.length > 0 && (
          <div className="grid" style={{ marginTop: "30px" }}>
            {teams.map((team) => (
              <Link
                key={team.id}
                href={"/teams/" + team.id}
                className="card"
                style={{ textDecoration: "none" }}
              >
                <div className="eyebrow">TEAM</div>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}><TeamLogo name={team.name} logoUrl={team.logo_url} logoBg={team.logo_bg} size={44} /><h3>{team.name}</h3></div>
                <p>
                  {team.city && team.country
                    ? team.city + ", " + team.country
                    : team.country || team.city || t("locationNotListed")}
                </p>
                <span className="btn">View Team</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {hasAccess && (
        <>
          <section className="grid">
            <div className="card">
              <div className="eyebrow">Overall Rating</div>
              <h2 style={{ fontSize: "58px", color: "var(--orange)", marginBottom: "4px" }}>
                {average.toFixed(1)}
              </h2>
              <p>Overall community rating</p>
            </div>

            {canReadFullReviews ? (
              <div className="card">
                <div className="eyebrow">League Breakdown</div>
                {reviews.length === 0 ? <p>{t("noApprovedReviewsYet")}</p> : <>
                  <RatingBar label="Communication" value={communication} />
                  <RatingBar label="Professionalism" value={professionalism} />
                  <RatingBar label="Development" value={development} />
                  <RatingBar label="Payment" value={payment} />
                </>}
              </div>
            ) : null}

            {canWriteReviews ? (
              <div className="card">
                <div className="eyebrow">Player Feedback</div>
                <h2>{reviews.length}</h2>
                <p>Approved player experiences currently available for this league.</p>
                <Link href={`/leagues/${league.id}/review`} className="btn">Add Your Experience</Link>
              </div>
            ) : null}
          </section>

          <section className="hero">

            <div className="eyebrow">
              Approved Reviews
            </div>

            <h2>
              {accountType === "fan" ? "What the community is saying." : <>What players<br/>are saying.</>}
            </h2>

            {canReadFullReviews ? (reviewLoading ?
              <p>
                Loading reviews...
              </p>
            : reviews.length === 0 ? (
              <div className="card">
                <h3>
                  {t("noApprovedReviewsYet")}
                </h3>

                <p>
                  {accountType === "fan" ? "No league reviews have been published yet." : "Be one of the first players to share an experience with this league."}
                </p>

                {canWriteReviews ? (
                  <Link href={`/leagues/${league.id}/review`} className="btn">{t("writeAReview")}</Link>
                ) : null}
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
                            {accountType === "fan" ? (review.is_anonymous ? "Anonymous review" : "League review") : (review.is_anonymous ? "Anonymous Player Review" : "Player Review")}
                          </div>

                          <h3>
                            {review.title || (accountType === "fan" ? "League review" : "Player experience")}
                          </h3>
                          {review.player_verified && (
                            <div className="hc-review-verified"><VerifiedBadge label={accountType === "fan" ? "Verified review" : "Verified player"} /><span>{accountType === "fan" ? "Verified review" : "Verified Player"}</span></div>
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
                      <ReviewCommunityActions reviewId={review.id} />

                      <div className="review-footer">
                        <p
                          className="muted"
                          style={{
                            fontSize:
                              "13px",
                            margin: 0,
                          }}
                        >
                          {new Date(
                            review.created_at
                          ).toLocaleDateString()}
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
                          🚩 Report Review
                        </button>
                      </div>
                    </article>
                  )
                )}
              </div>
            )) : null}
          </section>
        </>
      )}

      {!canReadFullReviews ? (
        <section className="hero">
          <ReviewMembershipGate
            title="Full league reviews require an eligible membership"
            description="Player Pro and Premium members and eligible non-fan members can read full league reviews. Fan accounts need Premium for full review details."
            actionLabel="View Membership"
            accountType={accountType}
            tier={reviewTier}
          />
        </section>
      ) : null}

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
                Select a reason
              </option>

              <option value="Spam or advertising">
                Spam or advertising
              </option>

              <option value="Harassment or abusive content">
                Harassment or abusive content
              </option>

              <option value="False or misleading information">
                False or misleading information
              </option>

              <option value="Personal information">
                Personal information
              </option>

              <option value="Threats or dangerous content">
                Threats or dangerous content
              </option>

              <option value="Other">
                Other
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
                  ? "Submitting..."
                  : "Submit Report"}
              </button>

              <button
                type="button"
                className="btn dark"
                onClick={closeReportModal}
                disabled={reportLoading}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      <HoopFeedFromEntity id={league.id} column="league_id" />
    </main>
  );
}
