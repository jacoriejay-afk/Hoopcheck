# HoopStories Supplemental Clear Adapter — Dec 24, 2026

Owner authorization: Dec 24, 2026 CLOSE-ALL-BLOCKERS directive, item 1
("Complete the Stories clear-adapter using the existing OpenAI
integration within confirmed $0 limits"). Design evidence: the Dec 23
WS29 provider audit (`story-moderation-provider-audit-2026-12-23.md` in
the workspace record). This document is the policy/coverage record for
the one deliberate verdict-cap change the audit identified.

## What was built

| Piece | File |
|---|---|
| Full-coverage review + finish decision | `lib/hoopfeed/story-supplemental-clear-adapter.mjs` |
| Clear-capable broker (wraps the capped native broker, adds exactly one method) | `lib/hoopfeed/story-supplemental-clear-broker.mjs` |
| Worker composition (mirrors the capped composition) | `lib/hoopfeed/story-supplemental-clear-worker.mjs` |
| Ops runner (one job per invocation, no scheduler) | `scripts/run-story-supplemental-clear-scan.mjs` |
| Contract tests (11) | `scripts/test-story-supplemental-clear-adapter.mjs` (also `npm run test:story-clear-adapter`; wired into the `build` chain) |

Nothing else changed. The capped modules
(`story-supplemental-worker.mjs`, `story-supplemental-review.mjs`,
`story-supplemental-native-broker.mjs`) are byte-identical to before:
their finish path still cannot emit `clear`, and the local ffmpeg
scanner (`scripts/run-story-video-machine-scan.mjs`) keeps its
held-by-design verdict policy. The adapter is the supplemental seam's
finish, not a bypass of either.

## Coverage definition — the only set on which `clear` may be asserted

Provider: **OpenAI `omni-moderation-latest`** — the house provider,
already used in production for HoopFeed/fan-feed/comment moderation.
The moderation endpoint is free to use; **cost is $0** and no other
provider is contacted. Every provider call goes through the existing
supplemental reviewer, so it is reserved and settled inside the scan's
supplemental permit (max 481 requests) with a SHA-256 receipt, exactly
as the capped seam already enforced.

A verdict may finish `clear` only when ALL of the following hold for
the exact claimed bytes (digests re-verified before any provider call):

- **Visual coverage complete:** frames extracted at the seam's fixed
  density (4 fps over the full inspected duration, exact expected
  count `ceil(duration_ms × 4 / 1000)`, 1–240 frames, each a valid
  bounded JPEG) **plus** the exact claimed thumbnail — every input
  classified `no_signal`.
- **Audio coverage complete:** either the inspected media has no audio
  track (audio axis = the verified fact `no_audio`), or a complete
  transcript exists — verified state, segments contiguous from 0 to
  the exact duration, every segment language-supported — and **every**
  segment is classified `no_signal` (audio axis = `clear`).
- The canonical evidence digest binds claim identity, exact byte
  digests and versions, the coverage counts, and every per-input
  provider signal.

Everything else fails closed, exactly as today:

- Any provider flag → the **flagged** lane (through the pre-existing
  capped finish).
- Incomplete coverage, a missing or partial transcript for
  audio-bearing media, a provider error or uncertain reply, a digest
  mismatch, or a stale claim → **held** (`incomplete`; a no-audio claim
  finishes its audio axis as `no_audio`, the verified fact, matching
  the capped worker's normalization). A coverage failure that occurs
  before any provider proof exists produces no evidence digest and —
  as in the capped composition — no finish call at all; the claim is
  left to expire on the held side.
- Speech transcript is not acoustic moderation: non-speech audio is
  never cleared beyond what its transcript covers, and an
  audio-bearing Story with no complete transcript can never clear
  through this adapter.

A `clear` finish maps to the database's `clean_candidate`. It is NOT
approval and NOT publication: the review lifecycle (file #8) remains
the publisher, unchanged.

## Structural guards

- `decideStoryClearFinish` is the only route from a review verdict to
  a clear finish; it re-validates the coverage object (provider pin,
  frame counts, thumbnail flag, transcript completeness/counts)
  independently of the review that produced it.
- `finishMachineScanClear` on the clear broker accepts only
  `visual='clear'` with audio `clear`/`no_audio`, bound to the exact
  permit/job/scan identity, over the machine-moderator role channel,
  using the same `finish_machine_story_scan` SQL as the capped broker.
- The worker mirrors the capped composition's discipline: durable
  begin compare-and-set, stop before finish, an unconfirmed finish
  acknowledgement is never retried, no provider calls after stop.

## Runner posture

`scripts/run-story-supplemental-clear-scan.mjs` is gated by
`HOOPCHECK_STORY_CLEAR_SCAN_ENABLED=true` (default off), resolves its
target through the shared `resolveStoryWorkerTarget` pin (isolated by
default; production only with the exact production approval flag and
URL), and takes one explicit job id + permit id per invocation. Its
`readTranscript` currently returns null — no production transcript
source for Story media exists in the repository (the Mux
generated-caption leg serves Mux-ingested assets only) — so until a
transcript source is wired at activation time, audio-bearing Stories
are held by the adapter and only silent Stories can clear. That is the
fail-closed posture the authorization requires, not a gap in the
adapter: the clear path for audio-bearing media is proven by contract
test with a complete transcript supplied.

Activation is a separate, named step (isolated first) and is NOT
performed by this change: see
`~/workspace/hoopcheck/story-clear-adapter-activation-2026-12-24.md`.
