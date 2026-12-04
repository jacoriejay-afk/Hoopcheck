# LOOKS-1 — Visual and feel polish: preflight (HOLD)

Base: main at ab3a6d80310d790269118952c603da912f1e448e. PR #1298 is merged; this job builds on that work. This document records the original audit and subsequent source-only candidate changes. No screen has passed the mandatory simulator evidence gate.

## Requested design contract

Dark-only visual review, black #0A0A0A, off-white #F7F7F5, orange #FF5A1F, women's pink #E84393. Keep the existing fonts, icon library, brand identity and access rules. No database, backend, pricing, tiers, feature gates, routing semantics, or functional mutations. Keep user accessibility preferences, including Reduce Motion, Reduce Transparency and haptics preference. Do not introduce new libraries. Do not merge.

## Source findings (latest main)

| Area | Observed source | Proposed presentation-only work |
| --- | --- | --- |
| Tokens | apps/mobile/src/theme.ts: spacing, radius, type and courtside subscales exist, but there are separate literal sizes in primitives, header, tab bar, skeleton and Check button. | Extend semantic tokens once, consolidate existing values after reviewing baseline screenshots. Do not blindly replace every number: chart and vector geometry, hit targets and functional layout bounds are not interchangeable. |
| Glass | components/GlassSurface.tsx default blur 45, header supplies 55; tab bar independently uses blur 55, regular glass, radius 27 and its own shadow/border; GlassSurface uses clear native navigation glass, radius 24. GlassCard has bottom-only border and solid content. | One shared treatment per surface role. Preserve existing opaque scrolling-card and accessibility fallback policy; do not add per-row live blur or unsupported native effects. Review over photos, solid black and scroll. |
| Type | theme.ts already defines display, title, section, body, caption. NativePageHeader and SectionHeader override size/line height. CheckButton count already uses tabular-nums. | Reuse installed HoopCheckDisplay and platform UI fonts, map headings, metadata and numbers to tokens; review truncation, line-height, dynamic type and alignments. |
| Navigation | app/_layout.tsx uses native default animation on detail routes, none on peer routes and when reduced motion. | Target consistent 200–300 ms drill-in motion without black fades; keep peer destinations instant and avoid introducing navigation delay. |
| Interaction | components/CheckButton.tsx already provides a spring/pulse and confirmation haptic, guarded by network and pending mutation logic. src/motion/config.ts has a shared spring, 160 ms timing and ReduceMotion.System. src/native/haptics.ts already uses Expo haptics with user preference. | Audit actual mounted Check/follow/save/like controls; use immediate visual press response independent of network while preserving exact mutation sequencing and confirmed feedback. No optimistic authorization, double submissions or changes to API. |
| Loading | components/Motion.tsx reserves footprint, shows shimmer after 300 ms, respects app foreground and reduced motion; splash deadline is 1500 ms in motion config. | Polish loading visuals without changing auth, fetch, retry or splash readiness behavior. Measure startup separately from animation duration. |

## Blockers — report and stop

1. Simulator evidence: Expo simulator list for @hoopcheck/hoopcheck-mobile returned no sessions. Starting a cloud simulator is billed; no new paid simulator or build was authorized. This execution environment has no verified connected simulator that can capture identical fixture content on baseline and candidate. The existing Passport simulator workflow is not full-screen visual acceptance. No screenshots were fabricated, no browser render was mislabeled as simulator evidence, and no screen has been changed.
2. Existing theme policy differs from the requested dark-only palette. main's theme.ts has system/light/dark/midnight support, default dark background #090E15, dark foreground #F6F8FF and dark accent #FF9A63; button is already #FF5A1F, women's role #E84393. themePreference.ts exposes existing user-selectable themes. Removing those choices or changing persisted preference semantics would exceed presentation-only scope. Review the approved dark brand appearance against the current baseline; preserve existing preferences unless separately authorized. Do not silently change theme values or add another theme.

## Evidence protocol required to resume

- Establish a controlled simulator with the same OS/device/viewport, display settings, fixture account, mock content, scroll positions and dark theme for baseline and candidate. Capture baseline on exact main before visual edits. Never include real customer data.
- Inventory all affected routes, including shared-component consumers (home, feed, search, directory/detail screens, alerts, account/settings, membership, groups, chat, live games, auth, overlays and role-specific views). For each changed screen attach a matched before/after pair to this PR, identify both commits and the fixture. Audit existing source first; no screenshot-less screen counts as complete.
- Verify reduced-motion, reduced-transparency and haptics preferences; disabled/busy/error and long text/large numeric counts. Use existing motion and haptics dependencies. Record actual motion duration and responsiveness separately from screenshots, including scrolling and press feedback; screenshots alone do not prove performance.
- Apply changes in priority order: tokens, glass, typography, then motion. No new design language or dependency. Keep a single PR against main; no merge or production activation.

Initial preflight status: blocked before presentation edits. The owner subsequently requested source repairs on this draft, documented below.


## Source candidate status — 2026-12-04

- Shared tokens, compact glass navigation, typography, sheet and control geometry, fast detail transitions and shorter reveal/stagger targets are implemented in the draft.
- Mounted HoopFeed Check and Save controls have immediate visual press feedback and preference-controlled light haptics, with existing pending/authorization and mutation handlers preserved. Source regression fixtures cover disabled state and Reduce Motion. No separate native follow/unfollow or Like action was found in the audited native source; do not invent an action or change data contracts for this job.
- Standard dark surfaces now reuse the existing web neutral surface palette, with the approved black, off-white and orange. Existing persisted theme choices and midnight behavior remain intact. Calculated WCAG contrast for orange on #0A0A0A is 6.35:1, #171717 5.75:1, #242424 4.98:1, and #321D14 5.10:1. These calculations do not establish contrast over dynamic glass, imagery or all screens.
- Configured 240 ms detail transition and 90 ms press-feedback targets are not measured performance results. OS-specific timing and physical-device smoothness remain unverified.
- Matched native simulator before/after captures remain absent. The latest simulator list returned no active sessions. All affected routes remain visually unaccepted. No paid resources, production changes, migrations, merges or screenshot fabrication. Keep this PR draft until the screenshot requirement and exact-head tests are satisfied.


## Loading presentation follow-up

The candidate now centralizes loader orbit, track, skeleton radius and metadata typography, and uses a 1,200 ms decorative orbit instead of 1,400 ms. Shared skeleton spacing is token-based. Existing load readiness, 300 ms delayed skeleton reveal, foreground suspension, reduced-motion behavior and data requests remain unchanged. Native follow/unfollow and separate Like mutations were searched again and are not present in the reviewed baseline; implementing them is functional scope, not LOOKS-1. No such mutation or feature gate added.

The screenshot gate remains unsatisfied: no connected Expo simulator session, and no authorization for a new billed simulator. This source-only candidate is not visual acceptance, and neither 240 ms transitions nor 1,200 ms orbit establish actual device speed. Record matched simulator pairs for all shared-component consumers and review long text, large counts, accessibility, scroll, photography backgrounds and measured frame pacing before merging.
