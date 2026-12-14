# Alive & Fast · A: Lists and images

**Review only. Android acceptance has not been run.** Baseline: `dfbfbcda5e3799862d90bd843d402611396bdd64` (Build 25 draft). This branch does not authorize build, distribution, deployment, OTA, or production changes.

- BUILD — SDK 54's pinned FlashList 2.0.2 and Expo Image 3.0.11 on the existing New Architecture. FlashList v2 measures rows; passing the removed v1 `estimatedItemSize` option would not give a real estimate or a frame-rate guarantee.
- Persistent image caching is allowed only for public artwork and the configured project's versioned public avatars. Signed, moderated-but-private, unknown, and session-bound images are not persistently cached or prefetched. Existing authorized image URLs are not rewritten into invented CDN thumbnails.
- Converted the ordinary HoopFeed viewport, grouped Search results and high-volume directories, native HoopGroups and HoopChat lists, and Alerts. Chat keeps the Expo Web scroll fallback and existing message anchors. Comments remain bounded within a post rather than nesting scrolling lists, and the existing Reel player remains a separate path.
- Lookahead reuses existing authorized readers, keys and scope checks; manual pagination still works. The first authorized Feed screen warms at most four verified public avatar images. It does not prefetch gated posts at cold launch or request signed originals early. Device resizing helps decoding but does not substitute for backend-sized thumbnails. Media without approved thumbnails remains unchanged in that respect.
- Workstream A did not rewrite card layout or motion. Notification rows are memoized; deeper cross-screen render profiling is reserved for its own gate.
- Keep the same directory and inbox authorization, tier, visibility, routes and canonical IDs. Picture loading must not change row geometry. The existing tabs, brand and visual system remain unchanged. No new score, presence or realtime behavior, and no invented data.
- A mobile-web or emulator smoke test cannot pass the physical Android frame-rate gate. No 60 FPS claim is made.

## Required before/after acceptance

1. Use the same mid-range Android device, OS, test role, dataset, image-cache state, network and display refresh mode on two separately authorized compatible test builds. Record model/OS, both exact commit/build IDs and cache/network conditions. Use authorized test accounts and do not record private people, messages or notices.
2. Record a cold-image-load and a warm repeat of the same fast fling through HoopFeed, with fixed header/dock visible and the React Native perf overlay running. Attach the baseline and candidate videos to this PR. Report UI FPS during the fling (target stable near 60), blank cells, pop-in and scroll jumps. Do not swap to a simulator, a web run, or a faster device to pass.
3. On the same device, open a directory with the approved 2,352-team dataset. Fling and paginate; check stable item placement, the correct club on tap, no lost scroll state, and no blank cells or flickering logos. Record dataset count, app behavior and observed UI FPS.
4. Spot-check constrained chat, notifications and image rights: switch account, change filters, open/close a protected attachment, and check that a reused row never shows the previous item's photo or data. No production writes or gated configuration changes are part of this checklist.
5. Stop at this gate. Do not begin B, publish OTA, or mark A accepted based on compile or fixture results alone.
