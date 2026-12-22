# HoopStories Mux Audio Test — Cleanup Plan (pinned)

This document is the cleanup plan for the single owner-authorized synthetic
audio paid Test. Its SHA-256 (of the exact committed bytes of this file) is
the `cleanup_plan_sha256` carried by BOTH broker pins
(`paid-pin.mjs` and `cleanup-pin.mjs`). Any edit to this file changes the
hash and invalidates previously assembled pins. Do not edit after pinning.

## Scope — exactly one synthetic test asset

- Provider: Mux, environment `imgi34` ("HoopCheck Test", development type).
  Never the production Mux environment.
- Object: the single asset (or, if processing never started, the single
  direct upload) created by the one authorized paid smoke run of
  `.github/workflows/story-mux-audio-paid-smoke.yml` on branch
  `ops/hoopstories-mux-audio-test-20261222`, bound to the synthetic fixture
  job `6a2b35de-5e8a-495e-bf9f-d7c366661d24` and its stopped one-use permit.
- Budget ceiling for the whole exercise: 100 US cents, 1 asset,
  1 moderation job, 1 question job (enforced by the permit, not by trust).
- Nothing else may be deleted, cancelled, or modified under this plan.

## Sequence

1. The paid run must be COMPLETED and its permit durably STOPPED
   (broker state `stopped_signed_candidate`, `publication_authorized: false`,
   `privacy_complete: false`). No cleanup is possible or permitted before
   the stop is recorded.
2. A separate, single dispatch of
   `.github/workflows/story-mux-audio-cleanup-once.yml` on the same ops
   branch (run_attempt 1, owner actor only, protected environment
   `hoopcheck-story-mux-cleanup-once`) drives cleanup. No other trigger.
3. Before any provider mutation, the independent witness
   (`story-mux-cleanup-witness.mjs`) re-reads the stopped-permit candidate
   from the isolated database, re-verifies the original paid run through
   the GitHub API (completed, same run, same SHA, owner-approved
   environment), confirms settlement (stopped at least 90 seconds, original
   run completed at least 90 seconds ago), and records a witness
   authorization in the isolated database. Any mismatch holds the cleanup.
4. The executor (`story-mux-cleanup-broker.mjs`) performs exactly the
   action the stopped permit's stage dictates: `delete_asset` for a
   created asset, `cancel_upload` for an unprocessed upload — using the
   dedicated Mux CLEANUP token, under a one-use durable reservation.
5. An independent observer, using the separate READ-ONLY Mux token and
   GET requests only, must observe the same absence state the executor
   reported (`asset_absence_observed` or `upload_cancel_observed`).
   Executor self-report alone is never sufficient.
6. The cleanup broker returns the absence state with
   `independent_absence: true` and `privacy_complete: false`.

## Explicit non-goals and holds

- Mux Robots job data is NOT erased by asset deletion and is not touched
  by this plan. `privacy_complete` therefore remains `false` in every
  receipt. No receipt may claim otherwise.
- No replay: a failed, ambiguous, or expired cleanup is never retried
  automatically. Reconciliation is manual, against the exact witness and
  provider history.
- No production assets, no production environment, no other test assets,
  no database rows outside the cleanup authorization/witness records of
  the isolated project.
- Publication is never authorized by this plan or by the paid test.

## Pins bound to this plan

- Paid pin field: `cleanup_plan_sha256` = SHA-256 of this file.
- Cleanup pin fields: `cleanup_plan_sha256` (same value), plus
  `original_run` / `original_sha` / `original_environment_id` of the
  completed paid run and `cleanup_run` / `cleanup_sha` /
  `cleanup_environment_id` of the cleanup dispatch. The settlement hash
  computed by the witness covers this plan hash, the original-run record,
  the stopped-permit candidate, and the observed settlement.
