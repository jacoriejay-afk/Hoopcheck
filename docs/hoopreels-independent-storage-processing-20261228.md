# HoopReels — Mux-independent local processing, source review only

Owner direction, Dec 28: avoid making Reels depend on Mux, use the existing AI moderation approach, retain $0 additional spend and no new build/submission. Exact base aff2e0ebeb910ff77320fead8b6946d5ae3ce490. This is a source prerequisite for changing the delivery path, not a live processing host or release.

- Reuse the exact existing permanent Feed Reel approved-source lease parser, factored into a provider-free module; existing Mux reader/worker re-exports it unchanged.
- Reuse the existing local MP4/JPEG Story codec via a narrow pure transcode export. The Story wrapper retains its own exact lease validation; neither Story jobs nor Mux providers are called by the Reel helper.
- Re-inspect and digest-check the exact approved input and local output, preserve the audio track (including a silent audio track), constrain duration and dimensions, and emit a candidate with separate Reel/owner/source/fence proof. No object writes or publication.
- Reuse the existing full-density OpenAI visual analyzer rather than invent another classifier. The Reel scan input requires private storage object IDs/versions, exact digests/size, source, fence, scan and transcode evidence. A trusted future Reel-only reviewer must independently authorize the scope and produce genuine durable per-input receipts. The helper checks scope digest, per-input digest, unique receipt ID/hash and current grant on every classification. Passing a callback is not trusted-host proof; the helper has no network-capable default.
- The existing analyzer can produce a silent/no-track clear *candidate* after exact visual coverage; audio-bearing content is held without genuine audio/transcript classification. No strip-audio shortcut, no fake Mux IDs or machine approvals, no automatic publication. Candidate semantics do not replace the existing authoritative recording/approval path.

## Evidence
- Local real-FFmpeg conversion of synthetic MP4 with and without an audio track, plus injected offline moderation signals, scope/digest/replay/expiry and held cases: 4/4.
- Existing Story transcode checks: 6/6, existing reviewed Reel worker checks: 18/18. These are source/fixture results, not proof of production moderation, signed delivery or hosted storage.

## Remaining minimum runtime bridge
1. A separate durable Reel storage job/receipt and immutable output path with exact owner/source/consent/fence, no automatic replay on ambiguous writes, shared Supabase Storage capacity and egress protections, exact version + digest readbacks and withdrawal/deletion integration; existing reversible Mux record path must remain untouched.
2. Protected Reel-only OpenAI moderation host using the existing free moderation endpoint, approved media scope, one-use per-input reservations backed by real provider receipts, and a genuine independent transcript/audio solution before any audio-bearing content can automatically clear. No raw member media to an unapproved service.
3. Approval/catalog issuance from authoritative durable storage evidence, privacy, entitlement, session/withdrawal checks and short-lived private video/poster URLs. Do not substitute raw Feed URLs or Mux IDs. Existing app catalog and Build 32 validate Mux HLS only; additive explicitly versioned storage playback support must be shipped to compatible clients before a non-Mux record is issued. No native build, OTA or store submission in this PR.

The existing Mux Free and paid hold paths, Story moderation and data privacy gates remain unchanged. Both Vercel deployment maps hold this branch and main. No provider call, DB/Storage mutation, deployment, build, or spend.
