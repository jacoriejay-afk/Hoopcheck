import { NextResponse } from "next/server";
import Stripe from "stripe";
import { randomUUID } from "node:crypto";
import { getStripeKeyMode, stripeMatchesDeployment } from "../../../../../lib/stripe-key-mode";
import { createClient } from "@supabase/supabase-js";
import { applePreventsStripeCheckout, playPreventsNewCheckout } from "../../../../../lib/server/apple/service";
import { AppleBillingError } from "../../../../../lib/server/apple/proofs";
import { getActiveMembershipTier, canStartNewMembershipCheckout } from "../../../../../lib/membership-tier";
import { isEligibleForSevenDayTrial, isSupportedSubscriptionAccountType } from "../../../../../lib/stripe-trial-eligibility";
import { canReuseOpenTrialSession, isTrustedStripeCheckoutUrl } from "../../../../../lib/stripe-trial-recovery";
import { canEnableProductionSevenDayTrial } from "../../../../../lib/stripe-trial-production-rollout";
import { canEnableSandboxSevenDayTrial } from "../../../../../lib/stripe-trial-sandbox-rollout";

function getAdminSupabase() {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL;

  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "Missing Supabase server configuration."
    );
  }

  return createClient(
    supabaseUrl,
    serviceRoleKey,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}

export async function POST(
  request: Request
) {
  const stripeSecretKey =
    process.env.STRIPE_SECRET_KEY;

  const siteUrl =
    process.env.VERCEL_ENV === "production"
      ? "https://hoopcheck.online"
      : process.env.NEXT_PUBLIC_SITE_URL;

  // Fail closed until the deployment explicitly declares and enables the
  // matching Stripe mode. Production must use live keys; non-production must
  // use test keys. This prevents accidental real charges from mixed config.
  const deploymentMode =
    process.env.VERCEL_ENV === "production" ? "live" : "test";
  const configuredMode = process.env.STRIPE_CHECKOUT_MODE;
  const checkoutEnabled = process.env.STRIPE_CHECKOUT_ENABLED === "true";
  const stripeConfigMatches = stripeMatchesDeployment(stripeSecretKey);

  if (!checkoutEnabled || configuredMode !== deploymentMode || !stripeConfigMatches) {
    // Log only non-secret configuration booleans/modes; never log key material.
    console.warn("Stripe checkout configuration guard failed", {
      checkoutEnabled,
      configuredMode: configuredMode ?? null,
      deploymentMode,
      hasSecretKey: Boolean(stripeSecretKey),
      stripeConfigMatches,
    });
    return NextResponse.json(
      { error: "Checkout is temporarily unavailable while payment configuration is verified." },
      { status: 503 }
    );
  }

  if (
    !stripeSecretKey ||
    !siteUrl
  ) {
    return NextResponse.json(
      {
        error:
          "Stripe checkout is not configured.",
      },
      { status: 500 }
    );
  }

  const stripe = new Stripe(stripeSecretKey);

  try {
    const authorization =
      request.headers.get(
        "authorization"
      );

    const accessToken =
      authorization?.replace(
        "Bearer ",
        ""
      );

    if (!accessToken) {
      return NextResponse.json(
        {
          error:
            "You must be logged in.",
        },
        { status: 401 }
      );
    }

    const supabase =
      getAdminSupabase();

    const {
      data: { user },
      error: userError,
    } =
      await supabase.auth.getUser(
        accessToken
      );

    if (userError || !user) {
      return NextResponse.json(
        {
          error:
            "Your session is invalid or expired.",
        },
        { status: 401 }
      );
    }

    if (!user.email_confirmed_at) return NextResponse.json({ error: "Confirm your email before purchasing membership." }, { status: 403 });

    const declaredLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > 8_192) {
      return NextResponse.json({ error: "Request body is too large." }, { status: 413 });
    }

    let body: { plan?: string; interval?: string; promoCode?: string } = {};
    try {
      const rawBody = await request.text();
      if (new TextEncoder().encode(rawBody).byteLength > 8_192) {
        return NextResponse.json({ error: "Request body is too large." }, { status: 413 });
      }
      const parsed: unknown = JSON.parse(rawBody);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
      }
      body = parsed as { plan?: string; interval?: string };
    } catch {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const plan = body.plan;
    const interval = body.interval || "month";
    if (!["month","6_month","year"].includes(interval)) return NextResponse.json({error:"Invalid billing interval."},{status:400});

    if (
      plan !== "pro" &&
      plan !== "premium"
    ) {
      return NextResponse.json(
        {
          error:
            "Invalid subscription plan.",
        },
        { status: 400 }
      );
    }

    // Enforce the coach/manager Premium-only rule on the server, not only in the UI.
    const { data: checkoutProfile, error: checkoutProfileError } = await supabase
      .from("profiles")
      .select("account_type,moderation_status")
      .eq("id", user.id)
      .maybeSingle();
    if (checkoutProfileError || !checkoutProfile) {
      return NextResponse.json({ error: "Unable to verify your HoopCheck account type." }, { status: 403 });
    }
    if (!isSupportedSubscriptionAccountType(checkoutProfile.account_type)) {
      return NextResponse.json({ error: "This account type cannot purchase a membership yet." }, { status: 403 });
    }
    if (["suspended", "banned", "removed"].includes(checkoutProfile.moderation_status || "")) return NextResponse.json({ error: "Purchasing is unavailable for this account. Existing billing can still be managed." }, { status: 403 });
    if (["coach", "manager"].includes(checkoutProfile.account_type) && plan !== "premium") {
      return NextResponse.json({ error: "Coach and Team Manager accounts require HoopCheck Premium." }, { status: 403 });
    }

    if (checkoutProfile.account_type === "fan") {
      return NextResponse.json({ error: "Paid fan products have not been priced and are unavailable for purchase. Existing billing can still be managed." }, { status: 403 });
    }
    const deletion = await supabase.from("account_deletion_requests").select("status").eq("user_id", user.id).in("status", ["pending", "processing", "failed"]).limit(1).maybeSingle();
    if (deletion.error) return NextResponse.json({ error: "Your account status could not be verified. No checkout was started." }, { status: 503 });
    if (deletion.data) return NextResponse.json({ error: "Cancel your pending account deletion before purchasing membership." }, { status: 409 });
    try {
      if (await playPreventsNewCheckout(supabase, user.id)) return NextResponse.json({ error: "Manage your existing Google Play subscription before starting Stripe billing." }, { status: 409 });
      if (await applePreventsStripeCheckout(supabase, user.id)) return NextResponse.json({ error: "Manage your existing Apple subscription before starting Stripe billing." }, { status: 409 });
    } catch (error) {
      return NextResponse.json({ error: error instanceof AppleBillingError ? error.message : "Existing store billing could not be verified. No checkout was started." }, { status: 503 });
    }

    const submittedPromoCode =
      typeof body.promoCode === "string" ? body.promoCode.trim() : "";
    if (submittedPromoCode && (submittedPromoCode.length > 64 || !/^[a-zA-Z0-9_-]+$/.test(submittedPromoCode))) {
      return NextResponse.json({ error: "Enter a valid promo code." }, { status: 400 });
    }

    let promoCodeId: string | undefined;
    if (submittedPromoCode) {
      // First-month-free codes are intentionally limited to Player accounts
      // and the monthly Pro plan. Stripe remains the source of truth for
      // redemption limits and first-time-customer restrictions.
      if (plan !== "pro" || interval !== "month") {
        return NextResponse.json({ error: "This offer is only available for monthly Pro." }, { status: 400 });
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("account_type")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError || profile?.account_type !== "player") {
        return NextResponse.json({ error: "This promo offer is only available to Player accounts." }, { status: 403 });
      }

      const matchingCodes = await stripe.promotionCodes.list({
        code: submittedPromoCode,
        active: true,
        limit: 2,
      });
      const matchingCode = matchingCodes.data.find(
        (candidate) => candidate.active && candidate.code.toLowerCase() === submittedPromoCode.toLowerCase()
      );

      if (!matchingCode) {
        return NextResponse.json({ error: "That promo code is invalid, expired, or fully redeemed." }, { status: 400 });
      }

      const promotion = matchingCode as unknown as {
        id: string;
        restrictions?: { first_time_transaction?: boolean };
        promotion?: { type?: string; coupon?: string | { id: string; duration?: string; percent_off?: number | null; amount_off?: number | null } };
      };
      const couponRef = promotion.promotion?.coupon;
      const coupon = typeof couponRef === "string"
        ? await stripe.coupons.retrieve(couponRef)
        : couponRef;

      if (
        !coupon ||
        coupon.duration !== "once" ||
        coupon.percent_off !== 100 ||
        coupon.amount_off != null
      ) {
        return NextResponse.json({ error: "This code is not configured for a one-month-free offer." }, { status: 400 });
      }

      if (!promotion.restrictions?.first_time_transaction) {
        return NextResponse.json({ error: "This offer must be configured for first-time customers." }, { status: 400 });
      }

      promoCodeId = matchingCode.id;
    }

    const {
      data: existingSubscription,
      error: subscriptionError,
    } =
      await supabase
        .from("subscriptions")
        .select(
          "stripe_customer_id, stripe_subscription_id, status, plan, current_period_end"
        )
        .eq(
          "user_id",
          user.id
        )
        .maybeSingle();

    if (subscriptionError) {
      console.error(
        "Subscription lookup error:",
        subscriptionError
      );

      return NextResponse.json(
        {
          error:
            "Unable to check your current subscription.",
        },
        { status: 500 }
      );
    }

    const currentTier = getActiveMembershipTier(existingSubscription);
    const hasStripeSubscription = existingSubscription?.stripe_subscription_id &&
      ["active", "trialing"].includes(existingSubscription.status || "");
    if (hasStripeSubscription || !canStartNewMembershipCheckout(currentTier, plan)) {
      return NextResponse.json(
        {
          error:
            "You already have an active HoopCheck membership. Check your current plan in Membership.",
        },
        { status: 409 }
      );
    }

    const intervalKey = interval === "month" ? "monthly" : interval === "6_month" ? "6_month" : "year";
    const amountKey = plan === "pro"
      ? (interval === "month" ? "499" : interval === "6_month" ? "2695" : "5090")
      : (interval === "month" ? "999" : interval === "6_month" ? "5395" : "10190");
    const lookupKey = `hoopcheck_${plan}_${intervalKey}_${amountKey}_2026`;
    const priceList = await stripe.prices.list({lookup_keys:[lookupKey],active:true,limit:1});
    const stripePrice = priceList.data[0];
    if (!stripePrice) return NextResponse.json({error:"This membership term is not configured yet."},{status:500});

    // A lookup key alone cannot guarantee that the configured Stripe Price
    // matches the approved term and amount shown to the customer.
    const expectedCents = Number(amountKey);
    const expectedInterval = interval === "year" ? "year" : "month";
    const expectedIntervalCount = interval === "6_month" ? 6 : 1;
    if (
      stripePrice.currency !== "usd" ||
      stripePrice.unit_amount !== expectedCents ||
      stripePrice.type !== "recurring" ||
      stripePrice.recurring?.interval !== expectedInterval ||
      stripePrice.recurring?.interval_count !== expectedIntervalCount
    ) {
      console.error("Stripe checkout price configuration mismatch", { lookupKey, priceId: stripePrice.id });
      return NextResponse.json({error:"This membership term is temporarily unavailable."},{status:503});
    }
    const priceId = stripePrice.id;

    const customerId =
      existingSubscription?.stripe_customer_id ||
      undefined;

    // The seven-day offer is for first-time monthly members only. Check both
    // the HoopCheck subscription record and Stripe's complete customer history;
    // a canceled subscription must never reset eligibility.
    // Public disclosure uses the same held production predicate; a separate,
    // pinned tester-only preview can exercise the same eligibility and reservation.
    const trialRolloutEnabled = canEnableProductionSevenDayTrial({
      vercelEnvironment: process.env.VERCEL_ENV,
      featureEnabled: process.env.HOOPCHECK_SEVEN_DAY_TRIAL_ENABLED,
      siteUrl,
      supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
      stripeCheckoutMode: configuredMode,
      checkoutEnabled,
      stripeKeyMatches: stripeConfigMatches,
    }) || canEnableSandboxSevenDayTrial({
      vercelEnvironment: process.env.VERCEL_ENV,
      vercelProjectId: process.env.VERCEL_PROJECT_ID,
      vercelBranch: process.env.VERCEL_GIT_COMMIT_REF,
      vercelBranchUrl: process.env.VERCEL_BRANCH_URL,
      siteUrl,
      requestOrigin: new URL(request.url).origin,
      supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
      testSupabaseUrl: process.env.HOOPCHECK_STRIPE_TEST_SUPABASE_URL,
      stripeCheckoutMode: configuredMode,
      stripeKeyMode: getStripeKeyMode(stripeSecretKey),
      checkoutEnabled,
      stripeKeyMatches: stripeConfigMatches,
      stripePriceLive: stripePrice.livemode,
      // Prefix only establishes presence; the sandbox endpoint registration
      // and actual signed test delivery must be independently verified.
      webhookSigningConfigured: /^whsec_\S+$/.test(process.env.STRIPE_WEBHOOK_SECRET ?? ""),
      featureEnabled: process.env.HOOPCHECK_STRIPE_SANDBOX_TRIAL_ENABLED,
      testerId: process.env.HOOPCHECK_STRIPE_SANDBOX_TRIAL_TESTER_ID,
      accountId: user.id,
    });
    let trialEligible = trialRolloutEnabled && isSupportedSubscriptionAccountType(checkoutProfile.account_type) && interval === "month" && !promoCodeId && !existingSubscription?.stripe_subscription_id && Boolean(user.email_confirmed_at);
    if (trialEligible) {
      // Check every customer under this email, even when a customer is already
      // linked to the account. A linked ID alone can miss older Stripe history.
      const emailCustomers = user.email
        ? (await stripe.customers.list({ email: user.email, limit: 100 })).data
        : [];
      const linkedCustomer = customerId
        ? await stripe.customers.retrieve(customerId)
        : null;
      const customers = [
        ...emailCustomers,
        ...(linkedCustomer && !emailCustomers.some((customer) => customer.id === linkedCustomer.id)
          ? [linkedCustomer]
          : []),
      ];

      // Fail closed if email history is truncated or a linked record was deleted.
      if (!user.email || emailCustomers.length === 100 || customers.some((customer) => customer.deleted)) {
        trialEligible = false;
      } else {
        for (const customer of customers) {
          if (customer.deleted) {
            trialEligible = false;
            break;
          }
          const history = await stripe.subscriptions.list({
            customer: customer.id,
            status: "all",
            limit: 1,
          });
          if (history.data.length > 0) {
            trialEligible = false;
            break;
          }
        }
      }
    }

    const { data: attribution, error: attributionError } = await supabase.rpc(
      "ambassador_checkout_attribution", { p_user: user.id }
    );
    if (attributionError) {
      console.error("Ambassador checkout lookup failed", attributionError.code);
      return NextResponse.json({ error: "Unable to verify your checkout details. Try again." }, { status: 503 });
    }

    // Recheck the final policy after all history lookups. This remains disabled
    // in production until atomic one-time reservation is implemented.
    trialEligible = isEligibleForSevenDayTrial({
      rolloutEnabled: trialRolloutEnabled,
      interval,
      accountType: checkoutProfile.account_type,
      hasPromoCode: Boolean(promoCodeId),
      hasExistingSubscription: Boolean(existingSubscription?.stripe_subscription_id),
      hasVerifiedEmail: Boolean(user.email_confirmed_at),
      customerLookupComplete: trialEligible,
      hasPriorStripeSubscription: false,
    });

    // Atomic claim must succeed before any Stripe trial session is created.
    // The rollout remains hard-disabled until abandoned-session reconciliation
    // and the full sandbox lifecycle have been verified.
    if (trialEligible) {
      const { data: reserved, error: reservationError } = await supabase.rpc(
        "reserve_stripe_trial", { p_user_id: user.id }
      );
      if (reservationError) {
        console.error("Trial reservation failed", reservationError.code);
        return NextResponse.json({ error: "Unable to verify trial availability." }, { status: 503 });
      }
      if (reserved !== true) {
        // A concurrent request may already have created a Checkout Session.
        // Reuse only the exact bound, open session for this user and plan.
        // Never create another session or release a claim in this path.
        const { data: claim, error: claimError } = await supabase
          .from("stripe_trial_claims")
          .select("state, checkout_session_id")
          .eq("user_id", user.id)
          .maybeSingle();
        if (claimError) {
          console.error("Trial claim lookup failed", claimError.code);
          return NextResponse.json({ error: "Unable to verify trial availability." }, { status: 503 });
        }
        if (claim?.state === "reserved" && claim.checkout_session_id) {
          try {
            const existingSession = await stripe.checkout.sessions.retrieve(claim.checkout_session_id);
            if (
              canReuseOpenTrialSession(existingSession, user.id, claim.checkout_session_id) &&
              existingSession.metadata?.plan === plan &&
              existingSession.metadata?.billing_interval === interval
            ) {
              return NextResponse.json({ url: existingSession.url });
            }
          } catch (lookupError) {
            console.error("Trial session lookup failed", lookupError);
            return NextResponse.json({ error: "Unable to verify trial availability." }, { status: 503 });
          }
        }
        return NextResponse.json(
          { error: "A trial checkout already exists or was previously used for this account." },
          { status: 409 }
        );
      }
    }

    // Account deletion future writer fence: record every provider-session
    // attempt before invoking Stripe, not only one-time trial reservations.
    // Default dark until the exact DB gate and serving route are accepted.
    // Provider exceptions and lost responses deliberately leave the attempt held.
    const checkoutAttemptId = process.env.HOOPCHECK_STRIPE_CHECKOUT_DELETION_FENCE_ENABLED === "true" ? randomUUID() : null;
    if (checkoutAttemptId) {
      const admission = await supabase.rpc("deletion_admit_stripe_checkout_attempt", {
        p_attempt: checkoutAttemptId, p_owner: user.id, p_mode: deploymentMode,
      });
      if (admission.error || admission.data !== true) return NextResponse.json({error:"Checkout could not be safely admitted. No checkout was started."},{status:503});
    }

    const session =
      await stripe.checkout.sessions.create(
        {
          mode: "subscription",

          // Trial offers cannot be combined with hosted Checkout promo codes.
          // Non-trial checkout retains the existing promotion-code entry.
          allow_promotion_codes: !promoCodeId && !trialEligible,

          // Stripe Tax for the trial rollout; existing non-trial checkout behavior is unchanged.
          ...(trialEligible ? { automatic_tax: { enabled: true }, billing_address_collection: "required" as const } : {}),

          line_items: [
            {
              price: priceId,
              quantity: 1,
            },
          ],

          ...(promoCodeId ? { discounts: [{ promotion_code: promoCodeId }] } : {}),

          success_url:
            `${siteUrl}/membership?success=true&session_id={CHECKOUT_SESSION_ID}`,

          cancel_url:
            `${siteUrl}/membership?canceled=true`,

          client_reference_id:
            user.id,

          customer:
            customerId,

          customer_email:
            customerId
              ? undefined
              : user.email || undefined,

          metadata: {
            user_id: user.id,
            plan,
            billing_interval: interval,
            ...(checkoutAttemptId ? { hoopcheck_checkout_attempt_id: checkoutAttemptId } : {}),
            ...(trialEligible ? { stripe_trial_reserved: "true" } : {}),
          },

          subscription_data: {
            ...(trialEligible ? { trial_period_days: 7 } : {}),
            metadata: {
              ...(typeof attribution === "string" ? { ambassador_attribution_id: attribution } : {}),
              user_id: user.id,
              plan,
              billing_interval: interval,
              ...(checkoutAttemptId ? { hoopcheck_checkout_attempt_id: checkoutAttemptId } : {}),
              ...(trialEligible ? { stripe_trial_reserved: "true" } : {}),
            },
          },

          integration_identifier:
            "hoopcheck_sub_AzQmLpRt",
        },
        checkoutAttemptId ? { idempotencyKey: "hoopcheck-checkout-" + checkoutAttemptId } : undefined
      );

    if (trialEligible) {
      const { data: bound, error: bindingError } = await supabase.rpc(
        "bind_stripe_trial_session", {
          p_user_id: user.id,
          p_session_id: session.id,
        }
      );
      if (bindingError || bound !== true) {
        // Do not return an unbound trial session to the client.
        // Attempt to expire it; keep the reservation locked for reconciliation.
        try {
          await stripe.checkout.sessions.expire(session.id);
        } catch (expireError) {
          console.error("Unable to expire unbound trial checkout", expireError);
        }
        return NextResponse.json(
          { error: "Unable to secure the trial checkout session." },
          { status: 503 }
        );
      }
    }

    if (checkoutAttemptId) {
      // Stripe's response must still identify exactly the admitted attempt,
      // account and mode. A held or failed binding never returns a checkout URL.
      const matchesAttempt = session.client_reference_id === user.id &&
        session.metadata?.user_id === user.id && session.metadata?.hoopcheck_checkout_attempt_id === checkoutAttemptId &&
        session.livemode === (deploymentMode === "live");
      const binding = matchesAttempt ? await supabase.rpc("deletion_bind_stripe_checkout_attempt", {
        p_attempt: checkoutAttemptId, p_owner: user.id, p_mode: deploymentMode, p_session: session.id,
      }) : null;
      if (!binding || binding.error || binding.data !== "bound-current") {
        // Preserve the existing trial-only cleanup behavior; the all-attempt
        // ledger remains held regardless of provider outcome. Never expose a URL.
        if (trialEligible) {
          try { await stripe.checkout.sessions.expire(session.id); } catch { console.error("Unable to expire held trial checkout"); }
        }
        return NextResponse.json({error:"Unable to securely bind checkout to your account."},{status:503});
      }
    }

    if (!session.url || (trialEligible && !isTrustedStripeCheckoutUrl(session.url))) {
      // Never leave a newly created trial Checkout Session open without a URL.
      // Keep its one-time reservation locked for server-side reconciliation.
      if (trialEligible) {
        try {
          await stripe.checkout.sessions.expire(session.id);
        } catch (expireError) {
          console.error("Unable to expire trial checkout with missing or untrusted URL", expireError);
        }
      }
      return NextResponse.json(
        {
          error:
            "Stripe did not return a checkout URL.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      url: session.url,
    });
  } catch (error) {
    console.error(
      "Stripe Checkout error:",
      error
    );

    return NextResponse.json(
      {
        error: "Unable to create checkout session.",
      },
      { status: 500 }
    );
  }
}
