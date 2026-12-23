# HoopStories scheduler: current-main technical processing

Rebuild of the technical scheduler proposed in #1754 against main after #1774. This schedules only inspection and transcode, not the machine scanner, moderation, publication or cleanup. The workflow uses existing separate protected environments and explicit production/isolated origin pins; all run opt-ins default unset. Before enabling, confirm the protected environment has the correct project credential and the production approval variable, and verify database gates. No Mux usage or automatic publication is introduced. The local scanner records held evidence only; a separately authorized full-coverage classification provider and review/publication path are still necessary. Do not substitute technical processing for moderation.

Workflow (to be installed at `.github/workflows/story-video-worker.yml`):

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
# Both workers resolve an explicit, exact project pin before connecting.
# Production additionally requires explicit approval in the protected environment.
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
          HOOPCHECK_APPROVED_PRODUCTION_MEDIA_PROJECT_URL: 'https://ucbdceaieyenljcwlhnj.supabase.co'
          HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED: ${{ inputs.target != 'isolated' && vars.HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED || 'false' }}
          SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.HOOPCHECK_STORY_VIDEO_SERVICE_ROLE_KEY }}
        run: node scripts/run-story-video-inspection.mjs
      - name: Transcode one inspected Story video
        env:
          HOOPCHECK_VIDEO_TRANSCODE_ENABLED: 'true'
          NEXT_PUBLIC_SUPABASE_URL: ${{ inputs.target == 'isolated' && 'https://oibsppyngtbfaitlxlvl.supabase.co' || 'https://ucbdceaieyenljcwlhnj.supabase.co' }}
          HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL: 'https://oibsppyngtbfaitlxlvl.supabase.co'
          HOOPCHECK_APPROVED_PRODUCTION_MEDIA_PROJECT_URL: 'https://ucbdceaieyenljcwlhnj.supabase.co'
          HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED: ${{ inputs.target != 'isolated' && vars.HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED || 'false' }}
          SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.HOOPCHECK_STORY_VIDEO_SERVICE_ROLE_KEY }}
        run: node scripts/run-story-video-transcode.mjs
```

Local textual contract test: 7 pass, 0 fail against the current inspection and transcode source.
