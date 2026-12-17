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

type Coach = {
  id: string;
  name: string;
  country: string | null;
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

export default function CoachReviewPage() {
  const params = useParams();

  const id = Array.isArray(params.id)
    ? params.id[0]
    : params.id;

  const [coach, setCoach] =
    useState<Coach | null>(null);

  const [overall, setOverall] =
    useState(0);

  const [communication, setCommunication] =
    useState(0);

  const [professionalism, setProfessionalism] =
    useState(0);

  const [development, setDevelopment] =
    useState(0);

  const [payment, setPayment] =
    useState(0);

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

  useEffect(() => {
    let active=true;
    setLoading(true);setAlreadyReviewed(false);setReviewCheckUnavailable(false);
    async function loadPage() {
      if (!id) {
        setLoading(false);
        return;
      }

      const {
        data: coachData,
        error: coachError,
      } = await supabase
        .from("coaches")
        .select(
          "id, name, country, city"
        )
        .eq("id", id)
        .maybeSingle();
      if(!active) return;

      if (
        coachError ||
        !coachData
      ) {
        setCoach(null);
        setLoading(false);
        return;
      }

      setCoach(coachData);

      const {
        data: {
          user,
        },
      } = await supabase.auth.getUser();
      if(!active) return;

      if (!user) {
        window.location.href = "/login";
        return;
      }

      const { data: authorProfile } = await supabase.from("profiles")
        .select("account_type, player_verified").eq("id", user.id).maybeSingle();
      if (authorProfile?.account_type !== "player" || authorProfile.player_verified !== true) {
        setMessage("Only verified player accounts can write reviews.");
        setLoading(false);
        return;
      }

      const [
        subscriptionResult,
        adminResult,
      ] = await Promise.all([
        getEffectiveMembership(user.id),

        supabase.rpc(
          "is_current_user_admin_or_moderator"
        ),
      ]);

      if(!active) return;
      const subscription =
        subscriptionResult.data;

      const currentPeriodEnd =
        subscription?.current_period_end
          ? new Date(
              subscription.current_period_end
            )
          : null;

      const subscriptionIsActive =
        (
          subscription?.status ===
            "active" ||
          subscription?.status ===
            "trialing"
        ) &&
        (
          !currentPeriodEnd ||
          currentPeriodEnd >
            new Date()
        );

      const isAdmin =
        adminResult.data === true;

      if (
        !subscriptionIsActive &&
        !isAdmin
      ) {
        setMessage(
          "An active HoopCheck membership is required to submit a review."
        );

        setLoading(false);
        return;
      }

      try {
        const exists=await hasOwnReview(user.id,"coach",String(id));
        if(!active) return;
        setAlreadyReviewed(exists);
        setReviewCheckUnavailable(false);
      } catch {
        if(!active) return;
        setReviewCheckUnavailable(true);
        setLoading(false);
        return;
      }

      setIsPaid(subscriptionIsActive);

      setLoading(false);
    }

    void loadPage().catch(()=>{if(active){setReviewCheckUnavailable(true);setLoading(false);}});
    return()=>{active=false;};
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

    if (
      overall < 1 ||
      communication < 1 ||
      professionalism < 1 ||
      development < 1 ||
      payment < 1
    ) {
      setMessage(
        "Please rate every category."
      );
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
       * The database RLS policy is the final security layer.
       *
       * It requires:
       * - author_id = authenticated user
       * - status = pending
       * - active/trialing subscription OR admin/moderator
       */
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError?.name === "AuthRetryableFetchError") throw sessionError;
      const accessToken = sessionData.session?.access_token;

      if (!accessToken || sessionData.session?.user.id !== user.id) {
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
          coach_id: id,
          overall_rating: overall,
          communication_rating: communication,
          professionalism_rating: professionalism,
          development_rating: development,
          payment_rating: payment,
          title: trimmedTitle || null,
          body: trimmedBody,
          is_anonymous: anonymous,
        }),
      });

      const result = await response.json().catch(() => null);

      if (response.status >= 500) throw new Error("Review receipt unavailable");

      if (!response.ok) {
        if (response.status === 409 || (typeof result?.error === "string" && result.error.includes("already"))) {
          setMessage("You have already submitted a review for this coach.");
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
          `/coaches/${id}`;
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

  if (!coach) {
    return (
      <main>
<section className="hero">
          <div className="eyebrow">
            404
          </div>

          <h1>
            Coach not found.
          </h1>

          <Link
            href="/coaches"
            className="btn"
          >
            Back To Coaches
          </Link>
        </section>
      </main>
    );
  }

  if (message.startsWith("Only verified player accounts")) {
    return <main><section className="hero"><h1>Player reviews only</h1><p>Writing reviews is available to verified player accounts. Fan accounts can read reviews according to their membership tier.</p><div className="actions"><Link href={`/coaches/${coach?.id || id}`} className="btn">Back to Coach</Link><Link href="/membership" className="btn dark">View Membership</Link></div></section></main>;
  }

  if (reviewCheckUnavailable) {
    return <main><section className="hero"><h1>Review history unavailable</h1><p>We could not verify whether you already reviewed this coach. Refresh and try again.</p><Link className="btn" href={`/coaches/${id}`}>Back</Link></section></main>;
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
            {coach.name}.
          </h1>

          <p>
            HoopCheck allows one review per
            player for each coach.
          </p>

          <div className="actions">
            <Link
              href={`/coaches/${coach.id}`}
              className="btn"
            >
              View Coach
            </Link>

            <Link
              href="/coaches"
              className="btn dark"
            >
              Back To Coaches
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
              href={`/coaches/${coach.id}`}
              className="btn dark"
            >
              Back To Coach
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
          Player Evaluation
        </div>

        <h1>
          Rate {coach.name}.
        </h1>

        <p>
          Your experience can help another
          professional player make a more
          informed decision.
        </p>
      </section>

      <section
        style={{
          maxWidth: "760px",
          margin: "0 auto",
          padding: "20px 6% 90px",
        }}
      >
        <form
          className="hc-review-form"
          onSubmit={handleSubmit}
          style={{
            display: "grid",
            gap: "16px",
          }}
        >
          <RatingField
            label="Overall"
            value={overall}
            onChange={setOverall}
          />

          <RatingField
            label="Communication"
            value={communication}
            onChange={setCommunication}
          />

          <RatingField
            label="Professionalism"
            value={professionalism}
            onChange={setProfessionalism}
          />

          <RatingField
            label="Player Development"
            value={development}
            onChange={setDevelopment}
          />

          <RatingField
            label="Payment Experience"
            value={payment}
            onChange={setPayment}
          />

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
              placeholder="Example: Professional and communicative"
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
              placeholder="Share your experience with this coach..."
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
