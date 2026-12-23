# HoopStories automatic expired-Story media cleanup — design, residue map, install

Owner directive Dec 23, 2026: "Complete automatic expired Story media cleanup."
Story visibility expiry (24h) was already enforced at read time everywhere;
no schedulable job physically deleted the expired media. This package adds
that job in the established claim/finish style. It does not touch the closed
#1736 exact one-shot cleanup, HoopReels, HoopChat, or any client surface.

## Pieces

- Candidate (review record): `supabase/candidates/hoop_story_expired_media_cleanup_review_only.sql`
- Migration (verbatim promotion): `supabase/migrations/20261223120200_hoop_story_expired_media_cleanup.sql`
- Worker core: `lib/server/story-expiry-cleanup-core.mjs`
- Worker provider: `lib/server/story-expiry-cleanup-provider.mjs`
- Runner: `scripts/run-story-expiry-cleanup-worker.mjs`
- Tests: `scripts/test-story-expiry-cleanup.mjs` (PGlite rehearsal of the SQL),
  `scripts/test-story-expiry-cleanup-worker.mjs` (worker contract tests)

## Residue map — what expired Stories leave behind, and who owns it

Bucket `hoopfeed-private-videos` (video Stories):

| Residue | Referenced by | Owner |
| --- | --- | --- |
| `story-quarantine/<owner>/<job>.<ext>` (uploaded source) | `public.hoop_story_video_jobs.object_path`, pinned by `inspected_object`/`inspected_version` | **this job**, once the publication is expired past grace |
| `story-processed/<owner>/<job>/<fence>/video.mp4` + `thumbnail.jpg` (current transcode fence) | `hoopcheck_story_inspection.transcodes` (video_id/version, thumbnail_id/version) | **this job** |
| `story-processed/<owner>/<job>/<stale-fence>/…` (superseded transcode attempts) | no row — only the job-scoped path prefix | **this job** (claim enumerates the whole job prefix; any object outside the exact grammar makes the unit skip, fail-closed) |
| Source/outputs of jobs never published (rejected/abandoned pipeline jobs) | jobs/transcodes rows | the generic Story video cleanup tick design (`lib/server/story-video-cleanup.ts`), NOT this contract — no Story ever existed |
| Mux Test-environment artifacts | supplemental/Mux candidates | separate Test-only contracts; untouched |

Bucket `hoopfeed-private-images` (photo Stories):

| Residue | Referenced by | Owner |
| --- | --- | --- |
| `<author>/<uuid>.jpg` named by an expired Story row (`image_url`, `image_urls=[ref]`) | that expired `feed_posts` row only | **this job**, strictly reference-driven from the expired row |
| `<owner>/<uuid>.jpg` named by permanent feed posts | live `feed_posts` rows | never this job — the bucket and path grammar are shared with permanent photos, so selection is never by prefix; a live reference holds the unit |
| Photo object whose Story row the author already deleted | no surviving row | no path owns it today (known adjacent gap, deliberately out of scope: this contract is reference-driven from surviving rows only) |

Other paths keep their ownership: account erasure owns ALL media of an
owner with an active deletion request (this contract never claims such
units — `erasure_active` mirrors the Feed withdrawal journal); the Feed
withdrawal journal owns withdrawn discussion/news media; the #1736 exact
reservation is closed and unreferenced.

Rows are never deleted: `feed_posts`, `publications`, `transcodes` and
`jobs` rows remain as the audit trail. Only Storage objects are removed.

## Grace window

Eligibility = the Story's own `expires_at` **+ 3 hours**. Basis: the
codebase's established physical-deletion grace — the Feed media
withdrawal journal's `not_before >= captured_at + interval '3 hours'`
(CHECK constraint and both capture paths). Signed Story playback URLs
are capped at 60 seconds (`expiringFeedMediaTtl`), so no live URL can
outlive the grace. The worker core independently re-checks
`notBefore >= storyExpiresAt + 3h` and `now >= notBefore`.

## Contract summary

Schema `hoopcheck_story_expiry_cleanup`: a `config` singleton
(`worker_enabled`, ships **false**) and an `objects` journal (one row per
Story unit: `video:<job_id>` / `photo:<post_id>`), with the exact object
set (path + storage id + version) enumerated at claim time.

Service-role-only RPCs (story-chain role gate), all re-verifying scope
(grace lapsed, no live reference, no competing erasure) at every step:

- `expired_story_media_cleanup_claim()` — re-presents expired-lease rows
  first (an `issued` row can only settle against proven absence, never
  re-delete), then the oldest eligible video publication, then photo
  Story. Ambiguous enumerations (duplicate/drifted/archived objects, or
  processed-prefix objects outside the fence grammar) are skipped.
  Lease 5 minutes (Feed journal / inspection precedent); advisory locks
  share the erasure owner lock (seed 17001) plus a unit lock (18931).
- `expired_story_media_cleanup_check(unit, fence)` — `{ok, catalogState}`
  with catalogState `absent` / `present` / `unknown` for the exact set.
- `expired_story_media_cleanup_issue(unit, fence)` — `claimed → issued`,
  only from catalog `present`. The worker deletes only after this.
- `expired_story_media_cleanup_settle(unit, fence, receipt)` — only when
  the database itself sees the exact set absent; stores the worker's
  `media_verified` absence receipt on the journal row. One-shot.

Units that fail scope at claim (e.g. a live reference appeared) are
journaled `held` for human review — never deleted, never silently dropped.

## Scheduler workflow (owner web-session delivery)

Workflow files cannot be written through the GitHub connector (403);
add `.github/workflows/story-expiry-cleanup-worker.yml` via the GitHub
web session with exactly this content (modeled on
`feed-media-cleanup-worker.yml`), after the isolated acceptance below:

```yaml
name: Reviewed expired Story media cleanup worker
on:
  workflow_dispatch:
    inputs:
      target:
        description: Reviewed Story expiry cleanup environment
        type: choice
        required: true
        default: isolated
        options:
          - isolated
          - production
  schedule:
    - cron: '37 * * * *'
permissions:
  contents: read
concurrency:
  group: story-expiry-cleanup-${{ inputs.target == 'isolated' && 'isolated' || 'production' }}
  cancel-in-progress: false
jobs:
  cleanup:
    if: >-
      github.ref == 'refs/heads/main' &&
      ((github.event_name == 'workflow_dispatch' && inputs.target == 'isolated' &&
        vars.HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF == 'oibsppyngtbfaitlxlvl' &&
        vars.HOOPCHECK_STORY_EXPIRY_CLEANUP_ISOLATED_RUN_ENABLED == 'true') ||
       ((github.event_name == 'schedule' ||
         (github.event_name == 'workflow_dispatch' && inputs.target == 'production')) &&
         vars.HOOPCHECK_STORY_EXPIRY_CLEANUP_PRODUCTION_RUN_ENABLED == 'true'))
    runs-on: ubuntu-latest
    timeout-minutes: 6
    environment: ${{ inputs.target == 'isolated' && 'hoopcheck-privacy-isolated' || 'hoopcheck-privacy-production' }}
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.sha }}
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - name: Install pinned runtime dependencies
        run: npm ci --ignore-scripts --omit=dev
      - name: Run reviewed expired Story media cleanup
        env:
          HOOPCHECK_STORY_EXPIRY_CLEANUP_ACCEPTED: 'true'
          HOOPCHECK_STORY_EXPIRY_CLEANUP_PROJECT_URL: ${{ inputs.target == 'isolated' && 'https://oibsppyngtbfaitlxlvl.supabase.co' || 'https://ucbdceaieyenljcwlhnj.supabase.co' }}
          HOOPCHECK_APPROVED_STORY_EXPIRY_CLEANUP_PROJECT_URL: ${{ inputs.target == 'isolated' && 'https://oibsppyngtbfaitlxlvl.supabase.co' || 'https://ucbdceaieyenljcwlhnj.supabase.co' }}
          HOOPCHECK_STORY_EXPIRY_CLEANUP_SERVICE_ROLE_KEY: ${{ secrets.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY }}
        run: node scripts/run-story-expiry-cleanup-worker.mjs
```

## Isolated install steps (verbatim-ready; owner's Supabase session)

Project: HoopCheck-Isolated-Acceptance (`oibsppyngtbfaitlxlvl`). Nothing in
this package installs itself; the steps below are the follow-up install.

1. Preflight (read-only) — expect all true / present:
   ```sql
   SELECT to_regclass('public.hoop_story_video_jobs') IS NOT NULL AS jobs,
          to_regclass('hoopcheck_story_inspection.publications') IS NOT NULL AS publications,
          to_regclass('hoopcheck_story_inspection.transcodes') IS NOT NULL AS transcodes,
          to_regclass('hoopcheck_story_expiry_cleanup.config') IS NULL AS cleanup_absent;
   SELECT id, public FROM storage.buckets
    WHERE id IN ('hoopfeed-private-videos','hoopfeed-private-images'); -- both public=false
   ```
   If `cleanup_absent` is false, the migration is already effective — stop.
2. Install: paste the full body of
   `supabase/migrations/20261223120200_hoop_story_expired_media_cleanup.sql`
   into one SQL Editor query and run it once. Expect
   "Success. No rows returned". On any error: stop, do not retry or edit —
   the transaction rolls back whole.
3. Readback — expect: `worker_enabled = false`; journal empty; the four
   RPCs present:
   ```sql
   SELECT worker_enabled FROM hoopcheck_story_expiry_cleanup.config WHERE singleton;
   SELECT count(*) FROM hoopcheck_story_expiry_cleanup.objects; -- 0
   SELECT proname FROM pg_proc WHERE proname LIKE 'expired_story_media_cleanup_%' ORDER BY 1; -- 4 rows
   ```
4. Isolated acceptance (after the workflow file exists): set repo variable
   `HOOPCHECK_STORY_EXPIRY_CLEANUP_ISOLATED_RUN_ENABLED=true`, flip the
   isolated config on, and dispatch the workflow with target `isolated`:
   ```sql
   UPDATE hoopcheck_story_expiry_cleanup.config SET worker_enabled=true WHERE singleton;
   ```
   Seed one expired-past-grace published video Story and one expired
   photo Story in isolated first; acceptance = the run confirms both
   units, the exact objects are absent from Storage afterwards, the
   journal rows are `confirmed` with `media_verified` receipts, and a
   second run is idle. Then set `worker_enabled=false` again until
   production sequencing is separately authorized.
