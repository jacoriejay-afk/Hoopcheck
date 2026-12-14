# Build 20 — Merge-Safety and Readiness Report

**Date:** 2026-12-04. **Branch:** `fix/consolidated-feature-acceptance-20261204`
(PR #1302). **Main at review:** `4afe7af5da269cea0c519f1e316a27cf1d5b93d2`
(2026-12-04 02:36:06 -0500, "LOOKS-1: HoopCheck visual and motion polish (#1303)").
**Branch head:** `8c98e5f67ef7aa98b45ecf64129bb8ad70a0f88e`.
**Build 19 source:** `590c35b56e8a8d9a510605f4d6bc3e74e254694`.

Overall diff main...HEAD: **196 files changed, 5161 insertions(+),
1037 deletions(-)**. This is the canonical Build 20 integration (it is a
superset of the closed PRs #1300 and #1301).

---

## 1. Website preservation (diff vs main `4afe7af`)

### 1.1 Public / marketing surface — PRESERVED

The Courtside website's public surface is unchanged:

- `app/page.tsx` — unchanged (landing page).
- `app/layout.tsx` — unchanged (root layout).
- `public/` — unchanged (no public asset added, removed, or modified).

No marketing/landing page, no public asset, and no root layout file
changed. The website a visitor sees on arrival is the same.

### 1.2 Web pages that DID change (Build 20 feature work)

Seven app pages changed (feature pages, not the marketing surface):

- `app/hoopgroups/[slug]/page.tsx`
- `app/hoopgroups/hoopgroups.css`
- `app/hoopgroups/page.tsx`
- `app/search/page.tsx`
- `app/search/search.css`
- `app/team-hub/page.tsx`
- `app/verification/page.tsx`

Five shared components changed:

- `components/EvidenceDownload.tsx`
- `components/HoopGroupsManage.tsx`
- `components/OfflineRuntime.tsx`
- `components/TeamRosterSpots.tsx`
- `components/WatchButton.tsx`

These are the Build 20 feature surfaces (HoopGroups, search, team hub,
verification, evidence download, offline runtime, roster spots, watch).
They deploy with the merge. They do not change the landing/marketing
surface, and they do not expose any held feature (see §3).

### 1.3 `vercel.json` — deployment config only

The only `vercel.json` change adds two branch preview flags, both `false`:

- `"qa/build20-functional-completion": false`
- `"fix/consolidated-feature-acceptance-20261204": false`

This disables preview deployments for those branches. It does not change
production deployment behavior.

### 1.4 Website verdict (detail)

The website is preserved where it matters (landing, layout, public
assets) and the changed pages are the intended Build 20 feature work.
No page was removed or renamed. The web build passed in the Phase 3
baseline (`next build` compiled, 139 static pages).

---

## 2. Mobile-client compatibility (Build 19 vs this branch)

Build 19's mobile client talks to the web deployment's APIs at
`https://hoopcheck.online` (default; `EXPO_PUBLIC_HOOPCHECK_API_URL` may
override it). The mobile client source at Build 19 (`590c35b`) was
checked for calls to the API routes this branch modifies.

### 2.1 API routes changed (main...HEAD)

Nine `app/api` routes are **Modified** (M). None was Added, Deleted, or
Renamed. Vs main the count is 8 files (202 insertions, 118 deletions);
vs Build 19 it is 9 files — the ninth,
`app/api/admin/review-reports/route.ts`, already differs only vs Build 19
(it reached main after Build 19):

- `app/api/admin/reel-moderation/route.ts`
- `app/api/admin/reviews/[reviewId]/route.ts`
- `app/api/admin/review-reports/route.ts`
- `app/api/cron/live-basketball/route.ts`
- `app/api/game-predictions/route.ts`
- `app/api/hoopreels/catalog/route.ts`
- `app/api/native2/arena-review-queue/route.ts`
- `app/api/player-market/route.ts`
- `app/api/trust-score/route.ts`

### 2.2 The three routes Build 19's mobile client actually calls

Build 19's mobile client (`apps/mobile` at `590c35b`) calls exactly
three of the nine modified routes. Each was verified compatible:

| Route | Build 19 caller | Contract check |
|---|---|---|
| `/api/game-predictions` | `apps/mobile/src/native/liveGames.ts:45` (`url.pathname = "/api/game-predictions"`) | **Compatible.** GET still returns exactly `{ games: result.data \|\| [] }` with `Cache-Control: private, no-store`, and the same 401 ("Sign in to view predictions.") for an unauthenticated caller. The auth path is stricter (MFA assurance via `lib/auth/mfa-core` + `confirm_active_account_session` RPC + Bearer max 8192 chars) — a security hardening, not a shape change. The only data change is an additive `provider_source` column in the SELECT, with a 42703 fallback to the previous field set if the column is absent. POST (picks) is hardened (UUID validation, active-session 403, locked-game 409) but Build 19's schedule read is a GET. |
| `/api/hoopreels/catalog` | `apps/mobile/src/native/nativeReelCatalog.ts:39` (`url.pathname = "/api/hoopreels/catalog"`) | **Compatible.** Response shape unchanged: success is still `{ configured, posts }` and failures are still `{ error }` with the same statuses (403/503). The post filter tightened (approved, `shared_post_id` null, `expires_at` null, `post_kind !== "story"`, not blocked, not archived) and the session/membership checks were reordered — a content restriction to approved Reels, not a contract break. The mobile client still receives a `posts` array. |
| `/api/trust-score` | `apps/mobile/src/native/trustIndex.ts:24` (`url.pathname = "/api/trust-score"`) | **Compatible.** Response shapes are identical main vs HEAD, verified line by line: same 400 ("Provide a valid entity type and one or more IDs."), same 503 ("Trust Score service is not configured."), same 403 `denied()` ("Account access could not be verified."), same success payloads `{ scores, accountType }` and `{ ...scores[singularId], accountType }`. Only line numbers shifted (import + type cast added). |

The contract tests at Build 19 confirm these three are the mobile
client's authenticated paths (`apps/mobile/scripts/verify-season-contracts-browser.cjs`:
"Native schedule must use authenticated free-player fixture access"
for `/api/game-predictions`, "Free player must use authenticated
trust-score access" for `/api/trust-score", and "Free player must not
read the paid live-game table" for `/api/hoopreels/catalog").

### 2.3 The six modified routes Build 19's mobile client does NOT call

- `/api/player-market` — not referenced by Build 19's mobile client.
  It is hard-held (`MARKET_DATABASE_ACCEPTED=false`), so it was already
  unavailable to Build 19; the branch does not change that.
- `/api/native2/arena-review-queue` — admin review queue (web admin
  surface), not called by the mobile client.
- `/api/cron/live-basketball` — Vercel cron, not called by the mobile
  client.
- `/api/admin/reel-moderation`, `/api/admin/reviews/[reviewId]`,
  `/api/admin/review-reports` — admin-only routes, not called by the
  mobile client.

### 2.4 Compatibility verdict (detail)

**No endpoint Build 19 uses was removed, renamed, or had its response
contract broken.** All nine changed routes are modifications (M); none
was deleted or renamed. The three routes Build 19 calls keep the same
response shape and the same status codes for a valid caller. The
changes to them are security hardening (auth/MFA/session checks) and
additive data (`provider_source`) or a tighter content filter
(approved Reels only). The remaining six routes are not called by
Build 19's mobile client. **Build 19 keeps working against the
post-merge deployment.**

---

## 3. Post-merge gate state (cross-check with Item E)

Every held feature remains default-off after merge. Merging changes no
live behavior for a gated feature, because the gates are in code and are
not flipped by this branch. Verified in
`docs/build20-activation-requirements.md` (Item E):

- **Player Market:** `MARKET_DATABASE_ACCEPTED` is hard-coded `false`
  (`app/api/player-market/route.ts:12`); the route also requires
  `PLAYER_MARKET_ENABLED==="true"`. Still held after merge. The
  adapter (`supabase/candidates/player_market_adapter_forward_review_only.sql`)
  is a review-only file; it is **not** applied by merging.
- **HoopGroups realtime:** the client requires
  `EXPO_PUBLIC_HOOPGROUPS_REALTIME_ENABLED==="true"`, and the
  publication candidate
  (`supabase/candidates/hoopgroups_realtime_publication_forward_review_only.sql`)
  is review-only and **not** applied by merging. Polling (mobile 25 s,
  web 15 s) remains the live path.
- **HoopReels creation:** `HOOPREELS_CREATE_ENABLED = false as const`
  (`lib/hoopreels/video-source.ts:6`). Still off. Mux pilot still gated
  (`HOOPREELS_STREAMING_PROVIDER` / `HOOPREELS_PILOT_ENABLED`).
- **Travel Mode:** gated by `EXPO_PUBLIC_HOOPCHECK_MANUAL_TRAVEL_ENABLED`
  (acceptance opt-in). Still off by default.
- **Verification / arena review:** gated by
  `NEXT_PUBLIC_NATIVE2_ARENA_REVIEW_ENABLED` and
  `NEXT_PUBLIC_NATIVE2_VERIFICATION_VIDEO_REVIEW_ENABLED`. Still off by
  default.
- **Trust Score / Watchlist:** tier gates (`TIER_RANK` minimum-level
  checks) and member-insight locks are unchanged; no tier is granted by
  merging.
- **HoopChat push:** gated by the push flags
  (`EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_NATIVE_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_PREFERENCES_ENABLED`,
  `EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_PROVIDER_ACCEPTED`). Still off by
  default; push credentials are a separate external configuration.
- **Highlight Camera / native2:** gated by
  `EXPO_PUBLIC_HOOPCHECK_NATIVE_CAMERA_ENABLED`. Still off by default.
- **Account deletion / export:** gated by
  `EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED` and the export flags. The
  deletion lifecycle (30-day schedule, freeze) is unchanged.
- **All other `EXPO_PUBLIC_*` gates** listed in Item E remain at their
  current (default-off) values; this branch changes no gate constant
  from off to on.

**Conclusion: merging this branch changes no live behavior for any
gated feature.** The only behavior that changes on merge is the
un-gated feature work (HoopGroups/search/team-hub/verification pages,
the hardened API auth paths, and the additive API data).

---

## 4. Verdicts

### Verdict 1 — Website deployment readiness (merging deploys web via Vercel)

**GO.** The landing/marketing surface and public assets are preserved
(§1.1); the changed web pages are the intended Build 20 feature work
(§1.2); `vercel.json` changes only branch preview flags (§1.3); the
web production build passed in the Phase 3 baseline (`next build`
compiled, 139 static pages); and no gated feature becomes live on
merge (§3). Merging is safe to deploy to the web.

### Verdict 2 — TestFlight readiness (what remains before an EAS Build 20 can be cut)

**NOT YET READY — no build is authorized yet.** The code is ready
(mobile native tests 823/823 pass in the Phase 3 baseline; no mobile
code changed in Stage 2), but an EAS Build 20 has **not** been
authorized and must not be cut in this stage. What remains before a
Build 20 can be cut:

1. Owner authorization to cut an EAS Build 20 (separate decision).
2. The device acceptance checklist
   (`docs/build20-device-acceptance-checklist.md`, Item H) to be run by
   Jacorie on his iPhone against the TestFlight build once it exists.
3. The production changes in Items B and C (Player Market adapter,
   HoopGroups realtime publication, directory 38-membership candidate)
   remain **not applied** and require separate owner authorization;
   they are not prerequisites for cutting the build, but they must not
   be applied as a side effect of it.
4. The Player Market recruiter-visibility blocker (the
   `enforce_private_nonplayer_profiles` trigger makes
   `eligible(manager/agent/scout)` false for players) must be resolved
   before Player Market activation — it does not block the build, only
   that feature's activation.

### Verdict 3 — Feature activation readiness (per feature, from Item E)

No feature is activation-ready by merging alone. Each needs its own
unblocker (see `docs/build20-activation-requirements.md` for the full
per-feature requirements and `docs/build20-activation-requirements.md`
§16 for the external configuration inventory):

| Feature | Activation readiness |
|---|---|
| Player Market | **NOT READY.** Needs owner authorization to apply the adapter (614 lines, SHA-256 `5b01e4f4...`), the proposed quota limits approved, the recruiter-visibility trigger blocker resolved, and `MARKET_DATABASE_ACCEPTED` + `PLAYER_MARKET_ENABLED` set. The session-MFA isolated test assertion must also be updated to the post-authorization grant set. |
| HoopGroups realtime | **NOT READY.** Needs owner authorization to apply the publication candidate (92 lines) **and** `HOOPGROUPS_REALTIME_ENABLED="true"`. Polling is the live path until then. |
| HoopReels | **NOT READY.** Needs a code change (`HOOPREELS_CREATE_ENABLED` is `false as const`), Mux configuration, and the pilot flags/assets. |
| Travel Mode | **NOT READY.** Needs the acceptance opt-in and `EXPO_PUBLIC_HOOPCHECK_MANUAL_TRAVEL_ENABLED`. |
| Identity verification / arena review | **NOT READY.** Needs the validator/safety worker images and the two `NEXT_PUBLIC_NATIVE2_*` flags. |
| Trust Score / Watchlist | **NOT READY (as a gated surface).** Tier gates work; full trust detail requires the membership tiers and the intelligence flag. |
| HoopChat push | **NOT READY.** Needs Expo push credentials and the push flags/provider acceptance. |
| Highlight Camera | **NOT READY.** Needs `EXPO_PUBLIC_HOOPCHECK_NATIVE_CAMERA_ENABLED`. |
| Career Passport / opportunity matching | **NOT READY.** Needs the matching/claims/reference flags. |
| Account deletion / export | **READY (path exists, gated).** The deletion lifecycle is implemented; the flags gate the surface. Do not complete a deletion on a real account to test it. |
| Directory data quality | **NOT READY.** The audit found 748 unlinked teams, 321 duplicate team-name groups, 2 duplicate leagues, 15 leagues with no season, 19 absent reviewed competitions, 7 roster discrepancies, and the women's catalog split (41/43). Only the 38 inactive-team memberships have a staged, validated candidate. The rest need licensed authoritative rosters. |

---

## 5. Overall determination

**GO-WITH-CONDITIONS.**

Merging PR #1302 is safe: the website's public surface is preserved,
Build 19's mobile client keeps working against the post-merge APIs, and
every held feature remains default-off, so merging changes no live
behavior for any gated feature. The web build and the mobile native
tests passed in the Phase 3 baseline, and CI on the current head was
10/10 pass.

**Conditions (all must hold; none is a merge blocker, but each governs
what happens after the merge):**

1. **Do not apply any production database change as part of the merge.**
   The Player Market adapter, the HoopGroups realtime publication,
   and the directory 38-membership candidate are review-only files;
   each requires its own separate owner authorization (see the two
   authorization briefs and the directory audit report).
2. **Do not cut an EAS Build 20 in this stage.** A TestFlight build
   requires separate owner authorization; when it is cut, run the
   device acceptance checklist (Item H) on it.
3. **Do not activate any held feature by merging.** Activation follows
   Item E per feature (owner authorization, external configuration,
   device evidence, or data, as listed).
4. **Resolve the Player Market recruiter-visibility blocker** (the
   `enforce_private_nonplayer_profiles` trigger) before Player Market
   activation; it does not block the merge.
5. **Update the session-MFA isolated test assertion** to the
   post-authorization grant set before the Player Market adapter is
   applied (the current assertion describes the pre-authorization
   still-held state).
