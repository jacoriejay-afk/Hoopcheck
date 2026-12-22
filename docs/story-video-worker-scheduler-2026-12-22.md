# HoopStories video worker scheduler — workflow install sheet (2026-12-22)

## Why this file exists

The scheduler workflow below was authored for `.github/workflows/story-video-worker.yml`,
but the GitHub connector integration cannot write workflow files. The push
was refused with:

```
failed to create tree: POST https://api.github.com/repos/jacoriejay-afk/Hoopcheck/git/trees: 403 Resource not accessible by integration
```

(the same push succeeded for `scripts/test-story-video-scheduler.mjs`, so the
refusal is specific to the `.github/workflows/*` path). Per the standing
fallback, the full workflow content is recorded here and in the PR body.

## Exact owner action (GitHub web session)

1. Open the repo on github.com → **Add file → Create new file**.
2. Name the file exactly: `.github/workflows/story-video-worker.yml`
3. Paste the YAML from the fenced block below, byte for byte.
4. Commit it to the PR branch `feat/story-video-worker-scheduler-20261222`
   (or to `main` after this PR merges — the workflow only acts from `main`,
   because its job is gated on `github.ref == 'refs/heads/main'`).
5. Nothing else is required to stay inert: every run path is behind a
   repo-variable opt-in that defaults unset, so installing the file changes
   no behavior until the activation sequence below is deliberately run.

Until step 2–4 land, `scripts/test-story-video-scheduler.mjs` fails in CI
because the workflow file is absent — that is expected on this PR and is the
signal that the install is still outstanding. The test was executed locally
against this exact content before the PR was opened: 7/7 pass.

## What the workflow does

Drives the two reviewed private Story video workers on a schedule
(`11,41 * * * *`) or by manual dispatch, in strict order inside one job:

1. `node scripts/run-story-video-inspection.mjs` — technical inspection of
   one quarantined Story video.
2. `node scripts/run-story-video-transcode.mjs` — transcode of one
   inspected Story video.

Nothing else is wired: no Mux machine-moderation adapter (Test-only, no
production entrypoint), no review or publication step (no publication tick
exists), and never the exact-cleanup one-shot.

Layered no-ops:

- **Scheduler layer** — the job is skipped unless a repo-variable opt-in is
  `'true'`: isolated dispatch requires
  `HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF == 'oibsppyngtbfaitlxlvl'` and
  `HOOPCHECK_STORY_VIDEO_ISOLATED_RUN_ENABLED == 'true'`; production
  dispatch and the schedule require
  `HOOPCHECK_STORY_VIDEO_PRODUCTION_RUN_ENABLED == 'true'`. All default
  unset.
- **Worker layer** — each worker exits as a no-op while its database config
  singleton is disabled, and each claim RPC returns `disabled`/`idle`.
- **Origin pin** — both workers compare `NEXT_PUBLIC_SUPABASE_URL` against
  `HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL` before any client exists.
  The workflow asserts that pin to the isolated origin in both steps,
  whatever target is selected, so a production-target tick fails closed
  today by design. Re-pinning is a separate reviewed change; do not edit
  the pin here.
- **Serialization** — one concurrency group per target with
  `cancel-in-progress: false`; ticks never overlap and an in-flight tick is
  never cancelled.

## Activation sequence (after this PR merges; nothing below is done by the PR)

1. Create the protected GitHub environments `hoopcheck-story-video-isolated`
   and `hoopcheck-story-video-production` (required reviewer: owner).
2. In the isolated environment only, add the environment secret
   `HOOPCHECK_STORY_VIDEO_SERVICE_ROLE_KEY` holding the **isolated**
   project's service-role key.
3. Set repo variable `HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF` to
   `oibsppyngtbfaitlxlvl` (already set for the other workers) — do **not**
   set any `HOOPCHECK_STORY_VIDEO_*_RUN_ENABLED` yet.
4. Manual dispatch, target `isolated`, preflight expectation: with the run
   variable still unset the job is skipped (scheduler-layer no-op). Then set
   `HOOPCHECK_STORY_VIDEO_ISOLATED_RUN_ENABLED = 'true'` and dispatch again:
   with the isolated DB configs still disabled, both workers must log
   `story_inspection: disabled` / claim `disabled` and exit 0
   (worker-layer no-op).
5. Enable the isolated inspection/transcode config singletons in the
   isolated project only, and run one end-to-end isolated tick.
6. Production stays off: `HOOPCHECK_STORY_VIDEO_PRODUCTION_RUN_ENABLED`
   remains unset, and the worker origin pin refuses production regardless,
   until a separate production authorization and a reviewed re-pin.

## Workflow content (verbatim)

```yaml
name: HoopStories video worker scheduler
# Scheduled driver for the two reviewed private Story video workers, in
# strict order: technical inspection first, transcoding second. This
# workflow runs nothing else: no Mux machine-moderation adapter (Test-only,
# deliberately unwired), no review or publication entrypoint, and never the
# exact-cleanup one-shot.
#
# Layered no-ops keep every tick inert until each layer is opted in:
#   1. Scheduler layer - this job is skipped unless a repo-variable opt-in
#      below is set to 'true'. All opt-ins default unset.
#   2. Worker layer - each worker still exits as a no-op while its database
#      config singleton is disabled.
# Both workers are pinned to the approved isolated media project: they
# refuse any other origin before network access. A production-target tick
# therefore fails closed at the worker layer today; do not "fix" the pin
# here - re-pinning is a separate reviewed change.
on:
  workflow_dispatch:
    inputs:
      target:
        description: Reviewed Story video worker environment
        type: choice
        required: true
        default: isolated
        options:
          - isolated
          - production
  schedule:
    - cron: '11,41 * * * *'
permissions:
  contents: read
concurrency:
  group: story-video-worker-${{ inputs.target == 'isolated' && 'isolated' || 'production' }}
  cancel-in-progress: false
jobs:
  story-video:
    if: >-
      github.ref == 'refs/heads/main' &&
      ((github.event_name == 'workflow_dispatch' && inputs.target == 'isolated' &&
        vars.HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF == 'oibsppyngtbfaitlxlvl' &&
        vars.HOOPCHECK_STORY_VIDEO_ISOLATED_RUN_ENABLED == 'true') ||
       ((github.event_name == 'schedule' ||
         (github.event_name == 'workflow_dispatch' && inputs.target == 'production')) &&
        vars.HOOPCHECK_STORY_VIDEO_PRODUCTION_RUN_ENABLED == 'true'))
    runs-on: ubuntu-latest
    timeout-minutes: 10
    environment: ${{ inputs.target == 'isolated' && 'hoopcheck-story-video-isolated' || 'hoopcheck-story-video-production' }}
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
      - name: Install local media tools
        run: sudo apt-get update && sudo apt-get install -y ffmpeg
      - name: Inspect one quarantined Story video
        env:
          HOOPCHECK_VIDEO_STORY_INSPECTION_ENABLED: 'true'
          NEXT_PUBLIC_SUPABASE_URL: ${{ inputs.target == 'isolated' && 'https://oibsppyngtbfaitlxlvl.supabase.co' || 'https://ucbdceaieyenljcwlhnj.supabase.co' }}
          HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL: 'https://oibsppyngtbfaitlxlvl.supabase.co'
          SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.HOOPCHECK_STORY_VIDEO_SERVICE_ROLE_KEY }}
        run: node scripts/run-story-video-inspection.mjs
      - name: Transcode one inspected Story video
        env:
          HOOPCHECK_VIDEO_TRANSCODE_ENABLED: 'true'
          NEXT_PUBLIC_SUPABASE_URL: ${{ inputs.target == 'isolated' && 'https://oibsppyngtbfaitlxlvl.supabase.co' || 'https://ucbdceaieyenljcwlhnj.supabase.co' }}
          HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL: 'https://oibsppyngtbfaitlxlvl.supabase.co'
          SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.HOOPCHECK_STORY_VIDEO_SERVICE_ROLE_KEY }}
        run: node scripts/run-story-video-transcode.mjs
```
