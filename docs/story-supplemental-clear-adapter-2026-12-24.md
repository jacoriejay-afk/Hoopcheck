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

## Corrected admission/claim ordering (review-only candidate)

The original #1806 runner consumed a fresh one-shot scan before it could have a permit bound to the database-generated scan ID, and passed `expires_at` into native broker identity while the worker omitted it. The corrected runner never claims: it reads only a current independently issued permit and exact existing scan through one executor-only reviewed SQL function, rechecking the original live permit/currentness contracts and exact source/output identity. It accepts the actual permit expiry and max_requests, not locally fabricated approval. Expiry stays in the separate role-channel pin and approval, not the broker identity. Missing/wrong/expired/started/stopped/insufficient permit, audio-bearing claim (no actual transcript source), or mismatched output holds before begin or external I/O. A racing duplicate with failed or unknown begin cannot stop another worker's owned permit; only affirmatively admitted work stops. No automatic replay.

Current production supplemental config is false and jobs/scans/permits/requests are all zero (read-only live check). Do not enable any live gate. This review-only SQL candidate creates no issuer or new broad privileges; the isolated-only runner cannot issue permits or claim scans. The corrected review-only shared budget wrapper must be installed after the technical budget candidate: the role-bound begin admits one current silent permit and conservatively reserves its complete 51 MiB Storage read envelope in the same monthly egress ledger as inspection/transcode, in one transaction. An expired/insufficient/default-dark allowance or rejected/racing begin cannot consume the permit or increase the reservation. No refund on lost acknowledgement. An active old attempt blocks installation; direct legacy executor begin is revoked, and the corrected runner has no fallback. No extra stored output is allocated. This local app ceiling is NOT provider or organization invoice control: production clear runner remains hard-held pending authoritative org-wide free allowance, actual bounded provider-policy/consent and signed isolated evidence. Audio-bearing clear still requires a genuine complete approved transcript/acoustic policy and is not claimed operational. A provider clear result is a clean_candidate, never review approval or publication.

### Exact future issuer order (operator, not runner)

An actual eligible isolated Story, exact approved source and output IDs/versions/digests, genuine owner/provider consent, approved provider within $0 limits and sufficient egress are prerequisites. Only a separately authorized trusted operator using the existing direct PostgreSQL role channels may prepare one real permit. In a single transaction on the **isolated** project, after validating the exact target and current approved output, enter the existing machine-moderator role and call the existing `claim_machine_story_scan(job)`. Read back its real generated `scan_id` and full exact claim; if unavailable, mismatched or audio-bearing, roll back. Return to the privileged issuer (not service_role, executor or runner), insert the existing supplemental_permits row with a generated permit UUID, exact returned scan/job/video SHA, cap within actual approved coverage, expiry no later than returned scan expiry and enabled true. Commit claim and permit together or roll both back; never guess a scan id, mint a permit in the runner, or reissue an ambiguous one-shot claim. Pass only resulting job+permit IDs to the protected isolated runner. If the trusted issuer transaction is unavailable, keep this path held rather than widening DB grants. No actual permit was issued here.

Verification: disposable PGlite using the exact committed machine claim/finish and supplemental permit/check/begin/reserve/settle/stop functions plus exact technical/output functions. Real native clear broker and real worker used (only in-memory synthetic classifier response and fixture bytes). Missing/foreign permit no claim, atomic issuer rollback, exact issued scan recovery, expiry split, duplicate CAS denial without stopping active owner, shared-budget denial and exact one-use charge (51 MiB), direct legacy/service-role denial, completed five actual fixture reservation receipts → stopped clean_candidate, replay denied. No live calls, public approval/publication or media. Source test `story_supplemental_clear_existing_claim_isolated.mjs` lives in the private candidate tests and is run only with disposable PGlite.

## Dedicated clear execution boundary (Dec 25, review only)

The existing direct Postgres clear runner required a `postgres` DSN, while
the machine role includes both legacy claim and finish and the old
supplemental executor can reserve captions. A JavaScript statement allowlist
cannot constrain a broad or compromised database credential.

After the two existing review-only candidates above, the new
`story_clear_dedicated_role_review_only.sql` candidate verifies exact
function-body hashes, ownership, search paths and ACLs before creating one
separate NOLOGIN/NOINHERIT Story clear role. The only executable aliases are
exact current admission, one-use budgeted begin, currentness, image-only
reserve/settle, exact started-permit stop and stopped-permit receipt-bound
finish. No table privileges, legacy claim/caption/finish or direct internal
begin; no broad membership or LOGIN role is created. Earlier clear-only
admission/budget aliases are revoked from their old role, not re-exposed.

Finish retains exact current job/output/version checks and one-use update,
additionally requiring the exact enabled, started, stopped, unexpired
silent permit, matching job/scan/source/video identity, and actual reserved
receipt rows. A clear requires the settled image-only no-signal count within
the inspected-duration tolerance; a flagged finish needs an actual review
receipt. These are additional fences, **not** authentic provider evidence
or publication authorization. A compromised operator could still fabricate
unsigned provider responses; genuine reviewed provider-policy/consent and
receipt authenticity remain separate hard gates.

The native broker's former logical SQL selectors are translated by the
isolated runner to these exact aliases only. Every physical transaction
verifies the dedicated login has exactly one non-inherited, non-admin SET
membership in the separate role, no privileged role attributes or legacy
direct privileges, then checks the actual SET LOCAL ROLE result. A postgres
DSN is rejected. No LOGIN, password, role grant, secret or live connection
was made. The isolated Supabase Connect dashboard confirms the free IPv4 shared
session pooler `aws-1-ap-northeast-2.pooler.supabase.com:5432` for exactly
`oibsppyngtbfaitlxlvl`. The dedicated routing username is
`hoopcheck_story_clear_scan_login.oibsppyngtbfaitlxlvl`. PostgreSQL still
must independently report the bare dedicated login. The runner uses the
official Supabase Root 2021 CA and explicit TLS hostname/chain verification,
rejecting unqualified users, dashboard cluster mismatch, alternate ports,
transaction mode, URL TLS options, direct hosts and any production route.
No broad postgres credentials, paid IPv4 routing or secret exposure.
See [Supabase connection guidance](https://supabase.com/docs/guides/database/connecting-to-postgres)
and [TLS guidance](https://supabase.com/docs/guides/database/psql).
The reviewed public CA is available at
https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt.
Its SHA256 certificate fingerprint is `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`.
Actual provisioned role and live TLS/read-only login acceptance remain
prerequisites; no login has been created. Production has a distinct
pooler but remains unconditionally refused and needs a separate reviewed
least-privilege production role and policy. The four unprotected scanner
environments must not receive these credentials.

The disconnected PG17 fixture
`supabase/candidates/tests/story_clear_role_isolated.mjs` tested actual DB
ACL/role denial (including disposable login against every old role),
missing/wrong permit, restricted internal begin, one-use 51 MiB egress
charge, partial-receipt/unstopped/foreign-source denial, rollback, then
the real clear broker + worker with five in-memory fixture image receipts
through the new isolated aliases, stopped clean_candidate and replay
denial. No real media, provider call, deployment, login or spend occurred.
Production and all activation switches remain held.

## Exact-main reconciliation (Dec 25; source review only)

Main #1818 adds a different ordinary scanner login and direct DB endpoint.
Do not give that three-role credential to this clear environment or apply that
combined migration as a substitute for the dedicated clear role. This source
preserves the ordinary scanner’s separate restricted validator while retaining the reviewed diagnostic-only production hold and decoder boundary, and pins the isolated clear workflow
to the exact dedicated login/session pooler and existing approved restricted
SQL bodies. The ordinary machine scanner does not receive this credential.
The three SQL bodies were already installed atomically in HoopCheck Test with
all six processing switches, the budget and every permit dark; no LOGIN or
password was created. The SQL remains review-only source and must not be
re-applied there or applied to production. No worker activation is authorized.

The new isolated dispatch guard is default off. Any future protected workflow
run needs an explicit separate owner authorization, exact restricted TLS
credential and existing approved silent claim/permit/budget; no random or
production dispatch. The worker still cannot issue claims, permits, provider
policy consent, authenticated provider evidence or publication. Previously reviewed inspection/transcode scheduler source and budget/evidence candidates remain in this draft. Their production installation, runtime activation and provider/owner evidence remain distinct and held.
