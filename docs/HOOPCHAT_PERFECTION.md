# HoopChat Perfection — Contracts, Configuration, and Acceptance

> Durable contract document for the HoopChat Perfection Script dated 2026-12-20
> (`hoopchat-perfection-script-2026-12-20.md`). This document records the push
> contract specification (script §7), the permission-model configuration
> (script §4), and the two-account device acceptance checklist (script §9).
> **It is documentation only. Nothing in this document activates anything.**

---

## 1. Status & Three States

The perfection work is the Dec-20 HoopChat perfection pass over HoopCheck's
private messaging surface: direct messages (DMs) and message requests —
inbox, conversation screen, media and voice, requests and the permission
model, realtime and reliability, and performance. Throughout this package,
every claim is reported in three separate states:

- **Source state** — the perfection implementation (backend and clients)
  exists as source on draft PR branches (backend:
  `feat/hoopchat-perfection-backend`, including migration
  `20261220090000`). Source existing is not activation and is not acceptance.
  The exact backend candidate `f7ef92c27a837a54a8db0ea4fa156a076c190d43`
  passed the hosted disposable DM-2 routing and privacy fixture (run
  50583932794), which now also checks default-off, RPC privileges, session/MFA
  and third-account denials. The mobile draft remains independently gated by
  its source CI and the combined signed-client acceptance below.
- **Activation state** — **OFF, unchanged by this package.** The DM-1 server
  switch is **OFF in production**. `NEXT_PUBLIC_HOOPCHECK_BASIC_DM_ENABLED`
  has not been set by us. Nothing in this package flips a switch, sets a
  flag, triggers a redeploy, registers a push device, or activates any
  feature.
- **Device acceptance** — **not performed.** The §9 checklist in section 4
  below is the gate. CI green is not acceptance; only the two-account device
  test is.

**Game chats are HELD.** Game chats and league lobbies (script §5, decision
LIVECHAT-1) are held by owner decision dated 2026-12-20 and are out of scope
for this package. Acceptance step 7, which depends on a shared game-chat
room, is deferred with the hold (see section 4). Where this document records
a game-chat rule (for example in the push contract), it is a specification
recorded for when the hold lifts — not work performed, not work authorized.

---

## 2. §7 Push Contract Spec

**Status: specify-only.** Push delivery is inactive at every layer today.
No devices are registered. Nothing in this section authorizes activation,
device registration, or setting any flag. This section is the contract an
implementation must satisfy when — and only when — the owner separately
authorizes push activation.

### Payload

- The push payload carries the **conversation ID and the message ID only**.
- **No message body, no preview text, and no sender name** appear in the
  payload for **any** message class.

### Notification display

- **Accepted conversations:** the notification may show the sender's display
  name plus generic text ("New message"), per platform norms. Body content
  may be shown only if the recipient's own privacy settings **and** the OS
  lock-screen settings allow it. When in doubt, no body.
- **Message requests:** notify as **"New message request"** — no sender
  name and no sender content — until the request is accepted. This is
  deliberately stricter than accepted conversations.

### Tap routing

- A tap on a message notification lands in the **exact conversation**,
  scrolled to the **first unread message** — never the home screen, never
  the inbox root.
- A tap on a request notification lands on the **Requests tray**.

### Muting and privacy classes

- Per-conversation mute (`participant_state.muted`) suppresses pushes for
  that conversation.
- Requests follow the recipient's who-can-message setting (§4): a sender
  class that would be **refused server-side never generates a push**.

### Game chats (HELD surface — spec recorded for when the hold lifts)

- Per-room mute is respected.
- The payload carries room/game IDs only.
- LIVE-2 applies to any score text: fixtures/finals language only; nothing
  is labelled LIVE without score data less than 5 minutes fresh.

### Badge

- The app badge equals the **server unread total for accepted conversations
  only**.
- Requests are counted separately in the Requests tray and are **never**
  counted in the badge.
- Badge, inbox total, and per-conversation counts must agree (script §6
  reconciliation). The badge never disagrees with the inbox.

### Prerequisites before ANY activation (all owner-gated, none done)

1. Registered devices exist — **zero today**.
2. Provider credentials in place (APNs/FCM via Expo).
3. A named owner authorization for push activation.

---

## 3. §4 Configuration — The Permission Model

The permission model is implemented in migration `20261220090000` on branch
`feat/hoopchat-perfection-backend`. Its defaults are configuration, not code:
they can change without a code change and without redeploying functions.

### 3.1 Role policy — `hoop_dm_private.role_policy`

A singleton configuration row. Columns and defaults:

| Column | Default | Meaning |
|---|---|---|
| `fan_to_player_requests_only` | `true` | Fan → Player first contacts always land in Requests. |
| `club_first_contacts_per_day` | `10` | Daily cap on club-initiated first contacts per club account. |
| `agent_scout_requires_verification` | `true` | Agent/scout accounts must be verified before initiating any first contact. |
| `player_mutual_direct` | `true` | Mutual player ↔ player first contacts go direct to the inbox. |
| `default_presence_visible` | `true` | Default for the per-user presence-visibility toggle. |
| `default_typing_visible` | `true` | Default for the per-user typing-visibility toggle. |
| `default_read_receipts` | `true` | Default for the per-user read-receipt toggle. |

**Changing a default** is a single SQL update against the singleton row —
no code change, no redeploy of functions:

```sql
UPDATE hoop_dm_private.role_policy
SET fan_to_player_requests_only = false;
```

(The table holds exactly one row, so the update targets that row.) Changes
take effect on the **next `hoop_dm_open` call**; no restart or redeploy is
required.

### 3.2 Role classification — `hoop_dm_private.role_class`

| Account type | Role class |
|---|---|
| player | `player` |
| fan | `fan` |
| manager | `club` |
| agent, scout | `agent_scout` |
| coach, and all other types | `other` |

> **Flagged for the owner:** `manager` is the codebase's club/team account
> type, and it is the type mapped to the `club` class. If the owner wants a
> different club mapping, it changes in exactly one function
> (`hoop_dm_private.role_class`).

### 3.3 Verification — `hoop_dm_private.is_verified`

- Players: verified via `player_verified`.
- Coaches: verified via `coach_verified`.
- All other account types: verified via
  `identity_verification_status = 'verified'`.

### 3.4 Routing summary

Routing restates the script §4 defaults. "Direct" means the first contact
lands in the inbox; "Requests" means it lands in the Requests tray;
"Refused" means the server rejects the first contact.

| Sender class | Recipient class | Mutual / privacy condition | Route |
|---|---|---|---|
| player | player | Mutual (follows either way or prior accepted conversation), `player_mutual_direct = true` | Direct |
| player | player | Non-mutual | Requests |
| fan | player | Any (mutual or not), `fan_to_player_requests_only = true` | **Requests — always** |
| club | player | First contact | Direct, badged as a club account end-to-end (inbox row, identity card, conversation header); club first contacts capped at `club_first_contacts_per_day` (default 10/day) |
| agent_scout | any | Unverified, `agent_scout_requires_verification = true` | **Refused** — an unverified agent/scout cannot initiate any first contact at all |
| agent_scout | player | Verified | Requests |
| other | any | Non-mutual | Requests |
| other | any | Mutual | Direct |
| any | any | No prior accepted conversation | Per the rows above |

Additional rules:

- First contact from a **non-mutual** account (no follow relationship either
  way and no prior accepted conversation) lands in Requests, never the
  inbox, except where a row above grants Direct.
- The recipient's per-user **who-can-message** setting (Everyone / People I
  follow / Verified only / No one) can only make routing **more
  restrictive** than the table above — never less.
- **"No one"** refuses **new** first contacts. Existing accepted
  conversations continue unless the user ends them.
- The request screen shows the sender's identity card (avatar, name, role,
  team if any, verification badge state) and the full first message, with
  Accept / Decline / Block in one row. Accept moves the conversation to the
  inbox with history preserved.

### 3.5 Per-user privacy — `hoop_dm_private.privacy_settings`

Four server-enforced controls per user:

1. **Who can message me:** Everyone / People I follow / Verified only /
   No one.
2. **Presence visibility** toggle (default from
   `role_policy.default_presence_visible`).
3. **Typing visibility** toggle (default from
   `role_policy.default_typing_visible`).
4. **Read-receipt visibility** toggle (default from
   `role_policy.default_read_receipts`).

Presence, typing, and read-receipt data is **withheld by the server** — the
`peer_state` RPC returns nothing for a peer whose toggle is off. A hidden
presence is unobservable via any client, not merely unrendered in the UI.

### 3.6 Premium boundary (audited 2026-12-20)

Free basic private messaging for all registered members is the floor, with
**no tier check anywhere** in DM-1. The **only** premium messaging benefits
in current `main` are:

1. **Initiating player contact requests** — `canUseAskPlayer` in
   `lib/membership-tier.ts`: (player | scout | agent) at Pro+ in the tier
   library. The live RLS form (migration `20261009124500`) requires Premium
   for scout/agent and Pro/Premium for players.
2. **Initiating fan connections** — `canConnectWithFans`: fans at Pro+.
3. **Live game chat** — `canUseLiveGameChat`: (player | fan) at Pro+, or
   admin. A **HELD** surface (see section 1).

The following **do not exist in code**. They are owner decisions,
unimplemented, and must not be shipped as invented entitlements:

- Priority request placement.
- Larger media for premium.
- Premium read receipts / typing indicators.
- Tier-gated group DMs.

Player upgrade options are never presented on another user type's account.

---

## 4. §9 Acceptance Checklist — The Two-Account Device Test

> **Preconditions.** DM-1 activation (Vercel flag + web redeploy + switch
> flip) is a **separate owner go-ahead** and is **not** part of this
> checklist. This checklist runs only in an environment the owner
> designates. **CI green is not acceptance.** Report every step in three
> states: **source / activation / device**.

**Accounts:** A — a player account; B — a fan account; a club account; a
second player account. Any seeded content uses the sample identities
**"Pro Hooper"** / **"Club Insider"** only — never the owner's name,
username, or email.

### Step 1 — Request flow

- **Setup:** A (player) and B (fan) on two real devices; no prior
  conversation or follow relationship between them.
- **Actions:** B sends A a first message.
- **Pass criteria:** The message lands in A's **Requests**, never the inbox;
  A's request screen shows B's identity card; no read state is visible
  to B.
- **Report:** source / activation / device.

### Step 2 — Decline silence

- **Setup:** Step 1's pending request from B in A's Requests tray.
- **Actions:** A declines the request.
- **Pass criteria:** B receives no notification and no state change; B's
  message still shows as sent, unanswered.
- **Report:** source / activation / device.

### Step 3 — Accept flow

- **Setup:** A and B as above, request declined or a fresh request pending.
- **Actions:** B messages again; A accepts.
- **Pass criteria:** The conversation moves to the inbox with full history
  preserved; both sides can now send freely.
- **Report:** source / activation / device.

### Step 4 — Cross-role badges & limits

- **Setup:** A club account and an unverified agent/scout account, in
  addition to A.
- **Actions:** The club account messages A; the unverified agent/scout
  account attempts a first contact with A.
- **Pass criteria:** The club conversation is badged as a club account in
  the inbox row, the request screen, and the conversation header. The
  unverified agent/scout **cannot send** — the agent side sees an
  owner-visible explanation and nothing is leaked to A.
- **Report:** source / activation / device.

### Step 5 — Privacy enforcement

- **Setup:** A, B, and a second player account; one player followed by A,
  one not.
- **Actions:** A sets "Who can message me: People I follow"; the
  non-followed player and the followed player each send a first contact.
  A then hides presence, typing, and read receipts; B views A from B's
  client and from a second client.
- **Pass criteria:** The non-followed player's first contact lands in
  Requests (or is refused per the setting's server rule); the followed
  player's arrives per the model. With A's toggles off, **no** presence,
  typing, or read-receipt data for A is observable on either client —
  verified against the second client, not just the UI.
- **Report:** source / activation / device.

### Step 6 — Offline ordering

- **Setup:** B in an accepted conversation with A.
- **Actions:** B goes offline and sends 5 messages in order; B reconnects;
  force a retry mid-reconnect.
- **Pass criteria:** All 5 messages arrive **once, in order, with no
  duplicates**; the forced retry still produces no duplicates (idempotent
  by client-generated ID).
- **Report:** source / activation / device.

### Step 6b — Block inside DMs (added; covers the DM side of step 7)

- **Setup:** A and B in an accepted DM conversation with message history.
- **Actions:** A blocks B; B attempts to send; A unblocks B; B attempts to
  send again before any re-acceptance.
- **Pass criteria:** After the block, messages are hidden **both ways** and
  neither side can send; B receives **no notification** of the block. After
  unblock, sending does **not** resume on the old conversation — the
  conversation has returned to `pending` and either party must re-accept
  before sending resumes (see section 5(c)).
- **Report:** source / activation / device.

### Step 7 — Block invisibility in a shared game-chat room — **DEFERRED**

Deferred with the game-chat hold (owner decision, 2026-12-20). The DM-side
block behaviour it would have exercised is covered by step 6b above. This
step runs only when the owner lifts the game-chat hold.

### Step 8 — Badge reconciliation

- **Setup:** Unread messages across 3 accepted conversations on A's
  account, visible on two devices.
- **Actions:** Compare the app badge, the inbox total, and the
  per-conversation counts on both devices; read a conversation on one
  device and let the other sync.
- **Pass criteria:** Badge, inbox total, and per-conversation counts agree
  **exactly** on both devices; reading on one device clears the other on
  sync.
- **Report:** source / activation / device.

### Step 9 — Media honesty

- **Setup:** A and B in an accepted conversation, in the designated
  environment with production media gates as they stand.
- **Current source limit:** DMs remain text-only; photo and voice transport
  are not implemented or accepted. Run the explanatory disabled-media check
  now; the positive photo, voice and resume checks stay pending until those
  transports exist with their privacy, moderation and deletion gates.
- **Actions (once implemented):** Attempt to send a media type that is not
  enabled; send an authorized photo and voice message; pause voice playback,
  leave the conversation, and return.
- **Pass criteria:** The composer states the not-enabled gate plainly at
  the point of use and that send path is visibly disabled with the
  explanation — no silent failure, hang, or vanished message. Photos and
  voice send normally. The paused voice message resumes at the same
  position.
- **Report:** source / activation / device.

### Step 10 — Themes & platforms

- **Setup:** The accounts and devices above, plus a mid-tier Android
  device.
- **Actions:** Repeat steps 1–3 in **Asphalt Standard** and **Light** (warm
  variant spot-checked). Run a conversation-screen pass on the mid-tier
  Android device (scroll budget, composer, voice playback).
- **Pass criteria:** Steps 1–3 behave identically in both themes; the
  Android pass meets the script §8 budgets (full-rate scrolling with
  ≤ 1% dropped frames on a fast fling through media-heavy history; composer
  typing never drops frames). Note: step 7 is deferred (see above), so it
  is not repeated here while the game-chat hold stands.
- **Report:** source / activation / device.

---

## 5. Design Notes & Tensions (recorded, not hidden)

**(a) DM-1's design record vs. this script.** DM-1's approved design record
(`docs/HOOPCHECK_DM_1.md`) deliberately shipped **text-only**, with **no
reactions, no typing indicators, and no offline queue**. The Dec-20
perfection script **supersedes** that record on those points: Check
reactions, privacy-gated typing indicators, and an ordered offline outbox.
The mobile draft has ordered in-memory sending and retry logic, not accepted
secure persistence across app termination or account switching. Plaintext
AsyncStorage message/cache writes were removed. Typing uses a private channel
in source; membership-scoped Realtime authorization and signed two-account
tests are still required. **Activation is still off** — superseding the
design record changes no production state.

**(b) Decline silence is server-side.** Declining a request writes only the
recipient's own `participant_state` and sends **no realtime signal** to the
sender. Silence is a server property, not a client display choice.

**(c) Post-unblock re-acceptance.** After an unblock, a formerly accepted
conversation returns to **`pending`**: either party must re-accept before
sending resumes (script §6). Unblocking does not silently restore send
access.

**(d) Isolated backend test is now wired into CI.** The backend draft
includes `.github/workflows/hoopchat-dm2-private-fixture.yml`, checking out
the exact pull-request head and running
`supabase/candidates/tests/dm2_hoopchat_requests_privacy_isolated.mjs`
using pinned disposable PGlite with read-only repository permissions. The
fixture passed on exact head `f7ef92c27a837a54a8db0ea4fa156a076c190d43`
(workflow run 50583932794). This does not verify hosted production schema,
Realtime broadcast membership, push delivery, the merged mobile/backend tree,
or device acceptance. Remain draft and default-off.

---

## Standing guardrails restated

- Fans never write reviews. Ratings are /5. Real counts only.
- Sample and test content uses "Pro Hooper" / "Club Insider" only.
- Orange `#FF5A1F` is the sole accent; the real HoopCheck logo is never
  redrawn.
- Held lines: no build, no OTA, no deployment, no store submission, no
  charges — and **no DM-1 activation and no push activation** — is
  authorized by this document.
