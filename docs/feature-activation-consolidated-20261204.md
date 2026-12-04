# Consolidated feature acceptance — 2026-12-04

Baseline main: ab3a6d80310d790269118952c603da912f1e448e. Website remodel PR #1299 merged; production deployment dpl_G8fxwT8bgfL5TCwcYsaBUqqnLhkR READY, hoopcheck.online alias confirmed. Production migration ledger count 222. Catalog inspection only, no user records, secrets, production writes, configuration changes, paid resources or builds. Catalog existence is not functional acceptance.

## Manual Travel Mode — candidate

Production table public.native2_travel_preferences has user_id uuid primary key referencing profiles (ON DELETE CASCADE), enabled boolean, nullable country_code text, selection_mode text and updated_at timestamptz. CHECK requires manual mode and uppercase two-letter country when enabled, NULL when disabled. Owner-only authenticated ALL policy requires nonanonymous authenticated JWT, no OAuth client_id, active account session and MFA satisfaction, on both USING and WITH CHECK; authenticated SELECT/INSERT/UPDATE/DELETE and no anon grants were observed. Existing native transport uses an exact bearer, owner-scoped select/upsert, verifies response owner and confirmed values, and clears country when disabled. No GPS requested or history retained by this flow.

Replace the hard-coded travel hold with exact EXPO_PUBLIC_HOOPCHECK_TRAVEL_MODE_ACCEPTED=true for a separately approved signed acceptance build only. Unset/false/1/TRUE/whitespace remain off. Other three native2 gates remain hard disabled. Do not set this variable in production or build without approval.

Required runtime acceptance: two disposable authorized accounts, genuine JWT with MFA where required, no-session and anonymous denial, other-account read/write denial, revoked-session denial, valid country save and readback, disable clears saved country, signed app account switch and reconnect, directory discovery for both men's/women's teams/leagues, and no location permission. Record evidence without copying tokens or personal data. Do not use owner production data for destructive tests.

## Other activation blockers

- Arena: all five native2 arena tables and request/review RPCs present. Verified zero game-to-venue mappings. Real trusted mappings and issuer attestation acceptance are mandatory, no invented venue IDs, automatic approval or chat entitlement changes.
- Highlight Camera: private native2-highlights bucket exists. Native branded renderer files exist on iOS/Android; actual signed capture, output watermark/end-card inspection, audio, rotation, file size, cache cleanup and share remain required. No unbranded export.
- Verification Video: private native2-verification-staging (50 MiB) and native2-verification-videos buckets exist; reserve, claim, finalize, finish, reconcile and cleanup functions exist. Confirm a real isolated validator worker and queue execution, secure storage, consent, authorized review and erasure before any native/server activation. Never accept an upload as verified video.
- Player Market: public player_market_execute(jsonb) is SECURITY INVOKER; anon, authenticated and service_role lack EXECUTE. Current HTTP route uses authenticated JWT and hard MARKET_DATABASE_ACCEPTED=false; navigation is hard-held. Review a forward-only least-privilege execution adapter with genuine role/MFA, quota, cross-owner and deletion tests. Do not fix by indiscriminate grants or service-role substitution.
- HoopGroups: existing production group tables and private visibility/reply columns and read receipt table exist; no hoop_group_* tables in supabase_realtime publication. Verify signed group access, membership transitions, moderation, read/reply and directory acceptance; polling must work before any realtime approval. No blind publication changes or flag flips.
- HoopReels: production private HoopFeed video storage exists; curated server catalog and client gates remain separately controlled. Actual provider configuration, signed HLS playback, moderation and expiry tests required.
- Trust Score and Watchlist: snapshot/watchlist tables present; worker/provider, retention, deduplication, notification preference and signed-client checks still required.
- Core Feed/Chat/Live Games/notifications: tables exist but real account/device flows not independently confirmed. Use one role/tier acceptance matrix; test physical devices before next release. Existing Build 19 is not changed by this PR.

Release decision: HOLD for feature activation; continue one consolidated candidate. Existing website production and prior security acceptance preserved. No paid builds, store submissions, runtime flags, migrations or hosted changes performed. Exact-head CI required.
