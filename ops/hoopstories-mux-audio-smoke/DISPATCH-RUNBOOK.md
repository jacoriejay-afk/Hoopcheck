# HoopStories Mux Audio Paid Test — Dispatch Runbook

Single owner-authorized synthetic test: ≤10 seconds of media, ≤$1 (100 US
cents, permit-enforced), Mux **Test** environment `imgi34` only.
Everything fail-closed: any mismatch at any step holds the run with no
spend or with the permit stopped, and nothing is ever replayed
automatically.

Values: `pin-staging.json` in this directory. Cleanup plan:
`cleanup-plan.md` (SHA-256 `698670db…3811`, pinned in both brokers).

## Phase 0 — one-time prerequisites (before any dispatch)

Owner (GitHub, repo Settings → Environments):
1. Create environment `hoopcheck-story-mux-paid-smoke`:
   required reviewer = yourself (exactly one), **admin bypass OFF**,
   deployment branch policy = custom, exactly one branch:
   `ops/hoopstories-mux-audio-test-20261222`.
2. In that environment set the three variables and four secrets listed in
   `pin-staging.json` (`github_environment_configuration`). Secrets come
   from the Mux **Test** environment only. Note the environment's numeric
   ID (shown in the environment URL / API) — it goes into the paid pin.
3. Create environment `hoopcheck-story-mux-cleanup-once` with the same
   reviewer and branch policy. No variables or secrets.
4. (Deployment step, isolated project only) Review and install
   `supabase/candidates/hoop_story_mux_audio_test_review_only.sql` into
   the isolated Supabase project `oibsppyngtbfaitlxlvl` — never production.
5. (Deployment step, isolated project only) Deploy the two Edge Functions
   from this directory with the env/secrets listed in `pin-staging.json`
   (`isolated_edge_functions`): `story-mux-audio-native-paid-once`
   (entry `paid-index.mjs`) and `story-mux-audio-native-cleanup-once`
   (entry `cleanup-index.mjs`). With the checked-in null pins both
   functions refuse to start; that is expected until Phase 1.

## Phase 1 — paid smoke run

1. Note the current HEAD sha of `ops/hoopstories-mux-audio-test-20261222`.
   Do not push anything to this branch between dispatch and approval —
   the pin binds the run to that exact sha.
2. Dispatch `.github/workflows/story-mux-audio-paid-smoke.yml`
   ("Story Mux audio protected paid Test") **on branch
   `ops/hoopstories-mux-audio-test-20261222`**, run attempt 1. The job
   parks at the `hoopcheck-story-mux-paid-smoke` environment gate.
3. Read the run ID from the run URL. Assemble the paid pin from
   `pin-staging.json`: `run` = that run ID, `sha` = the branch HEAD from
   step 1 (= the run's SHA), `environmentId` = the numeric ID from
   Phase 0, `expiresAt` = now + 1800 (epoch seconds). All other fields
   are already staged, including the fixture and the cleanup plan hash.
4. Write the assembled pin into `paid-pin.mjs` in the **deployment
   checkout** of this directory and redeploy
   `story-mux-audio-native-paid-once`. (The pin is a deployment artifact;
   the checked-in pin on the branch stays `null`.)
   Sanity check before deploying: constructing the broker with the pin
   must not throw (`validatePin`); the fixture must equal the manifest
   values in `pin-staging.json` field-for-field.
5. Approve the environment deployment in GitHub (your tap). The job runs:
   preflight verifies the Mux Test identity, signing key (RSA-2048) and
   empty Robots directives **before** any spend; the broker arms the
   one-use permit against the staged fixture claim, the adapter performs
   the single bounded test, and the permit is stopped. Expected console
   line: `Story synthetic signed candidate stopped; provider units=…;
   independent cleanup required.` with `publication_authorized: false`
   and `privacy_complete: false`.
6. Record the run ID, run URL, branch sha and the stopped permit ID for
   Phase 2. If the run holds or fails: do not re-dispatch. Reconcile the
   exact permit and provider history first (broker message: "no replay;
   reconcile exact permit and provider history").

## Phase 2 — cleanup run (separate dispatch, after Phase 1 completes)

Wait at least 90 seconds after the paid run completes (witness
settlement requirement).

1. Note the current HEAD sha of the ops branch (must be the same sha the
   paid run executed at — `original_sha`; if the branch moved, the
   witness holds the cleanup; reconcile before proceeding).
2. Dispatch `.github/workflows/story-mux-audio-cleanup-once.yml`
   ("Story Mux audio protected cleanup Test") on the same branch,
   attempt 1. The job parks at the `hoopcheck-story-mux-cleanup-once`
   gate.
3. Assemble the cleanup pin from `pin-staging.json`: `original_run` /
   `original_sha` / `original_environment_id` from Phase 1,
   `cleanup_run` = this dispatch's run ID, `cleanup_sha` = branch HEAD,
   `cleanup_environment_id` = the cleanup environment's numeric ID,
   `expires_ms` = now + 1,800,000 (epoch milliseconds). Write it into
   `cleanup-pin.mjs` in the deployment checkout and redeploy
   `story-mux-audio-native-cleanup-once`.
4. Approve the environment deployment (your tap). Expected console line:
   `Independent exact Story provider cleanup observed; Robots retention
   remains held.` The broker response state is
   `asset_absence_observed` or `upload_cancel_observed` with
   `independent_absence: true` and `privacy_complete: false` — Mux asset
   deletion does not erase Robots job data, and no receipt may claim
   otherwise.
5. A hold at any point means: no replay, reconcile the exact witness and
   provider history manually.

## Hard holds (unchanged by this runbook)

- HoopReels production processing/publishing stays DISABLED; this test
  touches only the Mux Test environment and the isolated Supabase project.
- Production Mux credentials are never entered anywhere in this flow.
- No second paid run is authorized by this runbook. A new run needs a new
  owner authorization, a new fixture claim, and new pins.
