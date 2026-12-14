# Build 17 launch polish review

Baseline `ea197b11e275ba01350f14aee916e43c40d494e0` was the head at checkout of [PR #1236](https://github.com/jacoriejay-afk/Hoopcheck/pull/1236). The polish PR targets that branch for review. The branch-specific entries in both Vercel deployment maps disable automatic deployment.

## Opening and app behavior

- The navigator mounts on the first React render and its first layout releases the static native splash. The existing splash watchdog covers a missing layout. Display type and navigation icons load independently from bundled fonts.
- The globe decorates the existing startup presentation during secure restoration. It is invisible to assistive technology and ignores touches. Readiness, recovery, deep links, backgrounding and Reduce Motion can end or skip it. A three-second ceiling returns a long restore to the regular progress surface. When the startup presentation stays mounted, the artwork fades off in 160 ms. When that presentation closes immediately, the app can appear on that frame.
- The asset is a 768 × 768 H.264 clip at 60 encoded frames per second and a local WebP poster, totaling 606,306 bytes. The animation was projected and lit from a 3,840 × 1,920 NASA *Blue Marble 2002* Earth mosaic. [NASA Visible Earth](https://visibleearth.nasa.gov/images/57730/the-blue-marble) · [Source texture and public-domain credit](https://commons.wikimedia.org/wiki/File:Blue_Marble_2002.png)
- Peer tabs switch without a screen slide. Detail routes use native stack transitions and respect Reduce Motion. The floating bar uses Liquid Glass where available, with an opaque Reduce Transparency fallback. The native horizontal gesture yields to vertical movement. Status, content and controls retain their active theme.
- Rapid route focus reuses a recent same-account verification within 15 seconds. Explicit retry, foreground revalidation and the existing secure account boundaries still apply. Search aborts superseded work and can reuse recent, successful public-only results. Profile counts start in idle time. Smaller static skeletons, native refresh controls and display-sized Android artwork decodes reduce UI and image work.

## Measured comparison

Median of five interleaved trials per revision and scenario in Chromium 156 at 390 × 844.

| Browser fixture measurement | Frozen head | Polish |
| --- | ---: | ---: |
| First-time startup to onboarding | 1,014 ms | 1,020 ms |
| Returning startup to personalized Home | 1,157 ms | 1,218 ms |
| Returning startup on 350 ms fixture latency | 2,093 ms | 2,144 ms |
| First-time offline startup to onboarding | 966 ms | 979 ms |
| Returning offline startup to recovery | 1,064 ms | 1,100 ms |
| Warm HoopFeed tab to visible post | 294 ms | 132 ms |
| Account bootstrap requests across the tab sequence | 3 | 1 |
| Men’s teams search requests for Atlas → Other → Atlas | 3 | 2 |
| Warm HoopFeed JavaScript heap at the readiness sample | 18.7 MiB | 21.5 MiB |

Warm tab entry improved by 55% in this fixture. Cold medians increased by 6–61 ms and sampled browser JS heap increased by 2.8 MiB. These results leave native cold startup and memory acceptance open. iOS and Android Hermes JS bundles grew by 2,485 and 2,361 bytes respectively, before the launch assets.

The browser harness uses loopback Expo web exports and synthetic sessions. Its endpoints are intercepted in the browser. Slow-network trials delay each fixture API response by 350 ms. Offline trials can load the loopback bundle while API traffic is blocked and the browser reports offline. First launch ends at actionable onboarding, returning launch at the personalized Home heading, and warm HoopFeed at the visible fixture post after returning to the tab. Browser heap is sampled through Chromium DevTools after the warm route. It measures JavaScript allocations in that browser session, excluding app process memory and GPU/video decoding.

Reproduce from `apps/mobile` with two loopback fixture servers running. Export web for both revisions with `EXPO_PUBLIC_SUPABASE_URL=https://fixture.supabase.co`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=fixture-publishable-key` and `EXPO_PUBLIC_HOOPCHECK_API_URL=https://api.test`.

```sh
LAUNCH_ROUNDS=5 node scripts/measure-launch-browser.cjs http://127.0.0.1:8092 http://127.0.0.1:8093
```

## Regression evidence

- TypeScript passed. The mobile unit and contract suites plus the Supabase URL and auth integration suites passed 692 tests on Node 22.
- Expo web, iOS Hermes and Android Hermes exports passed. Both native manifests contain the intro assets. iOS and Android prebuild passed, and the generated iOS permission/identity check passed.
- Browser fixtures passed for app startup and compact layouts, HoopFeed, discovery, club groups, Live Games, profile editing and theme preference, including Light, Dark and Midnight Black.
- The intro lifecycle tests exercise first-frame independence, readiness cleanup, background cancellation and Reduce Motion. Artifact inspection confirmed all 180 frames decode.

### Screenshots

The screen captures are from browser fixtures. The globe image is the bundled poster.

| Screen | Capture |
| --- | --- |
| Opening artwork | [Globe poster](../assets/launch-globe.webp) |
| Home | [Light](build17-launch-polish/home.png) |
| HoopFeed | [Light](build17-launch-polish/hoopfeed.png) |
| HoopGroups | [Light](build17-launch-polish/hoopgroups.png) |
| Search | [Light](build17-launch-polish/search.png) |
| Live Games | [Dark](build17-launch-polish/live-games.png) |
| Account and profile | [Dark](build17-launch-polish/account.png) |

## Follow-up to PR #1241

The existing build used the updated base workflow with the older PR head, which lacked the Player Market SQL fixtures. Synchronizing the PR with the integrated Player Market base restores both fixtures. The PR comparison contains no SQL or workflow changes. [Passing Player Market integration CI](https://github.com/jacoriejay-afk/Hoopcheck/actions/runs/46396170165/job/141770610573)

Native startup now schedules the decoder in idle time after the poster finishes loading. A short restore skips decoder creation entirely. Playback errors release the player and leave the poster available. The original browser comparison above predates this native-only lifecycle change.

## Physical-device acceptance pending

Measure the same baseline and candidate release builds on the lowest supported iPhone and an older Android device. Capture cold time to actionable UI and warm resume time across repeated runs, startup peak and settled memory, and missed frames during the intro, tab taps/swipes, stack pushes/pops, list fling, refresh and keyboard dismissal. Use Instruments and Android Perfetto or equivalent platform measurements and record the OS, device, build mode and network condition. Include fresh install, returning user with an existing secure session, offline and slow restore, lock/MFA handoff, deep links, Reduce Motion, Reduce Transparency, and tap-through on the first actionable frame. Capture the native splash-to-globe and globe-to-app handoff on both platforms. Release acceptance remains pending these measurements.
