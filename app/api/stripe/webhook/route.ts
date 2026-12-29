import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getStripeKeyMode, stripeMatchesDeployment } from "../../../../lib/stripe-key-mode";
import { canReleaseExpiredTrialSession } from "../../../../lib/stripe-trial-recovery";
import { isSupportedSubscriptionAccountType } from "../../../../lib/stripe-trial-eligibility";
import { reconcileAmbassadorEvent, recordAmbassadorInvoice, updateAmbassadorSubscriptionStatus } from "../../../../lib/ambassador/stripe";
import { createClient } from "@supabase/supabase-js";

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

// This runs only for tagged Checkout events after the existing Stripe signature,
// live-mode and event-claim checks. It never requires an untagged historical
// event to pretend it has a prospective admission. A signed late callback can
// bind an exact lost-response attempt even when the admission gate is now off.
async function confirmTrackedCheckoutAttempt(session: Stripe.Checkout.Session, event: Stripe.Event): Promise<void> {
  const attempt = session.metadata?.hoopcheck_checkout_attempt_id;
  if (attempt === undefined) return;
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const owner = session.client_reference_id;
  if (!uuid.test(attempt) || !owner || !uuid.test(owner) || session.metadata?.user_id !== owner ||
      session.livemode !== event.livemode) throw new Error("Tracked checkout owner or mode mismatch.");
  const result = await getAdminSupabase().rpc("deletion_bind_stripe_checkout_attempt", {
    p_attempt: attempt, p_owner: owner, p_mode: event.livemode ? "live" : "test", p_session: session.id,
  });
  if (result.error || !["bound-current","bound-held"].includes(result.data)) throw new Error("Tracked checkout binding unavailable.");
}

function getPlanFromPrice(priceId: string | undefined, metadata?: Record<string,string>): "pro" | "premium" | null {
  for (const tier of ["premium", "pro"] as const) {
    const prefix = `STRIPE_${tier.toUpperCase()}`;
    const configuredIds = ["_PRICE_ID", "_6_MONTH_PRICE_ID", "_YEAR_PRICE_ID"]
      .map((suffix) => process.env[`${prefix}${suffix}`]);
    if (priceId && configuredIds.includes(priceId)) return tier;
  }

  const metadataPlan = metadata?.plan;
  return metadataPlan === "pro" || metadataPlan === "premium" ? metadataPlan : null;
}
function getBillingInterval(
  priceId: string | undefined,
  priceMetadata?: Record<string, string>,
  subscriptionMetadata?: Record<string, string>
): "month" | "6_month" | "year" {
  if (
    priceId && (priceId === process.env.STRIPE_PRO_YEAR_PRICE_ID ||
    priceId === process.env.STRIPE_PREMIUM_YEAR_PRICE_ID)
  ) {
    return "year";
  }

  if (
    priceId && (priceId === process.env.STRIPE_PRO_6_MONTH_PRICE_ID ||
    priceId === process.env.STRIPE_PREMIUM_6_MONTH_PRICE_ID)
  ) {
    return "6_month";
  }

  // Checkout writes the selected interval to subscription metadata.
  // Use it when separate environment price IDs or price metadata aren't configured.
  const metadataInterval =
    priceMetadata?.billing_interval ??
    subscriptionMetadata?.billing_interval;

  return metadataInterval === "6_month" || metadataInterval === "year"
    ? metadataInterval
    : "month";
}

async function verifyIdentitySessionOwner(
  sessionId: string,
  requestedUserId: string | undefined,
  role: string | undefined
) {
  if (!requestedUserId || (role !== "player" && role !== "coach")) {
    throw new Error("Identity verification event is missing a valid HoopCheck owner or role.");
  }

  const supabase = getAdminSupabase();
  const { data: identitySession, error: identitySessionError } = await supabase
    .from("identity_verification_sessions")
    .select("user_id")
    .eq("stripe_session_id", sessionId)
    .maybeSingle();

  if (identitySessionError || !identitySession || identitySession.user_id !== requestedUserId) {
    throw new Error("Identity verification session does not match the saved HoopCheck owner.");
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("account_type")
    .eq("id", identitySession.user_id)
    .maybeSingle();

  if (profileError || !profile || profile.account_type !== role) {
    throw new Error("Identity verification role does not match the saved HoopCheck profile.");
  }

  return identitySession.user_id as string;
}

async function saveSubscription(
  userId: string,
  subscription: Stripe.Subscription
) {
  const supabase =
    getAdminSupabase();

  // Subscription and invoice webhooks may arrive before checkout.session.completed.
  // Never grant a trial membership through those alternate paths before the
  // signed Checkout event has redeemed the exact bound one-time claim.
  if (subscription.metadata?.stripe_trial_reserved === "true") {
    if (subscription.metadata?.user_id !== userId) {
      throw new Error("Trial subscription owner metadata mismatch.");
    }
    const { data: claim, error: claimError } = await supabase
      .from("stripe_trial_claims")
      .select("state")
      .eq("user_id", userId)
      .maybeSingle();
    if (claimError || claim?.state !== "redeemed") {
      throw new Error("Trial subscription cannot synchronize before claim redemption.");
    }
  }

  const priceId =
    subscription.items.data[0]?.price?.id;

  const plan =
    getPlanFromPrice(
      priceId,
      subscription.items.data[0]?.price?.metadata
    ) ||
    (subscription.metadata?.plan === "pro" ||
    subscription.metadata?.plan === "premium"
      ? subscription.metadata.plan
      : null);

  if (!plan) {
    throw new Error(
      `Unknown Stripe price: ${priceId || "missing"}`
    );
  }

  // Never let subscription metadata alone grant membership to an arbitrary ID.
  // The recipient must be a real HoopCheck profile before any entitlement write.
  const { data: ownerProfile, error: ownerProfileError } = await supabase
    .from("profiles")
    .select("account_type")
    .eq("id", userId)
    .maybeSingle();
  if (ownerProfileError || !ownerProfile?.account_type) {
    throw new Error("Cannot synchronize a subscription without its account owner.");
  }
  if (!isSupportedSubscriptionAccountType(ownerProfile.account_type)) {
    throw new Error("Subscription owner has an unsupported account role.");
  }

  const currentPeriodEndTimestamp =
    subscription.items.data[0]?.current_period_end;
  const currentPeriodEnd =
    currentPeriodEndTimestamp
      ? new Date(
          currentPeriodEndTimestamp * 1000
        ).toISOString()
      : null;

  const { error } =
    await supabase
      .from("subscriptions")
      .upsert(
        {
          user_id: userId,
          stripe_customer_id:
            typeof subscription.customer ===
            "string"
              ? subscription.customer
              : subscription.customer.id,
          stripe_subscription_id:
            subscription.id,
          stripe_price_id:
            priceId,
          plan,
          billing_interval: getBillingInterval(priceId, subscription.items.data[0]?.price?.metadata, subscription.metadata),
          access_status: subscription.status === "active" || subscription.status === "trialing" ? plan : "free",
          status:
            subscription.status,
          current_period_end:
            currentPeriodEnd,
          cancel_at_period_end:
            subscription.cancel_at_period_end,
        },
        {
          onConflict: "user_id",
        }
      );

  if (error) {
    throw new Error(
      `Supabase subscription update failed: ${error.message}`
    );
  }
}

async function findUserByStripeCustomer(
  customerId: string
) {
  const supabase =
    getAdminSupabase();

  const { data, error } =
    await supabase
      .from("subscriptions")
      .select("user_id")
      .eq(
        "stripe_customer_id",
        customerId
      )
      .maybeSingle();

  if (error) {
    throw new Error(
      `Unable to find subscription owner: ${error.message}`
    );
  }

  return data?.user_id || null;
}

async function claimStripeWebhookEvent(
  event: Stripe.Event
): Promise<{ status: "claimed" | "processed" | "in_progress"; claimToken: string | null }> {
  const supabase = getAdminSupabase();
  const { data, error } = await supabase.rpc("claim_stripe_webhook_event", {
    p_stripe_event_id: event.id,
    p_event_type: event.type,
  });

  if (error) {
    throw new Error(`Unable to claim Stripe event: ${error.message}`);
  }

  if (
    !data ||
    typeof data !== "object" ||
    !("status" in data) ||
    (data.status !== "claimed" && data.status !== "processed" && data.status !== "in_progress")
  ) {
    throw new Error("Stripe webhook claim returned an invalid result.");
  }

  return {
    status: data.status,
    claimToken: typeof data.claim_token === "string" ? data.claim_token : null,
  };
}

async function completeStripeWebhookEvent(event: Stripe.Event, claimToken: string) {
  const supabase = getAdminSupabase();
  const { error } = await supabase.rpc("complete_stripe_webhook_event", {
    p_stripe_event_id: event.id,
    p_event_type: event.type,
    p_claim_token: claimToken,
    p_payload: event,
  });

  if (error) {
    throw new Error(`Unable to complete Stripe event: ${error.message}`);
  }
}

async function releaseStripeWebhookEvent(eventId: string, claimToken: string, errorMessage: string) {
  try {
    const supabase = getAdminSupabase();
    const { error } = await supabase.rpc("release_stripe_webhook_event", {
      p_stripe_event_id: eventId,
      p_claim_token: claimToken,
      p_error: errorMessage.slice(0, 1000),
    });

    if (error) {
      console.error("Unable to release Stripe event claim:", error);
    }
  } catch (releaseError) {
    console.error("Unable to release Stripe event claim:", releaseError);
  }
}

async function getSubscriptionUserId(
  subscription: Stripe.Subscription
) {
  const metadataUserId = subscription.metadata?.user_id || null;
  const customerId =
    typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer.id;

  // Metadata is written by HoopCheck at Checkout, but it must never override
  // an existing customer-to-account binding in our database.
  const customerOwnerId = await findUserByStripeCustomer(customerId);
  if (metadataUserId && customerOwnerId && metadataUserId !== customerOwnerId) {
    throw new Error(
      "Stripe subscription metadata does not match the saved Stripe customer owner."
    );
  }

  return metadataUserId || customerOwnerId;
}

function getInvoiceSubscriptionId(
  invoice: Stripe.Invoice
) {
  const subscription =
    invoice.parent?.subscription_details
      ?.subscription;

  if (!subscription) {
    return null;
  }

  return typeof subscription === "string"
    ? subscription
    : subscription.id;
}

export async function POST(
  request: Request
) {
  const stripeSecretKey =
    process.env.STRIPE_SECRET_KEY;

  const webhookSecret =
    process.env.STRIPE_WEBHOOK_SECRET;

  if (!stripeSecretKey || !webhookSecret) {
    console.error(
      "Stripe webhook is not configured."
    );

    return NextResponse.json(
      {
        error:
          "Stripe webhook is not configured.",
      },
      { status: 500 }
    );
  }

  const stripe = new Stripe(stripeSecretKey);
  let claimedEventId: string | null = null;
  let claimedEventToken: string | null = null;

  try {
    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > 1_048_576) {
      return NextResponse.json({ error: "Webhook request is too large." }, { status: 413 });
    }

    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 1_048_576) {
      return NextResponse.json({ error: "Webhook request is too large." }, { status: 413 });
    }

    const signature =
      request.headers.get(
        "stripe-signature"
      );

    if (!signature) {
      return NextResponse.json(
        {
          error:
            "Missing Stripe signature.",
        },
        { status: 400 }
      );
    }

    let event: Stripe.Event;

    try {
      event =
        stripe.webhooks.constructEvent(
          rawBody,
          signature,
          webhookSecret
        );
    } catch {
      console.warn("Stripe signature verification failed.");

      return NextResponse.json(
        {
          error:
            "Invalid Stripe signature.",
        },
        { status: 400 }
      );
    }

    // Reject events if the webhook's mode differs from the configured Stripe key.
    const keyMode = getStripeKeyMode(stripeSecretKey);

    // Prevent a test-mode webhook from mutating production membership records.
    if (!stripeMatchesDeployment(stripeSecretKey)) {
      console.error("Stripe key mode does not match deployment environment.");
      return NextResponse.json(
        { error: "Stripe webhook configuration does not match this environment." },
        { status: 503 }
      );
    }

    if (event.livemode !== (keyMode === "live")) {
      console.error("Stripe event mode does not match configured key mode.");
      return NextResponse.json(
        { error: "Stripe event mode does not match configured account." },
        { status: 400 }
      );
    }

    const claimResult = await claimStripeWebhookEvent(event);
    if (claimResult.status === "processed") {
      return NextResponse.json({ received: true, duplicate: true });
    }
    if (claimResult.status === "in_progress" || !claimResult.claimToken) {
      // Ask Stripe to retry rather than acknowledging an event another worker
      // may still fail to process.
      return NextResponse.json({ error: "Webhook event is already processing." }, { status: 503 });
    }
    claimedEventId = event.id;
    claimedEventToken = claimResult.claimToken;

    const ledgerRpc = (name: string, args: Record<string, unknown>) => getAdminSupabase().rpc(name, args);

    if (event.type === "identity.verification_session.verified") {
      const verificationSession = event.data.object as any;
      const userId = await verifyIdentitySessionOwner(
        verificationSession.id,
        verificationSession.metadata?.user_id || verificationSession.client_reference_id,
        verificationSession.metadata?.hoopcheck_role
      );
      {
        const supabase = getAdminSupabase();
        const role = verificationSession.metadata?.hoopcheck_role;
        const verificationUpdate = role === "coach"
          ? { coach_verified: true, coach_verified_at: new Date().toISOString(), stripe_identity_verification_session_id: verificationSession.id, identity_verification_status: "verified" }
          : { player_verified: true, player_verified_at: new Date().toISOString(), stripe_identity_verification_session_id: verificationSession.id, identity_verification_status: "verified" };
        const { error: profileError } = await supabase
          .from("profiles")
          .update(verificationUpdate)
          .eq("id", userId);
        if (profileError) {
          throw new Error(`Unable to update verified profile: ${profileError.message}`);
        }

        const { error: sessionError } = await supabase
          .from("identity_verification_sessions")
          .update({
            status: "verified",
            updated_at: new Date().toISOString(),
            completed_at: new Date().toISOString(),
          })
          .eq("stripe_session_id", verificationSession.id);
        if (sessionError) {
          throw new Error(`Unable to update verification session: ${sessionError.message}`);
        }
      }
    }

    if (event.type === "identity.verification_session.processing") {
      const verificationSession = event.data.object as any;
      const userId = await verifyIdentitySessionOwner(
        verificationSession.id,
        verificationSession.metadata?.user_id || verificationSession.client_reference_id,
        verificationSession.metadata?.hoopcheck_role
      );
      {
        const supabase = getAdminSupabase();
        const { error: profileError } = await supabase
          .from("profiles")
          .update({
            stripe_identity_verification_session_id: verificationSession.id,
            identity_verification_status: "processing",
          })
          .eq("id", userId)
          .neq("identity_verification_status", "verified");
        if (profileError) {
          throw new Error(`Unable to update processing profile: ${profileError.message}`);
        }

        const { error: sessionError } = await supabase
          .from("identity_verification_sessions")
          .update({
            status: "processing",
            updated_at: new Date().toISOString(),
          })
          .eq("stripe_session_id", verificationSession.id)
          .neq("status", "verified");
        if (sessionError) {
          throw new Error(`Unable to update verification session: ${sessionError.message}`);
        }
      }
    }

    // Only a signed Stripe expiration may permanently close a reserved trial.
    // Re-fetch Stripe's current session and compare the exact database-bound ID;
    // never trust a checkout owner ID or an expired event snapshot on its own.
    if (event.type === "checkout.session.expired") {
      const expiredSession = event.data.object as Stripe.Checkout.Session;
      await confirmTrackedCheckoutAttempt(expiredSession, event);
      if (expiredSession.metadata?.stripe_trial_reserved === "true") {
        const userId = expiredSession.client_reference_id;
        if (!userId || expiredSession.metadata?.user_id !== userId) {
          throw new Error("Expired trial session owner metadata mismatch.");
        }
        const supabase = getAdminSupabase();
        const { data: claim, error: claimError } = await supabase
          .from("stripe_trial_claims")
          .select("state, checkout_session_id")
          .eq("user_id", userId)
          .maybeSingle();
        if (claimError) {
          throw new Error("Unable to verify expired trial reservation.");
        }
        if (claim?.state === "reserved" && claim.checkout_session_id === expiredSession.id) {
          const currentSession = await stripe.checkout.sessions.retrieve(expiredSession.id);
          if (!canReleaseExpiredTrialSession(
            currentSession, userId, claim.checkout_session_id, expiredSession.id
          )) {
            throw new Error("Stripe has not confirmed this trial Checkout Session expired safely.");
          }
          const { data: expired, error: expireError } = await supabase.rpc(
            "mark_expired_stripe_trial", {
              p_user_id: userId,
              p_session_id: expiredSession.id,
            }
          );
          if (expireError || expired !== true) {
            throw new Error("Unable to close the expired trial reservation.");
          }
        }
      }
    }

    if (
      event.type ===
      "checkout.session.completed"
    ) {
      const session =
        event.data.object as Stripe.Checkout.Session;
      await confirmTrackedCheckoutAttempt(session, event);

      const userId =
        session.client_reference_id ||
        session.metadata?.user_id;

      if (!userId) {
        throw new Error(
          "Checkout session is missing the HoopCheck user ID."
        );
      }

      const subscriptionId =
        typeof session.subscription ===
        "string"
          ? session.subscription
          : session.subscription?.id;

      if (!subscriptionId) {
        throw new Error(
          "Checkout session is missing the subscription ID."
        );
      }

      const subscription =
        await stripe.subscriptions.retrieve(
          subscriptionId
        );

      // Bind the signed Checkout event and its Stripe subscription to the same
      // HoopCheck account before granting membership.
      if (
        session.metadata?.user_id !== userId ||
        subscription.metadata?.user_id !== userId ||
        (subscription.metadata?.hoopcheck_checkout_attempt_id ?? null) !== (session.metadata?.hoopcheck_checkout_attempt_id ?? null)
      ) {
        throw new Error(
          "Checkout session and subscription do not match the same HoopCheck user."
        );
      }

      // Future trial checkout sessions explicitly mark the reservation.
      // Only a Stripe-signed completed Checkout event may redeem it.
      // A missing/mismatched claim fails webhook processing for retry.
      if (session.metadata?.stripe_trial_reserved === "true") {
        if (subscription.status !== "trialing" ||
            subscription.metadata?.stripe_trial_reserved !== "true" ||
            session.mode !== "subscription") {
          throw new Error("Trial checkout does not match a trialing subscription.");
        }
        const { data: redeemed, error: redemptionError } = await getAdminSupabase().rpc(
          "redeem_stripe_trial", {
            p_user_id: userId,
            p_session_id: session.id,
          }
        );
        if (redemptionError || redeemed !== true) {
          throw new Error("Unable to redeem the reserved Stripe trial.");
        }
      }

      await saveSubscription(userId, subscription);
      await updateAmbassadorSubscriptionStatus(ledgerRpc, subscription);
    }

    if (
      event.type ===
      "invoice.paid"
    ) {
      const invoice =
        event.data.object as Stripe.Invoice;

      const subscriptionId =
        getInvoiceSubscriptionId(invoice);

      if (subscriptionId) {
        const subscription =
          await stripe.subscriptions.retrieve(
            subscriptionId
          );

        const userId =
          await getSubscriptionUserId(
            subscription
          );

        if (userId) {
          await saveSubscription(userId, subscription);
          const plan = getPlanFromPrice(subscription.items.data[0]?.price.id, subscription.metadata);
          await recordAmbassadorInvoice(stripe, ledgerRpc, invoice, subscription, userId, plan);
          await updateAmbassadorSubscriptionStatus(ledgerRpc, subscription);
        }
      }
    }

    if (
      event.type ===
      "invoice.payment_failed"
    ) {
      const invoice =
        event.data.object as Stripe.Invoice;

      const subscriptionId =
        getInvoiceSubscriptionId(invoice);

      if (subscriptionId) {
        const subscription =
          await stripe.subscriptions.retrieve(
            subscriptionId
          );

        const userId =
          await getSubscriptionUserId(
            subscription
          );

        if (userId) {
          await saveSubscription(userId, subscription);
          await updateAmbassadorSubscriptionStatus(ledgerRpc, subscription);
        }
      }
    }

    if (
      event.type ===
      "customer.subscription.updated"
    ) {
      const eventSubscription =
        event.data.object as Stripe.Subscription;

      // Webhooks can arrive out of order. Always reconcile against Stripe's
      // current subscription state rather than an older event snapshot.
      const subscription = await stripe.subscriptions.retrieve(eventSubscription.id);
      const userId = await getSubscriptionUserId(subscription);

      if (userId) {
        await saveSubscription(userId, subscription);
        await updateAmbassadorSubscriptionStatus(ledgerRpc, subscription);
      }
    }

    if (
      event.type ===
      "customer.subscription.deleted"
    ) {
      const subscription =
        event.data.object as Stripe.Subscription;

      const userId =
        await getSubscriptionUserId(
          subscription
        );

      if (userId) {
        await saveSubscription(userId, subscription);
        await updateAmbassadorSubscriptionStatus(ledgerRpc, subscription);
      }
    }

    await reconcileAmbassadorEvent(stripe, ledgerRpc, event);
    if (!claimedEventToken) throw new Error("Stripe webhook claim token is missing.");
    await completeStripeWebhookEvent(event, claimedEventToken);
    claimedEventId = null;
    claimedEventToken = null;

    return NextResponse.json({
      received: true,
    });
  } catch (error) {
    if (claimedEventId) {
      const message = error instanceof Error ? error.message : "Unknown webhook processing error";
      if (claimedEventToken) await releaseStripeWebhookEvent(claimedEventId, claimedEventToken, message);
    }

    console.error(
      "Stripe webhook error:",
      error
    );

    return NextResponse.json(
      {
        error: "Webhook processing failed.",
      },
      { status: 500 }
    );
  }
}
