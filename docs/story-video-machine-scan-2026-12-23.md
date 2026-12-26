# HoopStories machine-moderation scanner + production video path (2026-12-23)

Implements the worker half of the automated-moderation lane created by
migration `20261222120400` (PR #1750, file #5), and the reviewed production
re-pin for the Story video workers that PR #1754's scheduler sheet
explicitly deferred ("Re-pinning is a separate reviewed change; do not edit
the pin here"). Nothing in this change activates anything: every gate
below ships off, and no database contract changes.

## The claim/finish contract (file #5, unchanged)

- `hoopcheck_story_inspection.claim_machine_story_scan(p_job)` — callable
  only with the database role `hoopcheck_story_machine_moderator` as the
  effective role; returns `disabled` while `machine_config.enabled` is
  false, `held` when a scan already exists for the job, `NULL` when the
  job is not claimable, else a `claimed` payload binding the job to the
  exact transcoded video/thumbnail (storage paths, object ids, versions,
  SHA-256 digests), the inspected audio fact, the duration, and a
  5-minute claim expiry. One scan per job, ever: a lost or expired scan
  stays held and is never retried automatically.
- `hoopcheck_story_inspection.finish_machine_story_scan(p_job, p_scan,
  p_fence, p_video_sha, p_thumbnail_sha, p_evidence_sha, p_visual,
  p_audio)` — same role gate; `p_visual ∈ {clear, flagged, incomplete}`,
  `p_audio ∈ {clear, flagged, incomplete, no_audio}` and `no_audio` must
  match the inspected audio fact exactly. Decision mapping in the
  database: any `flagged` → `flagged`; visual `clear` + audio
  `clear`/`no_audio` → `clean_candidate`; anything else → `held`.
  `clean_candidate` is not approval and the worker cannot publish:
  publication (file #8) still requires the review-lifecycle record.

## What the scanner does (`scripts/run-story-video-machine-scan.mjs`)

One explicit operation — `node scripts/run-story-video-machine-scan.mjs
<job-uuid>` — no scheduler, no loop, one job per invocation, mirroring
the inspection/transcode workers and the Reels production worker.

1. **Claim** over a direct Postgres connection pinned exactly like the
   reviewed ops broker (`ops/hoopstories-mux-smoke/paid-index.mjs`):
   host `db.<target-ref>.supabase.co`, user `hoopcheck_story_scan_login`
   (the restricted scanner login, migration 20261225090000), database
   `postgres`, TLS verify-full; each claim/finish runs in its own
   transaction under `SET LOCAL ROLE hoopcheck_story_machine_moderator`
   with the effective role read back before the call. (PostgREST cannot
   serve this contract: EXECUTE is granted to the machine role only, and
   the functions test `current_setting('role')`.)
2. **Download** the claim's exact `story-processed/…/video.mp4` and
   `thumbnail.jpg` from the private `hoopfeed-private-videos` bucket via
   the service-role Storage API, with the same bounded, typed,
   length-checked reads as the transcode worker's output verification.
3. **Verify** both SHA-256 digests against the claim. A mismatch aborts
   WITHOUT a finish call — the worker never attests evidence over bytes
   it did not receive.
4. **Analyze locally** (real signal processing, no external provider):
   full re-inspection via the existing `inspectVideoBytes` (probe +
   complete decode, digest/audio/duration cross-checked against the
   claim), frame extraction at the supplemental library's contract
   density (4 fps, full duration, exact frame count enforced, via
   `lib/hoopfeed/story-supplemental-review.mjs`), black-segment and
   freeze-segment measurement (`blackdetect`/`freezedetect`), and, when
   the claim carries audio, silence and loudness measurement
   (`silencedetect`/`volumedetect`).
5. **Evidence**: a canonical JSON document (analyzer id, job/scan/fence,
   all bound digests and versions, the signal record, and an explicit
   coverage statement) whose SHA-256 is the `evidence_sha256` the finish
   function binds to the scan row.
6. **Finish** under the machine role before the claim expires, with the
   verdicts below. An unfinished or unconfirmed finish is an error, never
   retried inside the invocation.

### Verdict policy — the honesty boundary

Local signals are technical evidence, not policy-coverage classification.
The repository's own libraries say so: frame review calls its signals
"bounded advisory signals, not … verdicts", and the supplemental review
never returns `clear` ("Never return SQL clean_candidate or visual/audio
clear"). File #5's finish function reserves `clean_candidate` for a
provider adapter that "must validate all configured policy coverage".
No component in this repository produces that coverage locally, and this
change adds no paid external API. Therefore the scanner:

- finishes visual `incomplete` on every completed local scan;
- finishes audio `incomplete` when audio exists, and `no_audio` when the
  claim's inspected audio fact is false — the one verdict local
  verification can honestly produce, and the one the finish function
  itself cross-checks;
- never asserts `flagged` locally (no local signal is a policy verdict).

The database therefore records `held`, with the complete local signal
record bound into the evidence digest for the review lifecycle. The
machine lane is fully operational end to end; the single missing input
for `clean_candidate` is a full-policy-coverage classification verdict,
whose designed source is the supplemental provider path (file #6
permits) — a provider integration that needs its own authorization and
is deliberately not improvised here.

## Production video path (`resolveStoryWorkerTarget`)

The inspection and transcode workers previously accepted only the
isolated origin. They now share one resolver in
`scripts/run-story-video-inspection.mjs`, also used by the scanner:

- **Isolated (default, unchanged behavior):** origin equals
  `HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL` exactly and names the
  isolated ref `oibsppyngtbfaitlxlvl`.
- **Production (new, gated):** `HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED`
  is exactly `true`, origin equals
  `HOOPCHECK_APPROVED_PRODUCTION_MEDIA_PROJECT_URL` exactly, and the URL
  names the production ref `ucbdceaieyenljcwlhnj`. The approval flag
  alone, or the origin alone, selects nothing.

PR #1754's workflow asserts the isolated pin in both its steps whatever
target is selected, so even with this re-pin merged, a production tick
through that workflow still fails closed until the workflow itself is
revised in a separate reviewed change. This PR does not edit any
workflow file.

## Gates and environment (all default off / unset)

| Layer | Name | Effect |
| --- | --- | --- |
| Worker enable | `HOOPCHECK_STORY_MACHINE_SCAN_ENABLED` | must be exactly `true` or the scanner exits as a no-op |
| Worker enable | `HOOPCHECK_VIDEO_STORY_INSPECTION_ENABLED`, `HOOPCHECK_VIDEO_TRANSCODE_ENABLED` | unchanged, exactly `true` |
| Target | `NEXT_PUBLIC_SUPABASE_URL` + approved URL variables above | selects the pinned project per the resolver |
| Production mode | `HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED` | exactly `true`, production ticks only |
| Scanner DB | `HOOPCHECK_STORY_MACHINE_SCAN_DB_URL` | direct Postgres URL for the target project; host-pinned and validated before connecting |
| Storage | `SUPABASE_SERVICE_ROLE_KEY` | service-role key **of the same target project** |
| Database | `hoopcheck_story_inspection.machine_config.enabled` | ships false; claim returns `disabled` while false |
| Database | inspection/transcode/review/publication config singletons | unchanged, ship false |

## Activation sequence (not performed by this PR)

1. Isolated: set the scanner environment for the isolated project,
   enable `machine_config` in the isolated project only, run one scan
   against a known isolated job end to end, and read back the
   `machine_scans` row (decision `held`, evidence digest present).
2. Production: only under a separate production authorization — install
   the chain in production (it is not installed there today), set the
   production environment with the production service-role key and DB
   URL, set `HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED=true`, enable
   the production config singletons in order (inspection → transcode →
   machine → review → publication), and revise the scheduler workflow
   to pass the production pin (separate reviewed workflow change).

## Owner web-session items (workflow files cannot be written by the connector)

- `.github/workflows/story-video-inspection.yml`: add
  `scripts/run-story-video-machine-scan.mjs` and
  `scripts/test-story-video-machine-scan.mjs` to the `paths:` list, and
  append `scripts/test-story-video-machine-scan.mjs` to the
  "Decode locally generated video and verify worker contract" step's
  `node --test` line. Until then the scanner test runs standalone:
  `node --test scripts/test-story-video-machine-scan.mjs` (9 tests,
  including real ffmpeg analysis of generated clips).
- PR #1754 remains the scheduler for inspection/transcode; a scanner
  step joins it only through the same owner-landed workflow route.

## Dependency note

`postgres@3.4.7` is added to `package.json`/`package-lock.json` — the
same driver and version the reviewed ops broker uses via
`npm:postgres@3.4.7` — because the machine-role contract is only
reachable over direct Postgres. It is imported lazily inside the
scanner's transport, so no other surface loads it. `npm ci --dry-run`
verifies the lockfile stays in sync.
