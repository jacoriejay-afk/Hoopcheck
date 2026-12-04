# Build 20 — Device Acceptance Checklist (iPhone / TestFlight)

**For:** Jacorie — run on your iPhone against a TestFlight Build 20.
**Date:** 2026-12-04. **Branch:** `fix/consolidated-feature-acceptance-20261204`
(PR #1302).

**How to use this list.** Work top to bottom. Tick each box only when you
saw the stated result on the device. Two kinds of item:

- **[ACTIVE]** — verifies an active feature works.
- **[HOLD]** — verifies a held feature is still correctly closed (the app
  must *refuse* or *not offer* it). A HOLD item passes when the hold behaves
  as described, not when the feature works.

Do not use a hardcoded price anywhere: StoreKit prices must be the
localized price the App Store returns for your region. If a price looks
wrong (wrong currency, wrong amount, or a round number that looks typed in),
stop and report it.

---

## A. Install / update path

- [ ] **[ACTIVE]** Install the TestFlight Build 20 (or update from Build 19
  to Build 20) without an error; the app opens to the expected first screen.
- [ ] **[ACTIVE]** The app version shown in TestFlight / in-app settings is
  Build 20.
- [ ] **[ACTIVE]** After updating from Build 19, your existing sign-in and
  local data are still there (you are not signed out and your groups / feed
  are intact).

## B. Sign-in

- [ ] **[ACTIVE]** Sign in with your account (the method you normally use)
  and reach the home / feed screen.
- [ ] **[ACTIVE]** Sign out, then sign in again; it works the second time.
- [ ] **[HOLD]** Apple sign-in is offered only if it has been enabled for
  this build (`EXPO_PUBLIC_APPLE_SIGN_IN_ENABLED`). If it is not enabled,
  it must not appear as a working button.

## C. StoreKit localized prices, purchase, and restore

- [ ] **[ACTIVE]** Open the membership / upgrade screen. Every price shown
  is the **localized StoreKit price** for your region (correct currency and
  amount as returned by the App Store). No price is a hardcoded number.
- [ ] **[ACTIVE]** Start a purchase. The App Store sheet shows the same
  localized price you saw in the app. Complete the purchase (sandbox if
  this is a sandbox build).
- [ ] **[ACTIVE]** After purchase, your membership tier updates to the tier
  you bought (check the membership screen / the tier shown on a team page).
- [ ] **[ACTIVE]** Restore purchases: sign out (or reinstall), sign back in,
  tap Restore. Your purchased tier comes back without buying again.
- [ ] **[HOLD]** A tier you did not buy is not granted. In particular, a
  free account must not see pro/premium trust details or review-writing
  that require a higher tier.

## D. Report / Block

- [ ] **[ACTIVE]** On a post or a profile, open Report. Submit a report.
  It is accepted and you see a confirmation (the report goes to the
  `support_tickets` 'security' path).
- [ ] **[ACTIVE]** Block a user (from their profile or a post). Their posts
  stop appearing for you and they cannot see your content where the block
  applies.
- [ ] **[ACTIVE]** Unblock the same user. Their content appears again.
- [ ] **[ACTIVE]** A blocked user cannot message you / their messages are
  hidden, as the block requires.

## E. HoopFeed — post and comment

- [ ] **[ACTIVE]** Create a HoopFeed post (text). It appears in the feed.
- [ ] **[ACTIVE]** Comment on someone else's post. Your comment appears.
- [ ] **[ACTIVE]** As a fan, you can post and comment (HF-5: all roles
  post/comment).
- [ ] **[HOLD]** As a fan, you **cannot** write a team review. On a team
  page there is no working "Write a Review" button for a fan account, and
  if you try the review route directly it is refused (403). Only a verified
  professional player who played for that team can submit a team review.
- [ ] **[ACTIVE]** As a verified player, the "Write a Review" button appears
  on a team you played for (if your account qualifies).

## F. HoopChat — send and unread counts

- [ ] **[ACTIVE]** Send a HoopChat message to another user. It is delivered
  and appears in the conversation.
- [ ] **[ACTIVE]** Receive a message (from another account / device). The
  unread count on the chat list and on the conversation goes up by the
  number of unread messages.
- [ ] **[ACTIVE]** Open the conversation. The unread count clears to zero
  (read sync).
- [ ] **[HOLD]** Push delivery: a push notification is delivered only if
  push has been enabled for this build (Expo push credentials + the push
  flags). If push is not enabled, do not expect a push — note it as
  "push not enabled" rather than a failure. If push is enabled, the
  notification arrives and tapping it opens the right conversation.

## G. HoopGroups — polling refresh

- [ ] **[ACTIVE]** Open a HoopGroup channel. The posts load.
- [ ] **[ACTIVE]** From another account / device, post a new message in the
  same channel. Within ~25 seconds (the mobile poll interval) your first
  device shows the new post **without** you pulling to refresh and without
  realtime being enabled. (This is the polling fallback.)
- [ ] **[ACTIVE]** Pull to refresh in the channel. The feed re-reads and
  shows the latest posts.
- [ ] **[ACTIVE]** Background the app, then bring it back to the foreground.
  The channel re-loads (foreground resume).
- [ ] **[HOLD]** Realtime: a live socket update is expected only if
  `HOOPGROUPS_REALTIME_ENABLED` is `"true"` for this build **and** the
  publication has been applied. If either is not in place, the channel must
  still update by polling (the item above) — realtime being off is not a
  failure.
- [ ] **[ACTIVE]** In a private group you belong to, you can read and post.
  In a private group you do **not** belong to, you cannot read or post.

## H. Push notification delivery and tap routing

- [ ] **[HOLD]** Push is delivered only if the push configuration is in
  place (see §F). If it is not, skip this section and note "push not
  enabled".
- [ ] **[ACTIVE]** (If push is enabled.) Receive a push for a HoopChat
  message. Tap it: the app opens to that conversation.
- [ ] **[ACTIVE]** (If push is enabled.) Receive a push for a HoopGroups
  mention / post. Tap it: the app opens to that group / channel.
- [ ] **[ACTIVE]** (If push is enabled.) A push for something you have
  blocked or cannot see does not leak its content in the notification.

## I. Highlight Camera capture (held features noted)

- [ ] **[HOLD]** The Highlight Camera / native capture surface is offered
  only if `EXPO_PUBLIC_HOOPCHECK_NATIVE_CAMERA_ENABLED` is `"true"` for
  this build. If it is not enabled, the camera capture entry point must not
  appear as a working feature.
- [ ] **[ACTIVE]** (Only if the camera flag is on.) Open the Highlight
  Camera, capture a highlight, and confirm it is saved / queued as the app
  describes.
- [ ] **[HOLD]** HoopReels creation is off (`HOOPREELS_CREATE_ENABLED` is
  `false` in code). You must not be able to create / publish a Reel from
  the device. If a create entry point appears and works, report it.
- [ ] **[HOLD]** HoopReels catalog: approved Reels play only if the catalog
  and Mux pilot are configured. If they are not, the Reels surface must
  report "not available yet" (or equivalent) and must not play an
  unapproved / unsigned video.

## J. Career Passport — view and share

- [ ] **[ACTIVE]** Open your Career Passport. It loads and shows your
  career stops / teams.
- [ ] **[ACTIVE]** Share your Career Passport (the share action the app
  offers). The shared link / content opens and shows your passport.
- [ ] **[ACTIVE]** A Career Passport for a player you follow / a public
  profile loads; a private / not-yours passport does not leak data you
  should not see.

## K. Live Games — freshness labels

- [ ] **[ACTIVE]** Open Live Games. Games are listed with a freshness label
  (how recent the score / status is).
- [ ] **[ACTIVE]** A game that has just updated shows a fresh label; a game
  whose data is stale shows that it is stale (it does not present old data
  as live).
- [ ] **[HOLD]** Live sync depends on the API-Basketball credentials. If
  they are not configured, live data may be absent / stale — note that
  rather than treating it as a device failure.

## L. Account deletion path

- [ ] **[ACTIVE]** Open the account deletion path (settings). The screen
  explains the deletion (including the 30-day schedule) before you confirm.
- [ ] **[HOLD]** Do **not** complete a deletion on your real account. To
  verify the path without losing your account: confirm the explanation
  screen appears and the confirm step is clearly separate — then cancel
  out. (If you have a dedicated test account, you may complete the
  deletion on that account and confirm it enters the scheduled / frozen
  state.)
- [ ] **[ACTIVE]** (Test account only, if used.) After requesting deletion,
  the test account is frozen / cannot use the app as normal, as the
  deletion lifecycle requires.

## M. Holds still closed (summary check)

Tick each only if you confirmed the hold is still closed on this build.

- [ ] **[HOLD]** Player Market: the market is not reachable / not offered
  in the app (the HTTP route hard-holds; `MARKET_DATABASE_ACCEPTED` is
  `false`). You must not be able to discover, apply to, or draft a job.
- [ ] **[HOLD]** HoopGroups realtime: no live socket update unless the
  publication and the client flag are both in place (see §G).
- [ ] **[HOLD]** HoopReels creation: cannot create / publish a Reel (§I).
- [ ] **[HOLD]** Travel Mode manual entry: offered only if the Travel Mode
  acceptance opt-in is in place.
- [ ] **[HOLD]** Verification video / arena review: the admin review
  surfaces appear only if their flags are on.

---

## Reporting back

For each item you could not tick, write one line: the section letter, what
you saw, and what you expected. For a **[HOLD]** item that did not hold
(a feature that should be closed was open / working), report it as a
blocker — that is the most important finding this checklist can produce.
