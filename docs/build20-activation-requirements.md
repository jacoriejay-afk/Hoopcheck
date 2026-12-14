# Build 20 — Disabled-Feature Activation Requirements

**Date:** 2026-12-04. **Branch:** `fix/consolidated-feature-acceptance-20261204`
(PR #1302). **Scope:** every feature gate / hold found in the branch.

**Reading this document.** Every feature below is **default off / held** in
this branch. Merging this branch changes no live behaviour for a gated
feature: the code ships, but the gate stays closed until the activation
requirements in its section are met. "Owner production authorization" means
the owner explicitly approves the production change (a database apply, a flag
flip, or a deploy). "External configuration" means a value that must come
from a provider or the owner and be placed in the named location. "Device
evidence" means a check that can only be proven on a real device / signed
build. Config keys are **names only** — no secret values are printed here.

The `EXPO_PUBLIC_*` flags are read at build time by the native app and by
the web app where noted. Unless a section says otherwise, an `_ENABLED` flag
is off unless it is set to the string `"true"`. A hard-coded `false` constant
cannot be turned on by configuration at all; it needs a code change.

---

## 1. Player Market

- **Current state:** Held (default off). The HTTP route hard-holds.
- **Gate:** `MARKET_DATABASE_ACCEPTED` is hard-coded `false` in
  `app/api/player-market/route.ts` (line 12); the route also requires
  `PLAYER_MARKET_ENABLED === "true"` (server env). The private dispatcher and
  the eight tables already exist in production, but the adapter that grants
  access and adds the RLS policies and quota has **not** been applied.
- **Activation requirements:** (1) Owner authorizes and applies the adapter
  `supabase/candidates/player_market_adapter_forward_review_only.sql`
  (see `docs/player-market-production-authorization-brief.md`); (2) owner
  approves the quota limits (proposed reads 200/day, writes 50/day) or
  supplies their own; (3) the recruiter-profile visibility trigger conflict
  is resolved (see the brief §7.1 — manager/agent/scout profiles are forced
  private, which makes their jobs invisible; only coach recruiters work
  today); (4) the isolated-test assertion in
  `supabase/tests/player_market_session_mfa_isolated.sql` is updated to the
  post-authorization grant set; (5) a code change sets
  `MARKET_DATABASE_ACCEPTED` to `true` and the deploy sets
  `PLAYER_MARKET_ENABLED` to `"true"`.
- **What unblocks it:** owner production authorization (adapter + trigger
  resolution + flag flip) and the quota-limit decision.
- **Config keys:** `MARKET_DATABASE_ACCEPTED` (code constant),
  `PLAYER_MARKET_ENABLED` (server env).

## 2. HoopGroups realtime

- **Current state:** Held (default off). Polling is the live path; realtime
  is not published and not enabled in the clients.
- **Gate:** the client subscribes only when
  `EXPO_PUBLIC_HOOPGROUPS_REALTIME_ENABLED === "true"`, and only for a
  private channel when `socketAllowed` is true. The database publication
  `supabase_realtime` contains none of the eight `hoop_group_*` tables.
- **Activation requirements:** (1) Owner authorizes and applies the
  publication candidate
  `supabase/candidates/hoopgroups_realtime_publication_forward_review_only.sql`
  (see `docs/hoopgroups-realtime-authorization-brief.md`); (2) owner confirms
  the private-realtime design (channel-scoped subscription + `socketAllowed`
  gating + RLS) has passed acceptance, or explicitly accepts private groups
  using realtime; (3) the client configuration sets
  `EXPO_PUBLIC_HOOPGROUPS_REALTIME_ENABLED` to `"true"` (a build-time client
  configuration, separate from the database change) and the app is rebuilt /
  redeployed.
- **What unblocks it:** owner production authorization (publication) +
  external configuration (the client flag) + a signed rebuild.
- **Config keys:** `EXPO_PUBLIC_HOOPGROUPS_REALTIME_ENABLED`.
- **Fallback (already live):** mobile polls `loadPosts()` every 25 s;
  web polls `readMessages()` every 15 s. Polling works with or without
  realtime and is tested (29/29 HoopGroups tests pass).

## 3. HoopReels (catalog, native playback, creation)

- **Current state:** Held (default off). The catalog is not available; the
  native surface reports "HoopReels is not available yet" and the web
  surface shows approved-Reels-only messaging.
- **Gates:** `HOOPREELS_CREATE_ENABLED` is hard-coded `false` in
  `lib/hoopreels/video-source.ts` (creation is off by code, not by
  configuration). The catalog is gated by
  `EXPO_PUBLIC_HOOPCHECK_CURATED_REELS_ENABLED`. The Mux pilot is gated by
  `HOOPREELS_STREAMING_PROVIDER`, `HOOPREELS_PILOT_ENABLED`,
  `HOOPREELS_PILOT_VIEWERS`, `HOOPREELS_MUX_PILOT_ASSETS` (in
  `lib/hoopreels/mux-pilot.ts`). Related video surfaces are gated by
  `EXPO_PUBLIC_HOOPCHECK_OFFICIAL_VIDEO_PIP_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_REVIEWED_VIDEO_STORIES_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_PHOTO_STORIES_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_COMMUNITY_PHOTO_STORIES_ENABLED`.
- **Activation requirements:** (1) A licensed, server-authorized video
  source (Mux) — the pilot allow-list and asset list must be populated from
  the Mux account (see §16, Mux); (2) approved Reels must exist in the
  catalog (only explicitly curated, server-authorized items are playable);
  (3) owner authorizes the catalog flag and, separately, any creation
  enablement (creation needs a code change because
  `HOOPREELS_CREATE_ENABLED` is hard-coded `false`); (4) device evidence
  that signed playback works on a real device / TestFlight build.
- **What unblocks it:** external configuration (Mux) + data (approved
  catalog) + owner production authorization + device evidence.
- **Config keys:** `HOOPREELS_CREATE_ENABLED` (code constant),
  `EXPO_PUBLIC_HOOPCHECK_CURATED_REELS_ENABLED`,
  `HOOPREELS_STREAMING_PROVIDER`, `HOOPREELS_PILOT_ENABLED`,
  `HOOPREELS_PILOT_VIEWERS`, `HOOPREELS_MUX_PILOT_ASSETS`,
  `EXPO_PUBLIC_HOOPCHECK_OFFICIAL_VIDEO_PIP_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_REVIEWED_VIDEO_STORIES_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_PHOTO_STORIES_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_COMMUNITY_PHOTO_STORIES_ENABLED`.

## 4. Travel Mode

- **Current state:** Held (acceptance opt-in). The Travel Mode screen exists
  (`apps/mobile/app/account/travel-mode.tsx`) but manual travel is gated.
- **Gate:** `EXPO_PUBLIC_HOOPCHECK_MANUAL_TRAVEL_ENABLED`.
- **Activation requirements:** (1) Owner accepts the Travel Mode
  acceptance opt-in (the register's Travel Mode acceptance); (2) the client
  configuration sets `EXPO_PUBLIC_HOOPCHECK_MANUAL_TRAVEL_ENABLED` to
  `"true"` and the app is rebuilt / redeployed; (3) device evidence that
  travel-mode behaviour (location / manual entry) works on a real device.
- **What unblocks it:** owner acceptance opt-in + external configuration +
  device evidence.
- **Config keys:** `EXPO_PUBLIC_HOOPCHECK_MANUAL_TRAVEL_ENABLED`.

## 5. Identity verification (video + document review)

- **Current state:** Held (default off). The admin verification review UI
  is gated; no verification video review or arena review is shown unless
  the flags are on.
- **Gates (server env, read by the admin verification page):**
  `NEXT_PUBLIC_NATIVE2_VERIFICATION_VIDEO_REVIEW_ENABLED`,
  `NEXT_PUBLIC_NATIVE2_ARENA_REVIEW_ENABLED`.
- **Activation requirements:** (1) The verification validator and safety
  worker images are deployed and reachable (see §16); (2) the Stripe
  Identity verification session is configured (the profile stores
  `stripe_identity_verification_session_id`); (3) owner authorizes the
  review surfaces and sets the two flags to `"true"`; (4) device / admin
  evidence that a pending verification can be reviewed end to end.
- **What unblocks it:** external configuration (validator/safety worker
  images + Stripe Identity) + owner production authorization.
- **Config keys:** `NEXT_PUBLIC_NATIVE2_VERIFICATION_VIDEO_REVIEW_ENABLED`,
  `NEXT_PUBLIC_NATIVE2_ARENA_REVIEW_ENABLED`.

## 6. Arena attendance and attestation

- **Current state:** Held (default off). Arena submission is gated.
- **Gate:** `EXPO_PUBLIC_HOOPCHECK_ARENA_SUBMISSION_ENABLED`.
- **Activation requirements:** (1) The Arena attestation issuer is
  configured (see §16 — the issuer that signs attendance attestations);
  (2) the admin arena review surface is enabled (see §5,
  `NEXT_PUBLIC_NATIVE2_ARENA_REVIEW_ENABLED`); (3) owner authorizes arena
  submission and sets the flag to `"true"`; (4) device evidence that an
  attestation can be captured and verified on a real device.
- **What unblocks it:** external configuration (attestation issuer) + owner
  production authorization + device evidence.
- **Config keys:** `EXPO_PUBLIC_HOOPCHECK_ARENA_SUBMISSION_ENABLED`,
  `NEXT_PUBLIC_NATIVE2_ARENA_REVIEW_ENABLED`.

## 7. Trust Score, Trust Index, and Watchlist

- **Current state:** Held / membership-gated. Trust Score is computed but
  full trust details are membership-gated; the Trust Index locks
  non-member insight behind "Member insight".
- **Gates:** membership tier (`reviewTier` is `"free"` | `"pro"` |
  `"premium"`); the review/read gates `canReview`, `canViewReviews`,
  `canSeeRatings`; fans need an eligible Fan membership to see full trust
  details. The intelligence surface is gated by
  `EXPO_PUBLIC_HOOPCHECK_INTELLIGENCE_ENABLED`.
- **Activation requirements:** (1) The membership tiers and their
  minimum-level checks are the enforcement (see the boundary verification
  in Stage 2, Item F); (2) owner confirms which tiers may see full trust
  details and which may write reviews (fans never write reviews);
  (3) the client configuration sets
  `EXPO_PUBLIC_HOOPCHECK_INTELLIGENCE_ENABLED` to `"true"` for the
  intelligence/Watchlist surface; (4) the Watchlist notification path
  requires the push configuration (see §8 / §16).
- **What unblocks it:** owner production authorization (tier policy) +
  external configuration (intelligence flag + push credentials).
- **Config keys:** `EXPO_PUBLIC_HOOPCHECK_INTELLIGENCE_ENABLED` (plus the
  membership tier, which is data, not a config key).

## 8. HoopChat push, durable delivery, and read sync

- **Current state:** Held (default off). Chat works without push; push
  delivery, durable delivery, and read sync are gated.
- **Gates:** `EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_NATIVE_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_PREFERENCES_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_PROVIDER_ACCEPTED`,
  `EXPO_PUBLIC_HOOPCHECK_CHAT_DURABLE_DELIVERY_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_CHAT_READ_SYNC_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_SERVER_INBOX_ENABLED`.
- **Activation requirements:** (1) Expo push credentials are configured
  (see §16 — the push provider must accept the app's credentials);
  (2) the push provider is accepted
  (`EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_PROVIDER_ACCEPTED` is `"true"`);
  (3) owner authorizes push delivery and sets the native/preferences flags
  to `"true"`; (4) device evidence that a push is delivered and that
  tapping it routes to the right conversation (see the device checklist).
- **What unblocks it:** external configuration (Expo push credentials) +
  owner production authorization + device evidence.
- **Config keys:** `EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_NATIVE_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_PREFERENCES_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_PROVIDER_ACCEPTED`,
  `EXPO_PUBLIC_HOOPCHECK_CHAT_DURABLE_DELIVERY_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_CHAT_READ_SYNC_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_SERVER_INBOX_ENABLED`.

## 9. HoopFeed publication, reviews, and replies

- **Current state:** Partially live / gated. Posting and commenting are
  live for all roles; review-writing and publication receipts are gated.
- **Gates:** `EXPO_PUBLIC_HOOPCHECK_EXACT_REVIEWS_ENABLED` (exact / verified
  reviews), `EXPO_PUBLIC_HOOPCHECK_FEED_PUBLICATION_RECEIPTS_ENABLED`
  (publication receipts), `EXPO_PUBLIC_HOOPCHECK_STRUCTURED_REPLIES_ENABLED`
  (structured replies). The role gate is code, not configuration: all roles
  may post/comment; fans never write reviews (enforced in the review-write
  path).
- **Activation requirements:** (1) Owner confirms the review policy (fans
  never review; reviewers must hold the required membership tier);
  (2) the client configuration sets the relevant `_ENABLED` flag(s) to
  `"true"` for the surface being turned on; (3) device evidence that a
  post/comment appears and that a fan cannot write a review.
- **What unblocks it:** owner production authorization + external
  configuration.
- **Config keys:** `EXPO_PUBLIC_HOOPCHECK_EXACT_REVIEWS_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_FEED_PUBLICATION_RECEIPTS_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_STRUCTURED_REPLIES_ENABLED`.

## 10. Career, opportunity matching, and references

- **Current state:** Held (default off). Career claims, opportunity
  matching, player references, and roster history are gated.
- **Gates:** `EXPO_PUBLIC_HOOPCHECK_OPPORTUNITY_MATCHING_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_CAREER_CLAIMS_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_PLAYER_REFERENCES_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_ROSTER_HISTORY_ENABLED`.
- **Activation requirements:** (1) The Player Market adapter is applied
  and the trigger conflict resolved (see §1) — opportunity matching reads
  the same market data; (2) owner authorizes the career surfaces and sets
  the flag(s) to `"true"`; (3) the underlying directory / career data is
  present and licensed (see the directory audit).
- **What unblocks it:** owner production authorization (depends on §1) +
  external configuration + data.
- **Config keys:** `EXPO_PUBLIC_HOOPCHECK_OPPORTUNITY_MATCHING_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_CAREER_CLAIMS_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_PLAYER_REFERENCES_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_ROSTER_HISTORY_ENABLED`.

## 11. Account deletion, export, and data correction

- **Current state:** Held (default off). Account deletion, export
  fulfilment/media, and data correction are gated.
- **Gates:** `EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED`,
  `EXPO_PUBLIC_ACCOUNT_EXPORT_FULFILLMENT_ENABLED`,
  `EXPO_PUBLIC_ACCOUNT_EXPORT_MEDIA_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_DATA_CORRECTION_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_EXIT_FEEDBACK_ENABLED`.
- **Activation requirements:** (1) The account-deletion workflow
  (30-day scheduled deletion, freeze, and the deletion-request lifecycle)
  is confirmed working in the rehearsal / staging environment; (2) the
  export fulfilment path (including media) is configured; (3) owner
  authorizes the deletion/export surfaces and sets the flag(s) to `"true"`.
- **What unblocks it:** owner production authorization + external
  configuration.
- **Config keys:** `EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED`,
  `EXPO_PUBLIC_ACCOUNT_EXPORT_FULFILLMENT_ENABLED`,
  `EXPO_PUBLIC_ACCOUNT_EXPORT_MEDIA_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_DATA_CORRECTION_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_EXIT_FEEDBACK_ENABLED`.

## 12. Highlight Camera and native media (native2)

- **Current state:** Held (default off). The Highlight Camera / native
  capture surface is gated.
- **Gate:** `EXPO_PUBLIC_HOOPCHECK_NATIVE_CAMERA_ENABLED`. (The
  `NEXT_PUBLIC_NATIVE2_*` flags in §5/§6 are the server-side review
  surfaces for native2 media.)
- **Activation requirements:** (1) The native camera / media session
  (`native2MediaSessionAllowed`) is confirmed for the caller's session;
  (2) owner authorizes the camera surface and sets the flag to `"true"`;
  (3) device evidence that capture works on a real iPhone and that a held
  feature stays held where it is not enabled.
- **What unblocks it:** owner production authorization + device evidence.
- **Config keys:** `EXPO_PUBLIC_HOOPCHECK_NATIVE_CAMERA_ENABLED`.

## 13. Sign-in (Apple) and auth captcha

- **Current state:** Held (default off) unless configured. Apple sign-in
  and the auth captcha are gated.
- **Gates:** `EXPO_PUBLIC_APPLE_SIGN_IN_ENABLED`,
  `EXPO_PUBLIC_AUTH_CAPTCHA_ENABLED`.
- **Activation requirements:** (1) The Apple sign-in provider is
  configured in the auth provider (and the app's bundle / entitlements);
  (2) the captcha provider is configured; (3) owner authorizes the
  sign-in method(s) and sets the flag(s) to `"true"`.
- **What unblocks it:** external configuration (Apple + captcha provider)
  + owner production authorization.
- **Config keys:** `EXPO_PUBLIC_APPLE_SIGN_IN_ENABLED`,
  `EXPO_PUBLIC_AUTH_CAPTCHA_ENABLED`.

## 14. Other gated surfaces

Each of these is a separate `_ENABLED` flag, default off, turned on by
owner authorization + setting the flag to `"true"` and rebuilding /
redeploying. They are listed here so none is missed; the activation
requirement for each is the same pattern (owner authorization + flag +
rebuild, plus device evidence where the surface is device-visible).

| Feature | Config key |
|---|---|
| Arena submission (see §6) | `EXPO_PUBLIC_HOOPCHECK_ARENA_SUBMISSION_ENABLED` |
| Club changes | `EXPO_PUBLIC_HOOPCHECK_CLUB_CHANGES_ENABLED` |
| Community photo stories | `EXPO_PUBLIC_HOOPCHECK_COMMUNITY_PHOTO_STORIES_ENABLED` |
| Fixture export | `EXPO_PUBLIC_HOOPCHECK_FIXTURE_EXPORT_ENABLED` |
| Founding member | `EXPO_PUBLIC_HOOPCHECK_FOUNDING_MEMBER_ENABLED` |
| Highlight export | `EXPO_PUBLIC_HOOPCHECK_HIGHLIGHT_EXPORT_ENABLED` |
| System links | `EXPO_PUBLIC_HOOPCHECK_SYSTEM_LINKS_ENABLED` |
| API URL (client) | `EXPO_PUBLIC_HOOPCHECK_API_URL` (not a gate — the client API base URL) |
| Play catalog diagnostic | `EXPO_PUBLIC_HOOPCHECK_PLAY_CATALOG_DIAGNOSTIC` (not a gate — diagnostic) |
| Play sandbox API | `EXPO_PUBLIC_HOOPCHECK_PLAY_SANDBOX_API_URL`, `EXPO_PUBLIC_HOOPCHECK_PLAY_SIGNED_SANDBOX` (sandbox only) |
| Recovery origin | `EXPO_PUBLIC_HOOPCHECK_RECOVERY_ORIGIN` (not a gate — recovery URL) |
| Build folder | `EXPO_PUBLIC_FOLDER` (not a gate — build output) |

---

## 15. How to activate a feature (checklist)

1. Read the feature's section above and confirm every requirement in it.
2. If it needs a database change, obtain the owner's explicit production
   authorization for that candidate (Player Market §1, HoopGroups §2) and
   apply only the named candidate.
3. If it needs an external value, resolve it from §16 (names only — never
   print a secret value).
4. Set the named flag(s) to `"true"` in the right place (client build-time
   env for `EXPO_PUBLIC_*`; server env for `PLAYER_MARKET_ENABLED` and the
   `NEXT_PUBLIC_NATIVE2_*` flags; a code change for a hard-coded `false`).
5. Rebuild / redeploy the affected surface (native app via EAS / TestFlight;
   web via Vercel).
6. Verify on a real device / in the deployed environment using
   `docs/build20-device-acceptance-checklist.md` (mark whether the item
   verifies a hold is still closed or an active feature works).

---

## 16. External configuration inventory (Item G)

Every missing external configuration the register depends on. Keys are
**names only**. "Where the value comes from" is the provider or owner;
"where it must be placed" is the file / service / env that consumes it.
Resolve each item by obtaining the value from its source and placing it
where stated; never invent a value and never print a secret value.

### 16.1 Mux (HoopReels)

- **What it is:** the licensed video streaming provider for HoopReels.
  The pilot reads `HOOPREELS_STREAMING_PROVIDER` (must be `"mux"`),
  `HOOPREELS_PILOT_ENABLED`, `HOOPREELS_PILOT_VIEWERS` (allow-list),
  `HOOPREELS_MUX_PILOT_ASSETS` (asset list).
- **Where the value comes from:** the Mux account (Mux dashboard) — the
  streaming provider name, the pilot asset IDs, and the viewer allow-list.
- **Where it must be placed:** server environment for the HoopReels pilot
  (`lib/hoopreels/mux-pilot.ts` reads `env`), and the Mux credentials in
  the server secret store (the provider credentials themselves are not
  named in the code that was read; obtain them from the Mux dashboard).
- **Exact steps to resolve:** (1) Create / open the Mux account and note
  the asset IDs for the approved pilot Reels. (2) Set
  `HOOPREELS_STREAMING_PROVIDER` to `"mux"`, `HOOPREELS_PILOT_ENABLED`
  to `"true"`, `HOOPREELS_PILOT_VIEWERS` to the allow-list, and
  `HOOPREELS_MUX_PILOT_ASSETS` to the asset list in the server
  environment. (3) Set `EXPO_PUBLIC_HOOPCHECK_CURATED_REELS_ENABLED` to
  `"true"` in the client build env and rebuild. (4) Verify signed playback
  on a real device.

### 16.2 Verification validator and safety worker images

- **What it is:** the container images that validate verification video /
  documents and run the safety checks. The register (Workstream 4) requires
  real provider evidence; no image is named in the branch that was read.
- **Where the value comes from:** the image registry / provider that
  publishes the validator and safety worker images (owner to supply the
  image references).
- **Where it must be placed:** the deployment that runs the verification
  workers (the image references go in the deployment configuration, not in
  the app code).
- **Exact steps to resolve:** (1) Obtain the validator and safety worker
  image references from the owner / registry. (2) Deploy them and confirm
  they are reachable from the verification flow. (3) Set
  `NEXT_PUBLIC_NATIVE2_VERIFICATION_VIDEO_REVIEW_ENABLED` to `"true"`
  (server env) and verify a pending verification can be reviewed.

### 16.3 Arena attestation issuer

- **What it is:** the issuer that signs Arena attendance attestations.
  The register (Workstream 6) requires the attestation issuer; no issuer
  value is named in the branch that was read.
- **Where the value comes from:** the attestation issuer / provider (owner
  to supply the issuer identifier and its signing material).
- **Where it must be placed:** the server configuration that verifies
  Arena attestations, and the admin review surface
  (`NEXT_PUBLIC_NATIVE2_ARENA_REVIEW_ENABLED`).
- **Exact steps to resolve:** (1) Obtain the issuer identifier and signing
  material from the owner / issuer. (2) Configure the server to verify
  attestations from that issuer. (3) Set
  `EXPO_PUBLIC_HOOPCHECK_ARENA_SUBMISSION_ENABLED` and
  `NEXT_PUBLIC_NATIVE2_ARENA_REVIEW_ENABLED` to `"true"` and verify an
  attestation end to end on a device.

### 16.4 API-Basketball credentials (live-sync workflow)

- **What it is:** the credentials for the API-Basketball live-sync
  workflow (the workflow that syncs live games / scores). The workflow
  file references the credentials; the secret name is the one the workflow
  declares (see `.github/workflows/` for the live-sync workflow).
- **Where the value comes from:** the API-Basketball account (API key).
- **Where it must be placed:** the repository / deployment secret store
  that the live-sync workflow reads (GitHub Actions secret, or the server
  env the workflow uses).
- **Exact steps to resolve:** (1) Obtain the API-Basketball API key from
  the API-Basketball account. (2) Store it under the secret name the
  live-sync workflow declares. (3) Run the workflow once and confirm live
  data syncs. Do not put the key in the repo or in a client env file.

### 16.5 Expo push credentials

- **What it is:** the Expo push credentials that let the push provider
  deliver to the app (the provider must accept them — see
  `EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_PROVIDER_ACCEPTED`).
- **Where the value comes from:** the Expo account / push provider
  (Expo dashboard) — the push credentials for the app's bundle.
- **Where it must be placed:** the Expo / push-provider configuration for
  the app (server-side push sender), and the client flags
  `EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_NATIVE_ENABLED` /
  `EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_PREFERENCES_ENABLED` in the client
  build env.
- **Exact steps to resolve:** (1) Obtain the Expo push credentials from
  the Expo dashboard. (2) Configure the push sender with them and confirm
  the provider accepts them. (3) Set the two client flags to `"true"`,
  rebuild, and verify delivery + tap routing on a real iPhone.

### 16.6 Sentry

- **What it is:** the error-reporting (Sentry) configuration for the app
  and the web deploy. The branch references Sentry in its error handling;
  the DSN / project key is not named in the code that was read.
- **Where the value comes from:** the Sentry account (project DSN).
- **Where it must be placed:** the client build env (native + web) and the
  server env, under the Sentry DSN key the app reads (see the app's Sentry
  initialisation), and the Sentry project settings.
- **Exact steps to resolve:** (1) Obtain the Sentry DSN from the Sentry
  project. (2) Place it in the client build env and the server env.
  (3) Trigger a test error and confirm it appears in Sentry.

### 16.7 Stripe (payments and identity)

- **What it is:** Stripe for payments (StoreKit is the native purchase
  path; Stripe is the server/billing path) and for Stripe Identity
  verification (the profile stores
  `stripe_identity_verification_session_id`).
- **Where the value comes from:** the Stripe account (publishable key,
  secret key, webhook secret, and the Identity verification configuration).
- **Where it must be placed:** the server secret store (secret key +
  webhook secret — never in the client), the client publishable key where
  the app reads it, and the Stripe Identity configuration.
- **Exact steps to resolve:** (1) Obtain the Stripe keys and the Identity
  configuration from the Stripe dashboard. (2) Place the secret key and
  webhook secret in the server secret store only. (3) Configure the
  Identity verification flow and confirm a verification session can be
  created and completed. (4) Verify a purchase + restore on a real iPhone
  (StoreKit localized prices; see the device checklist).

### 16.8 Environment / config files that declare keys

- **`.env.example`** (repo root): the template for the server/client env
  keys. Copy it to the local env file and fill in only the keys the
  deployment needs; do not commit the filled-in file.
- **`eas.json`**: the EAS build profiles. Build-time `EXPO_PUBLIC_*` values
  are supplied through the EAS build environment / `eas.json` `env` (per
  profile), not by editing the app code. Set a flag there (or in the EAS
  dashboard env) and rebuild.
- **`.github/workflows/`**: the workflow files declare the secrets they
  read (including the API-Basketball live-sync secret). A workflow secret
  is set in the repository's Actions secrets, not in the repo.
- **Server env (Vercel / host):** `PLAYER_MARKET_ENABLED`,
  `NEXT_PUBLIC_NATIVE2_VERIFICATION_VIDEO_REVIEW_ENABLED`,
  `NEXT_PUBLIC_NATIVE2_ARENA_REVIEW_ENABLED`, and the Mux / Stripe /
  Sentry server keys are set in the hosting provider's env / secret store,
  then redeployed.
