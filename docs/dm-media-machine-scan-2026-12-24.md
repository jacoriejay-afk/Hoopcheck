# DM media machine-moderation scanner — historical prototype (2026-12-24)

**Legacy prototype held.** The merged #1805 implementation does not satisfy private immutable-v2 Storage identity, approved local/full-policy classifier or audio requirements. This candidate disables its executable CLI (old enable flags cannot start it), leaves test-only injected helpers, and retires its legacy database claim/finish boundary. The following original design is retained solely as historical and regression evidence. See [immutable private-media boundary](dm-media-immutable-boundary-2026-12-24.md). Do not configure or call the public provider for private DM data. No production hold has been removed.

**Dec 25 reconciliation: #1818 added a legacy LOGIN role named `hoopcheck_dm_scan_login` for the retired machine moderator. It does not provide immutable-v2 object identity, an approved local classifier, or exact retention. Do not install/provision the legacy scanner login or enter either legacy DM_MEDIA_SCAN_DB_URL. This candidate refuses all URLs in the historical validator and its CLI remains held, even with the historical production enable flag. The instructions below are historical only and must not be executed. Existing merged migration bytes are preserved; if the legacy role is present later, review its exact state independently rather than rotate or reuse it.**

Worker: `scripts/run-dm-media-machine-scan.mjs`
Contract tests: `scripts/test-dm-media-machine-scan.mjs` (`npm run test:dm-media-scan`)
Migration contract it serves: `supabase/migrations/20261223120000_dm_media_transport.sql` §7
(`hoop_dm_private.claim_dm_media_scan` / `finish_dm_media_scan`, role
`hoopcheck_dm_machine_moderator`, singleton `hoop_dm_private.machine_config`).

## Why this exists

The DM media transport shipped the claim/finish moderation pair but no
scanner worker: every attachment stayed `moderation_state='pending'`, and
`public.hoop_dm_media_access` (plus the storage SELECT policy) requires
`'clean'`, so no DM photo, video or voice note could ever be delivered.
This worker is the missing scanner, built on the Story machine scanner's
proven pattern (`scripts/run-story-video-machine-scan.mjs`, PR #1774):
one explicit job per invocation, no scheduler, a direct-Postgres
machine-role transport, bounded typed downloads of the exact claimed
object, and a canonical evidence digest bound into the finish call.

## What it does, per invocation

`node scripts/run-dm-media-machine-scan.mjs <attachment_id>` — one
attachment, then it exits.

1. **Pre-claim gates (fail closed, nothing is claimed):** the enable flag
   `HOOPCHECK_DM_MEDIA_SCAN_ENABLED` must be exactly `true`; the target
   project must resolve under the pin (isolated by default; production
   only with `HOOPCHECK_DM_MEDIA_SCAN_PRODUCTION_APPROVED=true` and the
   exact approved production URL); `SUPABASE_SERVICE_ROLE_KEY`,
   `OPENAI_API_KEY` (present, ≤512 chars, no whitespace) and a pinned
   `HOOPCHECK_DM_MEDIA_SCAN_DB_URL` must all validate. A run that cannot
   classify never burns a claim (see the one-shot property below).
2. **Claim** under `SET LOCAL ROLE hoopcheck_dm_machine_moderator`
   (effective role read back before the call). Non-claimed states pass
   through untouched: `disabled` (machine_config off), `already_claimed`
   (a scan row already exists), `unavailable` (no pending attachment).
3. **Download** of the exact claimed paths from the private
   `hoop-dm-media` bucket via the authenticated storage endpoint with the
   target project's service-role key: bounded (100 MB, the bucket limit),
   content-type family checked against the claimed kind.
4. **Verify + classify** (see the decision matrix). The SHA-256 of the
   exact downloaded bytes is computed and bound into the evidence; a
   declared `size_bytes` that disagrees with the downloaded object
   finishes `held` (`size_mismatch`) — the worker never attests over
   bytes it did not classify.
5. **Finish** exactly once with `(attachment_id, scan_id,
   evidence_sha256, decision)` before the claim's five-minute expiry; an
   unconfirmed finish throws. If the window has already closed, the run
   reports `expired` and does not call finish (the contract would refuse
   it).

**One-shot property (contract-inherent, read before operating):**
`machine_scans` is keyed by `attachment_id` — an attachment can be
claimed exactly once, ever, and the claim window is five minutes. That is
why every credential is checked before claiming and why any post-claim
failure finishes `held` with the reason in evidence instead of abandoning
the claim: a `held` finish is the truthful terminal state
(`moderation_state='held'`, never accessible), while an abandoned claim
would strand the attachment in `pending` with no path forward either.
Re-scanning a held attachment is not possible under the current
migration contract; changing that is a migration decision, not a worker
setting.

## Decision matrix (what each media kind can truthfully earn)

Classification provider: **OpenAI `omni-moderation-latest`** — the house
provider already live for HoopFeed posts and comments — called directly
with bounded JPEG image payloads. The moderation endpoint is free; no
paid service is used anywhere in this worker.

| Kind | Clean requires | Rejected when | Held when |
|---|---|---|---|
| photo | original decodes (ffmpeg-verified) and classifies unflagged; the rendition, when present, also decodes and classifies unflagged (the access RPC returns both paths, so both are deliverable) | the provider flags the original or the rendition | decode failure, provider unavailable, size mismatch, object invalid |
| video | full decode verified; duration ≤ 300 s; frames sampled across the **full** duration (1 per 5 s, ≤ 60) all classify unflagged; **no audio track** | the provider flags any sampled frame | audio track present (`audio_not_classifiable`), decode/frame failure, provider unavailable, duration > 300 s, size mismatch |
| voice | — (never clean under the current contract) | — | always (`audio_not_classifiable`), after decode verification and acoustic signal measurement |

Sampling honesty: video frames are a sample, not every frame — the same
discipline the production Reel worker's Mux Robots path uses (5-second
sampling) — and the exact sampling parameters and per-frame results are
recorded in the evidence.

## The audio residue (precise)

`omni-moderation-latest` classifies text and images. It has no audio
input, and **no component in this repository transcribes or classifies
audio** (verified by full-repo search, Dec 24, 2026: no Whisper, no
transcription path in `lib/` or `scripts/`; the Story supplemental
review consumes transcripts produced by the Mux path for Mux-ingested
assets, which DM media is not). Therefore:

- **Voice notes can never finish `clean`** with this worker. They are
  decode-verified, measured (silence/loudness signals in evidence), and
  finished `held`.
- **Videos with an audio track** get their full visual classification
  (a flagged frame still earns `rejected`), then finish `held`.

Making either deliverable requires a future owner-approved
transcription/classification path (e.g. a transcript producer plus the
existing text classification), which is a separate build and, for any
paid provider, a separate spending decision. This worker does not invent
one. A rendition attached to a video or voice claim (no client produces
one today) likewise finishes `held` (`rendition_not_classifiable`).

## Evidence

The finish call carries only `evidence_sha256`: the SHA-256 of a
canonical JSON document recording the analyzer id, the model, the
attachment/scan ids, the claimed paths, the declared size/duration, the
SHA-256 and byte length of the exact downloaded bytes (and of the
rendition), the probe facts (duration, dimensions, audio presence,
container), the coverage block (provider, sampling, audio-classification
status, rendition coverage), every classified unit's input digest,
flagged bit and provider categories, the acoustic signals when measured,
and the decision + reason. Anyone with the document can recompute the
digest; the scan row binds it to the attachment permanently.

## Activation (separate, owner-named step — NOT done by this change)

This change is source + tests only. The scanner is inert until all of
the following happen, isolated first:

1. In the **isolated** project: set `hoop_dm_private.machine_config`
   `enabled = true` (the DM media flags themselves are already on in
   production; in isolated they follow the isolated acceptance posture).
2. Provide the worker's environment at run time (never in the repo):
   `HOOPCHECK_DM_MEDIA_SCAN_ENABLED=true`,
   `NEXT_PUBLIC_SUPABASE_URL` + `HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL`
   (isolated), `HOOPCHECK_DM_MEDIA_SCAN_DB_URL` (direct Postgres URL for
   `db.oibsppyngtbfaitlxlvl.supabase.co`), `SUPABASE_SERVICE_ROLE_KEY`
   (isolated project's key, storage reads), `OPENAI_API_KEY`.
3. Seed one attachment of each kind in isolated (photo, silent video,
   video with audio, voice) through the real send path; run the worker
   once per attachment; verify the `moderation_state` transitions match
   the decision matrix (clean / held / held / held) and that
   `hoop_dm_media_access` returns paths only for the clean one.
4. Production activation is a separate named owner go-ahead: same steps
   against the production project with
   `HOOPCHECK_DM_MEDIA_SCAN_PRODUCTION_APPROVED=true` and the production
   URL/keys. There is deliberately **no scheduler**: who runs the worker,
   on what trigger, is an operations decision that follows activation
   (the claim/finish contract is single-attachment by design, so any
   future driver must enumerate pending attachments and invoke once per
   attachment inside each claim window).

## CI note

The contract tests run locally and via `npm run test:dm-media-scan`.
Enumerating the test in a GitHub workflow (path triggers / a step) is a
one-line workflow follow-up in the same pattern as the other scanner
tests; workflow files cannot be written by the connector (403), so that
line is an owner web-session item if wanted. It gates nothing about the
worker's correctness evidence above.
