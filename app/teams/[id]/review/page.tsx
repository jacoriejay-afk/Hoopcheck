"use client";
import { getEffectiveMembership } from "../../../../lib/billing/client-membership";


import HoopLoading from "../../../../components/HoopLoading";
import {
  FormEvent,
  useEffect,
  useRef,
  useState,
} from "react";

import Link from "next/link";
import { useParams } from "next/navigation";

import { supabase } from "../../../../lib/supabase";
import { hasOwnReview } from "../../../../lib/own-review-reads";
import { getHoopCheckEntitlements } from "../../../../lib/membership-tier";
import { webExactSeasonReviewsEnabled,readVerifiedSeasonChoices,createReviewSessionGuard } from "../../../../lib/career/web-review-season-choices";

type Team = {
  id: string;
  name: string;
  country: string | null;
  league_name: string | null;
  city: string | null;
};

type RatingFieldProps = {
  label: string;
  value: number;
  onChange: (value: number) => void;
};

function RatingField({
  label,
  value,
  onChange,
}: RatingFieldProps) {
  return (
    <div
      className="hc-rating-field"
      style={{
        padding: "20px",
        border: "1px solid var(--border)",
        borderRadius: "10px",
        background: "var(--surface-2)",
      }}
    >
      <div
        style={{
          fontSize: "13px",
          fontWeight: 900,
          textTransform: "uppercase",
          letterSpacing: "0.7px",
          marginBottom: "12px",
        }}
      >
        {label}
      </div>

      <div
        style={{
          display: "flex",
          gap: "8px",
          flexWrap: "wrap",
        }}
      >
        {[1, 2, 3, 4, 5].map((rating) => (
          <button
            key={rating}
            type="button"
            aria-label={`Rate ${label} ${rating} out of 5`}
            aria-pressed={value === rating}
            onClick={() => onChange(rating)}
            style={{
              width: "48px",
              height: "48px",
              borderRadius: "8px",
              border:
                value === rating
                  ? "2px solid var(--orange)"
                  : "1px solid #333",
              background:
                value === rating
                  ? "var(--orange)"
                  : "#171717",
              color:
                value === rating
                  ? "#000"
                  : "#fff",
              fontWeight: 900,
              cursor: "pointer",
              fontSize: "16px",
            }}
          >
            {rating}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function TeamReviewPage() {
  const params = useParams();

  const id = Array.isArray(params.id)
    ? params.id[0]
    : params.id;

  const [team, setTeam] =
    useState<Team | null>(null);

  const [playerSeason, setPlayerSeason] = useState(webExactSeasonReviewsEnabled ? "" : "2026-27");
  const [verifiedSeasons,setVerifiedSeasons] = useState<string[]>([]);
  const [verifiedScope,setVerifiedScope] = useState<{userId:string;teamId:string}|null>(null);

  const [communication, setCommunication] = useState(0);
  const [payment, setPayment] = useState(0);
  const [housing, setHousing] = useState(0);
  const [medicalSupport, setMedicalSupport] = useState(0);
  const [coachingQuality, setCoachingQuality] = useState(0);
  const [facilities, setFacilities] = useState(0);
  const [playingTimeHonesty, setPlayingTimeHonesty] = useState(0);
  const categoryValues = [payment, housing, medicalSupport, communication, coachingQuality, facilities, playingTimeHonesty];
  const overall = categoryValues.every(value => value >= 1 && value <= 5)
    ? Number((categoryValues.reduce((sum, value) => sum + value, 0) / categoryValues.length).toFixed(2))
    : 0;

  const [title, setTitle] =
    useState("");

  const [body, setBody] =
    useState("");

  const [anonymous, setAnonymous] = useState(false);
  const [isPaid, setIsPaid] = useState(false);
  const [reviewCheckUnavailable,setReviewCheckUnavailable]=useState(false);

  const [message, setMessage] =
    useState("");

  const [loading, setLoading] =
    useState(true);

  const [submitting, setSubmitting] =
    useState(false);

  const [alreadyReviewed, setAlreadyReviewed] =
    useState(false);

  const [eligible, setEligible] = useState(false);
  const [accountType, setAccountType] = useState<string | null>(null);

  useEffect(() => {
    let active=true;
    const controller=new AbortController();
    setLoading(true);setAlreadyReviewed(false);setReviewCheckUnavailable(false);
    const sessionGuard=createReviewSessionGuard(()=>{
      if(!active)return;
      active=false;controller.abort();
      setVerifiedSeasons([]);setVerifiedScope(null);setEligible(false);setPlayerSeason("");
      setAccountType(null);setIsPaid(false);setLoading(false);
      setTitle("");setBody("");setAnonymous(false);
      setCommunication(0);setPayment(0);setHousing(0);setMedicalSupport(0);
      setCoachingQuality(0);setFacilities(0);setPlayingTimeHonesty(0);
      setMessage("Your session changed. Please reopen this review form.");
    });
    if(webExactSeasonReviewsEnabled){setLoading(true);setEligible(false);setVerifiedSeasons([]);setVerifiedScope(null);setPlayerSeason("");setAlreadyReviewed(false);}
    async function loadPage() {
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
          "id, name, country, league_name, city"
        )
        .eq("id", id)
        .maybeSingle();

      if (
        teamError ||
        !teamData
      ) {
        setTeam(null);
        setLoading(false);
        return;
      }

      if(!active)return;
      setTeam(teamData);

      const {
        data: {
          user,
        },
      } = await supabase.auth.getUser();

      if (!user) {
        window.location.href = "/login";
        return;
      }
      const { data: profile } = await supabase
        .from("profiles")
        .select("account_type, player_verified")
        .eq("id", user.id)
        .maybeSingle();

      if(!active)return;
      setAccountType(profile?.account_type || null);
      if(webExactSeasonReviewsEnabled){
        try{
          const {data:{session}}=await supabase.auth.getSession();
          if(!active||session?.user.id!==user.id||!sessionGuard.observe(user.id))throw Error("Session changed.");
          const seasons=await readVerifiedSeasonChoices(session.access_token,id,"team",controller.signal);
          const {data:after}=await supabase.auth.getSession();
          if(!active||!sessionGuard.observe(after.session?.user.id)||after.session?.user.id!==user.id)return;
          setVerifiedSeasons(seasons);setVerifiedScope({userId:user.id,teamId:id});setEligible(seasons.length>0);setIsPaid(seasons.length>0);
        }catch{if(active){setEligible(false);setMessage("Verified career seasons are unavailable. Please try again.");}}
        finally{if(active)setLoading(false);}
        return;
      }
      const { data: adminValue } = await supabase.rpc("is_current_user_admin_or_moderator");
      const isAdmin = adminValue === true;

      // Check team-playing eligibility before the paid-membership gate so
      // players always see the rule explaining that they can only review
      // teams they currently or previously played for.
      const { data: eligibility, error: eligibilityError } = await supabase.rpc("can_user_review_team", { p_user_id: user.id, p_team_id: id });
      if (profile?.account_type !== "player" || profile.player_verified !== true) {
        setEligible(false);
        setMessage(profile?.account_type === "fan" ? "Review writing is not available for fan accounts. Return to the team profile to follow the club and read reviews included with your membership." : "Only verified player accounts can write reviews.");
        setLoading(false);
        return;
      } else if (isAdmin || (!eligibilityError && eligibility === true)) {
        setEligible(true);
      } else {
        setEligible(false);
        setMessage("You can only make ratings and reviews for teams you currently or previously played for. Your player account must also be verified.");
        setLoading(false);
        return;
      }

      const { data: subscription } = await getEffectiveMembership(user.id);

      const entitlements = getHoopCheckEntitlements({
        accountType: profile?.account_type,
        subscription,
        isAdmin,
        playerVerified: profile?.player_verified === true,
      });
      if (!isAdmin && !entitlements.canWriteReviews) {
        window.location.href = "/membership";
        return;
      }

      try {
        const exists=await hasOwnReview(user.id,"team",String(id));
        if(!active) return;
        setAlreadyReviewed(exists);
        setReviewCheckUnavailable(false);
      } catch {
        if(!active) return;
        setReviewCheckUnavailable(true);
        setLoading(false);
        return;
      }

      setIsPaid(isAdmin || entitlements.canWriteReviews);

      setLoading(false);
    }

    void loadPage().catch(()=>{if(active){setEligible(false);setMessage("Review access is unavailable. Please try again.");setLoading(false);}});
    const auth=webExactSeasonReviewsEnabled?supabase.auth.onAuthStateChange((_event,session)=>{if(active)sessionGuard.observe(session?.user.id);}):null;
    return()=>{active=false;controller.abort();auth?.data.subscription.unsubscribe();};
  }, [id]);

  const submissionInFlight = useRef(false);
  const [submissionUnconfirmed, setSubmissionUnconfirmed] = useState(false);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    if (reviewCheckUnavailable || loading || alreadyReviewed || submitting || submissionInFlight.current || submissionUnconfirmed) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setMessage("You’re offline. Your review is still here. Reconnect before submitting.");
      return;
    }

    setMessage("");
    if(webExactSeasonReviewsEnabled&&(!verifiedScope||verifiedScope.teamId!==id||!verifiedSeasons.includes(playerSeason))){setMessage("Choose a verified season before submitting.");return;}

    if (categoryValues.some(value => value < 1 || value > 5)) {
      setMessage("Please rate all seven signing categories.");
      return;
    }

    const trimmedTitle =
      title.trim();

    const trimmedBody =
      body.trim();

    if (
      trimmedTitle.length > 0 &&
      (
        Array.from(trimmedTitle).length < 3 ||
        trimmedTitle.length > 120
      )
    ) {
      setMessage(
        "Your title must be between 3 and 120 characters."
      );
      return;
    }

    if (
      Array.from(trimmedBody).length < 20 ||
      trimmedBody.length > 5000
    ) {
      setMessage(
        "Your review must be between 20 and 5,000 characters."
      );
      return;
    }

    submissionInFlight.current = true;
    setSubmitting(true);
    let requestStarted = false;
    let confirmed = false;
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError?.name === "AuthRetryableFetchError") throw userError;

      if (!user) {
        setMessage(
          "Please log in before submitting a review."
        );
        return;
      }

      /*
       * Database RLS remains the final security layer.
       *
       * The insert must satisfy:
       * - author_id = authenticated user
       * - status = pending
       * - active/trialing subscription OR admin/moderator
       */
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError?.name === "AuthRetryableFetchError") throw sessionError;
      const accessToken = sessionData.session?.access_token;

      if (!accessToken || sessionData.session?.user.id !== user.id || (webExactSeasonReviewsEnabled && sessionData.session?.user.id!==verifiedScope?.userId)) {
        setMessage("Your session expired. Please log in again.");
        return;
      }

      requestStarted = true;
      const response = await fetch("/api/reviews", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          team_id: id,
          player_season: playerSeason,
          overall_rating: overall,
          communication_rating: communication,
          payment_rating: payment,
          pay_on_time_rating: payment,
          housing_rating: housing,
          medical_support_rating: medicalSupport,
          coaching_quality_rating: coachingQuality,
          facilities_rating: facilities,
          playing_time_honesty_rating: playingTimeHonesty,
          title: trimmedTitle || null,
          body: trimmedBody,
          is_anonymous: anonymous,
        }),
      });

      const result = await response.json().catch(() => null);

      if (response.status >= 500) throw new Error("Review receipt unavailable");

      if (!response.ok) {
        if (response.status === 409 || (typeof result?.error === "string" && result.error.includes("already"))) {
          setMessage(webExactSeasonReviewsEnabled?"You already submitted a review for this team and season.":"You have already submitted a review for this team.");
        } else if (response.status === 401 || response.status === 403) {
          setMessage(result?.error || "An active HoopCheck membership is required to submit a review.");
        } else {
          console.error("Review submission error:", result);
          setMessage(result?.error || "Unable to submit your review.");
        }
        return;
      }

      if (response.status !== 201 || typeof result?.id !== "string" || !result.id || result.status !== "pending") {
        throw new Error("Review receipt unavailable");
      }
      confirmed = true;
      setMessage(
        "Review submitted. It will appear after moderation."
      );

      setTimeout(() => {
        window.location.href =
          `/teams/${id}`;
      }, 1500);
    } catch {
      if (requestStarted) {
        setSubmissionUnconfirmed(true);
        setMessage("We couldn’t confirm whether your review was sent. Your text is still here. Check your review history before trying again.");
      } else {
        setMessage("We couldn’t check your sign-in. Your review is still here. Reconnect and try again.");
      }
    } finally {
      if (!confirmed) {
        submissionInFlight.current = false;
        setSubmitting(false);
      }
    }
  }

  if (loading) {
    return (
      <main><HoopLoading label="Loading HoopCheck…" /></main>
    );
  }

  if (!team) {
    return (
      <main>
<section className="hero">
          <div className="eyebrow">
            404
          </div>

          <h1>
            Team not found.
          </h1>

          <Link
            href="/teams"
            className="btn"
          >
            Back To Teams
          </Link>
        </section>
      </main>
    );
  }

  if (!eligible || (webExactSeasonReviewsEnabled && verifiedScope?.teamId!==id)) {
    return (
      <main>
<section className="hero">
          <div className="eyebrow">{accountType === "fan" ? "FAN FEATURE" : "Player Eligibility Required"}</div>
          <h1>{accountType === "fan" ? "Review writing is not available on fan accounts." : "Reviews are for players who played here."}</h1>
          <p>{accountType === "fan" ? "You can still follow this team and read reviews available with your membership." : "You can only make ratings and reviews for teams you currently or previously played for. Your player account must also be verified."}</p>
          <div className="actions">
            <Link href={webExactSeasonReviewsEnabled?"/career-history":"/account"} className="btn">{webExactSeasonReviewsEnabled?"Manage career history":"View My Account"}</Link>
            <Link href={`/teams/${team.id}`} className="btn dark">Back To Team</Link>
          </div>
        </section>
      </main>
    );
  }

  if (reviewCheckUnavailable) {
    return <main><section className="hero"><h1>Review history unavailable</h1><p>We could not verify whether you already reviewed this team. Refresh and try again.</p><Link className="btn" href={`/teams/${id}`}>Back</Link></section></main>;
  }

  if (alreadyReviewed) {
    return (
      <main>
<section className="hero">
          <div className="eyebrow">
            Already Submitted
          </div>

          <h1>
            You already reviewed
            <br />
            {team.name}.
          </h1>

          <p>
            HoopCheck allows one review per
            player for each team.
          </p>

          <div className="actions">
            <Link
              href={`/teams/${team.id}`}
              className="btn"
            >
              View Team
            </Link>

            <Link
              href="/teams"
              className="btn dark"
            >
              Back To Teams
            </Link>
          </div>
        </section>
      </main>
    );
  }

  if (
    message.startsWith(
      "An active HoopCheck"
    )
  ) {
    return (
      <main>
<section className="hero">
          <div className="eyebrow">
            Members Only
          </div>

          <h1>
            Membership required.
          </h1>

          <p>
            An active HoopCheck membership
            is required to submit a review.
          </p>

          <div className="actions">
            <Link
              href="/membership"
              className="btn"
            >
              View Membership
            </Link>

            <Link
              href={`/teams/${team.id}`}
              className="btn dark"
            >
              Back To Team
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main>
<section className="hero">
        <div className="eyebrow">
          Organization Evaluation
        </div>

        <h1>
          Rate {team.name}.
        </h1>

        <p>
          Help another professional player
          understand what it&apos;s really like
          to play for this organization.
        </p>
      </section>

      <section
        style={{
          maxWidth: "760px",
          margin: "0 auto",
          padding: "20px 6% 90px",
        }}
      >
        <div className="dashboard-card" style={{ marginBottom: 18, borderColor: "rgba(255,90,31,.45)" }}>
          <p className="eyebrow">BEFORE YOU REVIEW</p>
          <h2>HoopCheck review rules</h2>
          <ul className="muted" style={{ lineHeight: 1.7, paddingLeft: 20 }}>
            <li>Reviews must be based on your real professional experience with this organization.</li>
            <li>Be factual and respectful. Do not post threats, harassment, private information, or explicit/prohibited content.</li>
            <li>Do not submit a review for a team you did not play for or work with as an eligible professional player.</li>
            <li>{webExactSeasonReviewsEnabled?"One active review per verified team and season.":"One review per player for each team."} Reviews may be moderated before publication.</li>
            <li>You may choose to publish anonymously, but HoopCheck may retain verification information for moderation and trust.</li>
          </ul>
        </div>

        <form
          className="hc-review-form"
          onSubmit={handleSubmit}
          style={{
            display: "grid",
            gap: "16px",
          }}
        >
          <label className="checkbox-row" style={{ marginTop: 10 }}>
            <input type="checkbox" name="reviewRulesAccepted" required />
            <span>I have read and agree to these review rules.</span>
          </label>
          <div className="card">
            <div className="eyebrow">Season Played</div>
            <label htmlFor="player-season">Which season did you play for {team.name}?</label>
            <select id="player-season" className="input" value={playerSeason} onChange={(event) => setPlayerSeason(event.target.value)} required>
              {webExactSeasonReviewsEnabled ? <><option value="">Select a verified season</option>{verifiedSeasons.map(season=><option key={season} value={season}>{season}</option>)}</> : Array.from({length: 27}, (_, i) => 2026 - i).map((year) => <option key={year} value={`${year}-${String((year + 1) % 100).padStart(2, "0")}`}>{year}-{String((year + 1) % 100).padStart(2, "0")}</option>)}
            </select>
            <p className="muted" style={{fontSize:12,marginTop:8}}>This season will appear publicly with your player review.</p>
          </div>

          <div className="hc-review-category-intro">
            <div className="eyebrow">SIGNING SCORECARD</div>
            <h2>Rate the things that decide a signing</h2>
            <p className="muted">Your overall rating is calculated automatically from these seven categories.</p>
            <div className="hc-review-derived-overall"><span>Calculated overall</span><strong>{overall ? overall.toFixed(2) : "—"} <small>/ 5</small></strong></div>
          </div>

          <RatingField label="Pay On Time" value={payment} onChange={setPayment} />
          <RatingField label="Housing" value={housing} onChange={setHousing} />
          <RatingField label="Medical Support" value={medicalSupport} onChange={setMedicalSupport} />
          <RatingField label="Communication" value={communication} onChange={setCommunication} />
          <RatingField label="Coaching Quality" value={coachingQuality} onChange={setCoachingQuality} />
          <RatingField label="Facilities" value={facilities} onChange={setFacilities} />
          <RatingField label="Playing Time Honesty" value={playingTimeHonesty} onChange={setPlayingTimeHonesty} />

          <div className="card">
            <div className="eyebrow">
              Your Experience
            </div>

            <label htmlFor="title">
              Review Title
            </label>

            <input
              id="title"
              className="input"
              type="text"
              value={title}
              onChange={(event) =>
                setTitle(
                  event.target.value
                )
              }
              placeholder="Example: Great organization, strong player support"
              maxLength={120}
            />

            <label htmlFor="body">
              Review
            </label>

            <textarea
              id="body"
              value={body}
              onChange={(event) =>
                setBody(
                  event.target.value
                )
              }
              placeholder="Share your experience with this team..."
              minLength={20}
              maxLength={5000}
              required
            />

            <p className="muted">
              {body.length}/5000 characters
            </p>
            {isPaid ? ( <label className="checkbox-row" style={{marginTop:12}}><input type="checkbox" checked={anonymous} onChange={e=>setAnonymous(e.target.checked)} /> <span>Post this review anonymously <small className="muted">Paid members only</small></span></label> ) : ( <p className="muted" style={{fontSize:12}}>Anonymous reviews are available to paid members.</p> )}
          </div>

          {message && (
            <div className="card">
              <p
                role="status"
                aria-live="polite"
              >
                {message}
              </p>
            </div>
          )}

          <button
            type="submit"
            className="btn"
            disabled={submitting || submissionUnconfirmed}
          >
            {submitting
              ? "Submitting..."
              : "Submit Review"}
          </button>
        </form>
      </section>
    </main>
  );
}

