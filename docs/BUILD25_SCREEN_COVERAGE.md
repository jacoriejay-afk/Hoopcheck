# Build 25 application-wide design and layout coverage

**Gate: open; Build 25 remains locked in the [authoritative launch register](legal/BUILD25_PUBLIC_LAUNCH.md).** This pass uses the approved orange Liquid Glass system, existing HoopCheck artwork and fonts. It does not grant production activation, a signed build, a deployment, or design approval. No browser capture is presented as iOS or Android acceptance.

## Approved visual direction and native acceptance

On 14 December 2026, the owner approved the design direction only: HoopCheck Display and Barlow, both themes, orange Liquid Glass, the current header, Welcome composition, navigation, buttons, icons and Quick Access. Keep these intact. Build 25 is still locked pending final visual **and** functional acceptance.

| State | Native evidence | Acceptance scope |
|---|---|---|
| Welcome and Appearance, Android light/dark | [Guest emulator run](https://github.com/jacoriejay-afk/Hoopcheck/actions/runs/49316291992), app source `61fd4c9`. Four 360dp screenshots and a real dark Welcome → Appearance → Welcome clip. | Guest-only with static Android finish. No authenticated flows, physical haptics, or acceptance of other device sizes. |
| Appearance dock sample | Source correction: share the real dock’s icon and destination order. The prior screenshot showed the old Alerts tab and omitted HoopChat/HoopCam. | Decorative sample only; the actual capture tab remains permission- and capability-gated. The picker uses context-specific strings across all 19 languages, including Arabic and Hebrew. Fresh native capture of these corrections remains open. |
| Other routes and states | Track against the 69 Expo routes below. Earlier source checks and browser fixtures remain useful but are not native evidence. | Confirm compact/large layouts, RTL and larger text, light/dark rendering, correct gates and actual user actions. Use an isolated test environment for protected data. |

## Corrected and verified in this draft

Protected and unconfigured features are recorded only in the states exercised. Existing feature flags, privacy rules, membership restrictions, official logos, and the HoopCheck display family are unchanged. The design pass is not a new concept.

| Screen family | Corrections integrated | Evidence and status |
|---|---|---|
| Shared native navigation, headers, Home | One shared 638-point chrome maximum; readable secondary headers and history-first back navigation; account menu fits shorter screens and dismisses on Android Back; localized title and badge numbers, with full unread count announced. | Navigation unit and source checks; actual native Back, swipe, glass, and safe areas still need verification. |
| Search, HoopWorld, team/player and league directories, Watchlist, Team HQ | Responsive filters and grids, matched women’s/men’s list behavior, scalable team headings, layouts for long identity names, grouped Watchlist controls and Club Staff tools with existing role gates. | Running Expo Web fixture at 320 px in light and dark: search, men’s and women’s directories, women’s profile/league links, excluded private review, globe navigation, and Watchlist alert editing. Gated staff roles not visually exercised here. |
| HoopFeed, HoopGroups, HoopChat | Collapsible/wrapping grids and share surfaces, short-viewport attachment menu, and group composer outside the scrolling transcript. | Running Expo Web fixture: Feed entitlement paths and Club Group membership/moderation states in both themes; DM attachment pane and composer at 320×470 in both themes. Native keyboard and media attachment handoff remain unverified. |
| HoopCam and HoopReels | Camera permission copy can scroll and controls move to a compact rail on short screens. Photo/video trim controls stack at narrow widths. Reel controls wrap instead of crowding the player. | Type/targeted checks. Native camera, orientation, permission transitions, gestures, media providers and playback remain unverified; no provider enabled. |
| Account, Edit Profile, Settings, Membership, Alerts, sign-in, Career Passport, Verification | Narrow and large-text reflow for form controls and action rows; bidirectional form input; longer purchase labels and localized status text can wrap. | Mobile source and type checks; billing, identity permissions, TalkBack/VoiceOver, and large text on real devices remain open. |
| Player Market, Game Schedule and chat, Arena Check-in, Travel, support, Reviews, Pre-Sign Check, Intelligence | Scrollable access/permission fallbacks, responsive filters, two readable team names, separate chat/check-in panes, 44-point review targets, and fewer duplicate headings. Game Schedule remains score-free; game chat still uses verified real presence. | Isolated Expo Web fixture exercises held Market, game chat and separate check-in navigation. Checkout, geolocation, role-specific moderation/admin controls, and native Send behavior are not certified. |
| Website shared shell | Keyboard skip link with localized labels, menu Escape/focus return, existing Inter text typography served locally rather than requiring a build-time external fetch. | Local website fixture and scoped checks; does not mean each nested route and role was visually exercised. |

### Follow-through against draft `853b283`

| Surface | Confirmed correction | Verification boundary |
|---|---|---|
| Website navigation drawer | Replaced the hydration-dependent toggle with a native disclosure. Removed conflicting hidden/open CSS; mobile is consistently bounded beneath branded chrome, desktop More remains a disclosure, and hydrated Escape/outside/breakpoint handling closes the correct menu. | Seven Chromium cases with the actual header and root CSS, mocked account/router data and no external requests: 320 and 390 px pre-hydration touch/keyboard, exact 767/768 breakpoint, 1024 px desktop, Arabic/Hebrew, themes and representative roles. Drawer controls and section labels are localized in all 19 languages. Full signed-in website route sweeps are not proven by this fixture. |
| Website Fan HQ and CI | Wrapped long team identity, game-status and action labels on compact cards. Removed stale score-only fields and corrected the release guard to require the existing score-free schedule and actual role/account isolation. | Targeted source/package gate and website types. Long production club fixtures not verified here. |
| Shared native headers and navigation | Fixed dark status-bar icons on black Team Profile mastheads for light-appearance members; retained real Back history and added specific women’s league and Club Group cold-link destinations. Reused existing localized headings and added nine commonly used header labels across the 19 languages. | Real root integration fixture verifies the status-bar style and history-first Back; language tests check the targeted headers. Device chrome still needs physical verification. |
| Player and team profiles, directories, Player Market | Propagated RTL through profile content, made filter sheets height-bounded, improved Market tabs/action layout without changing eligibility, fixed the Expo Web report input crash and duplicate announcement. | Actual 320 px Expo Web Arabic profile/report fixture in both themes: one submission and announcement, correctly aligned text, Close disabled during submit. No actual report or production account touched. |
| HoopCam, HoopChat, HoopReels, HoopFeed, HoopGroups | Compact composer controls and scrollable recovery screens; keyboard dismissed before chat tools open; camera tools wrap and mirror; Reels size against measured viewport and use Android TextureView so playback can compose with overlays. | Focused logic/layout tests. Live camera, full keyboard/insets, and Android video layering have not been proven on native hardware. |
| Authentication, Account, Settings, Alerts, Membership | Added radio semantics in signup and separated identifier/number direction from locale. Short/large-text controls wrap, alerts bulk action can move to its own row, and membership/settings copy and actions have room to fit. | Running Expo Web: signup switched through all 19 locales at 320 px dark and 768 px light without posting, with labeled fields, role selection, direction, and viewport containment. Settings and Alerts passed representative Arabic/Hebrew widths; Membership verified player/fan in both themes with fixture safeguards, not store acceptance. |
| Confirmed CI regression | Fixed the root auth fixture dependency wiring without stubbing the new navigation implementation away. Updated the Fan HQ source guard for the previously approved schedule-only UX. | Local actual auth integration 25/25, Fan HQ/account-isolation 8/8, and the schedule/status guard. The previous Android unsigned workflow stopped before compilation on Maven Central HTTP 429, not a confirmed source defect. Successor workflows must be checked on their own SHA. |

Source counts below are inventory, not acceptance totals. Screens and variants without evidence in this table remain open for visual verification.

### Final gate follow-through from draft `4a4b8ee`

- **Schedule:** Upcoming, Past and My Teams use actual canonical rows, viewer-local tip-off and country/league filters scoped to the selected time segment and permitted side. Incomplete followed-team receipts show retry, not a verified empty list. The route and dated browser fixture guards reject fabricated live-score claims.
- **Membership beyond signup:** Localized native access/recovery display in all 19 languages and standard role labels, including RTL. Preserved purchase products, price handling and entitlement rules. Component fixture renders are not Play/App Store purchase acceptance.
- **Retained evidence:** The website drawer, 320 px phone/768 px tablet locale fixtures, and individual responsive/RTL component captures remain representative. This inventory does not certify every layout, runtime state, visible control or role. Exact-head CI and physical-device acceptance remain required.

### Closure corrections after the provider-integrated `57efb95` base

| Surface | Correction | Evidence boundary |
|---|---|---|
| Website global Back, HoopChat inbox, keyboard skip link | Shared localized control names in 19 languages; mirrored RTL arrows; correct right-side safe area in Arabic and Hebrew. | Source and localized CSS checks, not exhaustive live page, keyboard or screen-reader acceptance. |
| Native privacy request center | Review/deletion/export context, localized validation, read and confirmation messages, unknown status masking, native wrapped RTL layout and display font glyph fallback. | Focused request/copy tests across 19 locales; no real user data, approved deletion proof, or signed-device evidence. |
| HoopCam photo/video and publication | Keyboard-aware captions; previous server publication recovery can use a refreshed same-account session but cannot cancel an unrelated reservation or bypass media ownership. | Focused camera, journal and publisher fixtures; actual orientation, editing, share sheet and keyboard insets still need a physical phone. |
| HoopReels and HoopFeed | Shared links resolve an exact eligible pilot Reel or show unavailable; comment links retain the requested state. Access is unchanged. | Focused route/catalog tests, not native or production delivery. |

In the closure successor, native pre-auth routes retain a single validated Reel/post/comment, private group notice, or deletion-review intent. HoopCam overlays normalize localized digits and open the exact publication after a verified receipt. These have logic fixtures, not new physical-device or application-wide layout acceptance.

## Platform evidence and remaining checks

- **Website and Expo Web:** Evidence uses the running application with local, isolated fixtures. Synthetic IDs, content and held providers do not establish real-account, production, or subscription acceptance. No screenshot is a mockup. The optional `DESIGN_ROUTES` and `DESIGN_VARIANTS` settings narrow the reusable Expo Web capture script to representative routes, sizes, themes and language combinations.
- **Unsigned simulator/emulator:** The screenshot workflow for remote draft `4a4b8ee` had no downloadable capture when checked. Match later artifacts to the exact source SHA and account state. Prior Welcome/auth/appearance captures cannot close the current screen list or prove protected paths.
- **Required visual gaps:** Current-source native evidence is still needed for the eligible HoopCam permission/capture/preview path, HoopReels upload and playback, HoopChat DMs/groups/requests/attachments/customization, role-gated Club Staff/Player Market, Arena verification, native billing, and the core public pages in both appearances. Use the existing [signed-device runbook](legal/BUILD25_PRIVATE_DEVICE_ACCEPTANCE.md); the generated source totals below are not a count of devices, routes exercised, fixture screenshots or accepted states.
- **iOS and Android:** Recheck orientation, keyboard, screen reader, Reduced Motion, real glass vs fallback, safe areas and Back on small and large devices and tablets. Exercise native camera, chat attachments, media playback, and eligible account/feature variations separately.
- **Locales:** The schedule navigation label and nine new secondary labels are localized across all 19 supported languages. Long translations and RTL helpers are present in covered code; this is not a full 19-language visual or copy sign-off. Review every locale and screen state before clearing the gate.
- **Build 25:** LOCKED. No main merge, deployment, activation, signed build, OTA, or release implied by this register.

### Mobile typography and shared headers

- App routes that rendered plain React Native text now use the shared Barlow body and label treatment for supported text. Existing explicit display styles keep HoopCheck Display. Unsupported scripts, emoji, and mixed/nested text retain their native fallback and scaling.
- Both shared header types keep minimum-size controls. The branded header measures the space left by actions; it uses the original shield when the full lockup cannot fit. Secondary headings can wrap without truncating the title or losing Back and trailing actions.
- The Expo Web audit now supplies route- and owner-scoped synthetic receipts for the previously unmodeled network, membership, verification, reviews, directory, and messaging reads. Its font samples are observations, not screen acceptance. Test intentional Reels fallback only against an export where the private Reels feature is off. No page in this pass gains actual paid, verified, or moderator access.

## Generated route and component inventory

<!-- INVENTORY START -->
**130 web pages · 71 Expo routes · 78 shared form/dialog component sources.**

Source hints identify controls or states to check; they do not prove that a particular role, flag, locale, or provider state rendered. Dynamic segments are route patterns. Expo routes are shared by iOS and Android; neither is device-accepted by this list.

| Platform | Route | Source | Source hints |
|---|---|---|---|
| Expo | `/` | `apps/mobile/app/index.tsx` | — |
| Expo | `/<not-found>` | `apps/mobile/app/+not-found.tsx` | — |
| Expo | `/about` | `apps/mobile/app/about.tsx` | gated |
| Expo | `/account` | `apps/mobile/app/account.tsx` | dialogs, loading, errors, gated |
| Expo | `/account/agent-studio` | `apps/mobile/app/account/agent-studio.tsx` | forms, loading, errors, gated |
| Expo | `/account/agents-hq` | `apps/mobile/app/account/agents-hq.tsx` | loading, gated |
| Expo | `/account/ambassador-hq` | `apps/mobile/app/account/ambassador-hq.tsx` | — |
| Expo | `/account/arena-club-setup` | `apps/mobile/app/account/arena-club-setup.tsx` | errors |
| Expo | `/account/attendance` | `apps/mobile/app/account/attendance.tsx` | gated |
| Expo | `/account/attendance-privacy` | `apps/mobile/app/account/attendance-privacy.tsx` | errors, access, gated |
| Expo | `/account/career-history` | `apps/mobile/app/account/career-history.tsx` | forms, loading, errors, gated |
| Expo | `/account/club-admin-overview` | `apps/mobile/app/account/club-admin-overview.tsx` | gated |
| Expo | `/account/coach-placement` | `apps/mobile/app/account/coach-placement.tsx` | forms, loading, errors, access, gated |
| Expo | `/account/creator-studio` | `apps/mobile/app/account/creator-studio.tsx` | forms, loading, errors, access, gated |
| Expo | `/account/delete` | `apps/mobile/app/account/delete.tsx` | forms, loading, errors, access, gated |
| Expo | `/account/edit` | `apps/mobile/app/account/edit.tsx` | forms, loading, errors, gated |
| Expo | `/account/highlight-camera` | `apps/mobile/app/account/highlight-camera.tsx` | — |
| Expo | `/account/network` | `apps/mobile/app/account/network.tsx` | forms, loading, empty, errors, gated |
| Expo | `/account/owner-hq` | `apps/mobile/app/account/owner-hq.tsx` | — |
| Expo | `/account/personal-attendance` | `apps/mobile/app/account/personal-attendance.tsx` | forms, access, gated |
| Expo | `/account/policies` | `apps/mobile/app/account/policies.tsx` | access |
| Expo | `/account/privacy-center` | `apps/mobile/app/account/privacy-center.tsx` | forms, loading, errors |
| Expo | `/account/reel-submissions` | `apps/mobile/app/account/reel-submissions.tsx` | forms, dialogs |
| Expo | `/account/security` | `apps/mobile/app/account/security.tsx` | forms, errors |
| Expo | `/account/support` | `apps/mobile/app/account/support.tsx` | forms, loading, errors, gated |
| Expo | `/account/team-hq-staff` | `apps/mobile/app/account/team-hq-staff.tsx` | forms, dialogs, loading, gated |
| Expo | `/account/travel-mode` | `apps/mobile/app/account/travel-mode.tsx` | forms, loading |
| Expo | `/account/verification` | `apps/mobile/app/account/verification.tsx` | loading, errors, gated |
| Expo | `/account/verification-video` | `apps/mobile/app/account/verification-video.tsx` | — |
| Expo | `/account/watchlist` | `apps/mobile/app/account/watchlist.tsx` | dialogs, loading, errors, gated |
| Expo | `/appearance` | `apps/mobile/app/appearance.tsx` | — |
| Expo | `/auth/callback` | `apps/mobile/app/auth/callback.tsx` | loading, errors |
| Expo | `/choose-username` | `apps/mobile/app/choose-username.tsx` | forms, dialogs |
| Expo | `/coaches` | `apps/mobile/app/coaches.tsx` | forms, loading, empty |
| Expo | `/coaches/[id]` | `apps/mobile/app/coaches/[id].tsx` | loading, errors, access, gated |
| Expo | `/coaches/[id]/review` | `apps/mobile/app/coaches/[id]/review.tsx` | forms, dialogs, loading, errors, access, gated |
| Expo | `/connections` | `apps/mobile/app/connections.tsx` | loading, empty, errors |
| Expo | `/dashboard` | `apps/mobile/app/dashboard.tsx` | forms, dialogs, gated |
| Expo | `/fan-feed` | `apps/mobile/app/fan-feed.tsx` | — |
| Expo | `/fan-live` | `apps/mobile/app/fan-live.tsx` | forms, loading, empty, errors, gated |
| Expo | `/feed` | `apps/mobile/app/feed.tsx` | forms, dialogs, loading, empty, errors, access, gated |
| Expo | `/feed-welcome` | `apps/mobile/app/feed-welcome.tsx` | access |
| Expo | `/forgot-password` | `apps/mobile/app/forgot-password.tsx` | forms, dialogs, gated |
| Expo | `/hoopgroups` | `apps/mobile/app/hoopgroups.tsx` | gated |
| Expo | `/hoopgroups/[slug]` | `apps/mobile/app/hoopgroups/[slug].tsx` | — |
| Expo | `/leagues` | `apps/mobile/app/leagues.tsx` | — |
| Expo | `/leagues/[id]` | `apps/mobile/app/leagues/[id].tsx` | loading, errors |
| Expo | `/legal` | `apps/mobile/app/legal.tsx` | — |
| Expo | `/link-unavailable` | `apps/mobile/app/link-unavailable.tsx` | — |
| Expo | `/membership` | `apps/mobile/app/membership.tsx` | loading, errors, access, gated |
| Expo | `/messages` | `apps/mobile/app/messages.tsx` | forms, loading, errors, gated |
| Expo | `/notifications` | `apps/mobile/app/notifications.tsx` | forms, loading, empty, errors, gated |
| Expo | `/player-market` | `apps/mobile/app/player-market.tsx` | loading, gated |
| Expo | `/players` | `apps/mobile/app/players.tsx` | forms, loading, empty, gated |
| Expo | `/players/[id]` | `apps/mobile/app/players/[id].tsx` | forms, dialogs, loading, errors, gated |
| Expo | `/pre-sign` | `apps/mobile/app/pre-sign.tsx` | errors, gated |
| Expo | `/reels` | `apps/mobile/app/reels.tsx` | — |
| Expo | `/reset-password` | `apps/mobile/app/reset-password.tsx` | forms, errors |
| Expo | `/search` | `apps/mobile/app/search.tsx` | forms, loading, errors, gated |
| Expo | `/settings` | `apps/mobile/app/settings.tsx` | loading, errors, access, gated |
| Expo | `/sign-in` | `apps/mobile/app/sign-in.tsx` | forms, dialogs, loading |
| Expo | `/sign-up` | `apps/mobile/app/sign-up.tsx` | forms, dialogs, errors, gated |
| Expo | `/team-hub/groups` | `apps/mobile/app/team-hub/groups/index.tsx` | forms, loading, empty, errors |
| Expo | `/team-hub/groups/[teamId]` | `apps/mobile/app/team-hub/groups/[teamId].tsx` | forms, loading, errors, access, gated |
| Expo | `/teams` | `apps/mobile/app/teams.tsx` | — |
| Expo | `/teams/[id]` | `apps/mobile/app/teams/[id].tsx` | loading, errors, gated |
| Expo | `/teams/[id]/review` | `apps/mobile/app/teams/[id]/review.tsx` | forms, dialogs, loading, errors, access, gated |
| Expo | `/womens` | `apps/mobile/app/womens/index.tsx` | — |
| Expo | `/womens/[id]` | `apps/mobile/app/womens/[id].tsx` | loading, errors, access, gated |
| Expo | `/womens/leagues` | `apps/mobile/app/womens/leagues/index.tsx` | — |
| Expo | `/womens/leagues/[id]` | `apps/mobile/app/womens/leagues/[id].tsx` | loading, empty, errors |
| Web | `/` | `app/page.tsx` | — |
| Web | `/about` | `app/about/page.tsx` | access |
| Web | `/account` | `app/account/page.tsx` | loading, errors, access, gated |
| Web | `/account/attendance-privacy` | `app/account/attendance-privacy/page.tsx` | access, gated |
| Web | `/account/security` | `app/account/security/page.tsx` | — |
| Web | `/admin` | `app/admin/page.tsx` | gated |
| Web | `/admin/agent-reviews` | `app/admin/agent-reviews/page.tsx` | loading, errors |
| Web | `/admin/ambassadors` | `app/admin/ambassadors/page.tsx` | forms, errors |
| Web | `/admin/analytics` | `app/admin/analytics/page.tsx` | — |
| Web | `/admin/business-inquiries` | `app/admin/business-inquiries/page.tsx` | loading |
| Web | `/admin/claims` | `app/admin/claims/page.tsx` | loading, gated |
| Web | `/admin/comments` | `app/admin/comments/page.tsx` | — |
| Web | `/admin/directory` | `app/admin/directory/page.tsx` | loading, access |
| Web | `/admin/directory/coach-requests` | `app/admin/directory/coach-requests/page.tsx` | — |
| Web | `/admin/directory/coaches` | `app/admin/directory/coaches/page.tsx` | loading |
| Web | `/admin/directory/import` | `app/admin/directory/import/page.tsx` | — |
| Web | `/admin/directory/manage` | `app/admin/directory/manage/page.tsx` | loading |
| Web | `/admin/directory/providers` | `app/admin/directory/providers/page.tsx` | forms, loading |
| Web | `/admin/directory/relationships` | `app/admin/directory/relationships/page.tsx` | loading, access |
| Web | `/admin/directory/requests` | `app/admin/directory/requests/page.tsx` | — |
| Web | `/admin/hoopgroups` | `app/admin/hoopgroups/page.tsx` | loading, errors |
| Web | `/admin/league-logos` | `app/admin/league-logos/page.tsx` | loading |
| Web | `/admin/privacy-requests` | `app/admin/privacy-requests/page.tsx` | loading, errors |
| Web | `/admin/profile-reports` | `app/admin/profile-reports/page.tsx` | — |
| Web | `/admin/reports` | `app/admin/reports/page.tsx` | — |
| Web | `/admin/reviews` | `app/admin/reviews/page.tsx` | loading, errors |
| Web | `/admin/rights` | `app/admin/rights/page.tsx` | loading, errors |
| Web | `/admin/safety-center` | `app/admin/safety-center/page.tsx` | loading, errors |
| Web | `/admin/story-video-review` | `app/admin/story-video-review/page.tsx` | gated |
| Web | `/admin/support` | `app/admin/support/page.tsx` | loading |
| Web | `/admin/team-fanfeed` | `app/admin/team-fanfeed/page.tsx` | loading |
| Web | `/admin/team-logos` | `app/admin/team-logos/page.tsx` | loading |
| Web | `/admin/users` | `app/admin/users/page.tsx` | forms, access |
| Web | `/admin/verification` | `app/admin/verification/page.tsx` | loading, errors, gated |
| Web | `/agent-studio` | `app/agent-studio/page.tsx` | forms, loading, errors |
| Web | `/agents` | `app/agents/page.tsx` | loading, errors |
| Web | `/agents-hq` | `app/agents-hq/page.tsx` | loading, gated |
| Web | `/agents/[id]` | `app/agents/[id]/page.tsx` | loading, errors |
| Web | `/ambassador-hq` | `app/ambassador-hq/page.tsx` | gated |
| Web | `/arena-checkin` | `app/arena-checkin/page.tsx` | errors, gated |
| Web | `/arena-personal` | `app/arena-personal/page.tsx` | gated |
| Web | `/auth/confirm` | `app/auth/confirm/page.tsx` | forms, errors |
| Web | `/auth/verify` | `app/auth/verify/page.tsx` | loading |
| Web | `/business-opportunities` | `app/business-opportunities/page.tsx` | forms |
| Web | `/career-history` | `app/career-history/page.tsx` | — |
| Web | `/child-safety` | `app/child-safety/page.tsx` | — |
| Web | `/choose-username` | `app/choose-username/page.tsx` | forms, loading, errors |
| Web | `/coach-placement` | `app/coach-placement/page.tsx` | loading, access, gated |
| Web | `/coaches` | `app/coaches/page.tsx` | loading, access |
| Web | `/coaches/[id]` | `app/coaches/[id]/page.tsx` | loading, access |
| Web | `/coaches/[id]/review` | `app/coaches/[id]/review/page.tsx` | loading, access |
| Web | `/community-guidelines` | `app/community-guidelines/page.tsx` | access |
| Web | `/company` | `app/company/page.tsx` | — |
| Web | `/complete-profile` | `app/complete-profile/page.tsx` | loading, errors |
| Web | `/connections` | `app/connections/page.tsx` | loading, errors |
| Web | `/copyright` | `app/copyright/page.tsx` | — |
| Web | `/creator-studio` | `app/creator-studio/page.tsx` | forms, loading, errors, access |
| Web | `/creators` | `app/creators/page.tsx` | loading, errors |
| Web | `/creators/[id]` | `app/creators/[id]/page.tsx` | loading, errors |
| Web | `/dashboard` | `app/dashboard/page.tsx` | loading, errors, access, gated |
| Web | `/delete-account` | `app/delete-account/page.tsx` | — |
| Web | `/directory` | `app/directory/page.tsx` | access, gated |
| Web | `/fan-feed` | `app/fan-feed/page.tsx` | — |
| Web | `/fan-live` | `app/fan-live/page.tsx` | forms, loading, errors, access, gated |
| Web | `/fan-live/room/[gameId]` | `app/fan-live/room/[gameId]/page.tsx` | — |
| Web | `/fans` | `app/fans/page.tsx` | loading |
| Web | `/fans/[id]` | `app/fans/[id]/page.tsx` | loading |
| Web | `/feed` | `app/feed/page.tsx` | forms, loading, errors, access, gated |
| Web | `/feed/welcome` | `app/feed/welcome/page.tsx` | access |
| Web | `/founder` | `app/founder/page.tsx` | — |
| Web | `/hoopgroups` | `app/hoopgroups/page.tsx` | forms, loading, access, gated |
| Web | `/hoopgroups/[slug]` | `app/hoopgroups/[slug]/page.tsx` | — |
| Web | `/leagues` | `app/leagues/page.tsx` | loading, access |
| Web | `/leagues/[id]` | `app/leagues/[id]/page.tsx` | loading, errors, access, gated |
| Web | `/leagues/[id]/review` | `app/leagues/[id]/review/page.tsx` | loading, access |
| Web | `/leagues/[id]/standings` | `app/leagues/[id]/standings/page.tsx` | — |
| Web | `/links` | `app/links/page.tsx` | access |
| Web | `/live-games` | `app/live-games/page.tsx` | loading, errors, access, gated |
| Web | `/login` | `app/login/page.tsx` | forms, loading |
| Web | `/membership` | `app/membership/page.tsx` | loading, errors, access, gated |
| Web | `/messages` | `app/messages/page.tsx` | — |
| Web | `/notifications` | `app/notifications/page.tsx` | loading, empty, errors, access, gated |
| Web | `/offline` | `app/offline/page.tsx` | — |
| Web | `/onboarding` | `app/onboarding/page.tsx` | loading, errors |
| Web | `/onboarding/teams` | `app/onboarding/teams/page.tsx` | loading |
| Web | `/owner-hq` | `app/owner-hq/page.tsx` | gated |
| Web | `/owner-hq/activation` | `app/owner-hq/activation/page.tsx` | — |
| Web | `/owner-hq/basketball-data` | `app/owner-hq/basketball-data/page.tsx` | access, gated |
| Web | `/owner-hq/basketball-data/coverage` | `app/owner-hq/basketball-data/coverage/page.tsx` | gated |
| Web | `/owner-hq/campaigns` | `app/owner-hq/campaigns/page.tsx` | — |
| Web | `/owner-hq/growth` | `app/owner-hq/growth/page.tsx` | — |
| Web | `/owner-hq/launch-readiness` | `app/owner-hq/launch-readiness/page.tsx` | — |
| Web | `/partners` | `app/partners/page.tsx` | gated |
| Web | `/player-market` | `app/player-market/page.tsx` | errors, access, gated |
| Web | `/players` | `app/players/page.tsx` | loading, errors, gated |
| Web | `/players/[id]` | `app/players/[id]/page.tsx` | loading, access |
| Web | `/pre-sign` | `app/pre-sign/page.tsx` | errors, access, gated |
| Web | `/privacy` | `app/privacy/page.tsx` | forms, access |
| Web | `/privacy-center` | `app/privacy-center/page.tsx` | loading, gated |
| Web | `/profile` | `app/profile/page.tsx` | loading, errors, access |
| Web | `/reel-submissions` | `app/reel-submissions/page.tsx` | gated |
| Web | `/reels` | `app/reels/page.tsx` | gated |
| Web | `/reset-password` | `app/reset-password/page.tsx` | forms, loading, errors |
| Web | `/reviews` | `app/reviews/page.tsx` | loading, errors |
| Web | `/scam-alerts` | `app/scam-alerts/page.tsx` | — |
| Web | `/search` | `app/search/page.tsx` | forms, loading, errors, gated |
| Web | `/settings` | `app/settings/page.tsx` | errors, access |
| Web | `/signup` | `app/signup/page.tsx` | — |
| Web | `/signup/complete` | `app/signup/complete/page.tsx` | loading, errors, access |
| Web | `/signup/google` | `app/signup/google/page.tsx` | — |
| Web | `/support` | `app/support/page.tsx` | forms, loading, access, gated |
| Web | `/team-dashboard` | `app/team-dashboard/page.tsx` | forms, loading, gated |
| Web | `/team-dashboard/game-submissions` | `app/team-dashboard/game-submissions/page.tsx` | gated |
| Web | `/team-dashboard/staff` | `app/team-dashboard/staff/page.tsx` | gated |
| Web | `/team-hub` | `app/team-hub/page.tsx` | loading |
| Web | `/team-hub/groups` | `app/team-hub/groups/page.tsx` | loading, errors |
| Web | `/team-hub/groups/[teamId]` | `app/team-hub/groups/[teamId]/page.tsx` | forms, loading, errors, access, gated |
| Web | `/teams` | `app/teams/page.tsx` | loading, errors, access |
| Web | `/teams/[id]` | `app/teams/[id]/page.tsx` | loading, errors, access |
| Web | `/teams/[id]/review` | `app/teams/[id]/review/page.tsx` | loading, access |
| Web | `/terms` | `app/terms/page.tsx` | access |
| Web | `/theme-card-audit` | `app/theme-card-audit/page.tsx` | access |
| Web | `/travel-mode` | `app/travel-mode/page.tsx` | loading, errors |
| Web | `/trust-index` | `app/trust-index/page.tsx` | loading, errors, access |
| Web | `/verification` | `app/verification/page.tsx` | forms, loading, errors, access |
| Web | `/watchlist` | `app/watchlist/page.tsx` | loading, errors |
| Web | `/womens` | `app/womens/page.tsx` | loading |
| Web | `/womens/[id]` | `app/womens/[id]/page.tsx` | loading, errors, access |
| Web | `/womens/[id]/review` | `app/womens/[id]/review/page.tsx` | forms, access |
| Web | `/womens/leagues/[id]` | `app/womens/leagues/[id]/page.tsx` | loading, access |

### Shared forms, sheets and modal entry points

- `apps/mobile/components/AlternateIcons.tsx` — dialogs, errors
- `apps/mobile/components/AppleSignIn.ios.tsx` — dialogs, gated
- `apps/mobile/components/AppLock.tsx` — dialogs, loading, errors
- `apps/mobile/components/BookmarkCollections.tsx` — forms
- `apps/mobile/components/chat/AttachmentImagePreview.tsx` — dialogs
- `apps/mobile/components/chat/PrivateGroupChat.tsx` — forms, dialogs, loading, errors, gated
- `apps/mobile/components/ClubBrandStudio.tsx` — forms, gated
- `apps/mobile/components/CoachPlacementFollowUp.tsx` — forms
- `apps/mobile/components/ConversationSafety.tsx` — forms, errors
- `apps/mobile/components/DestructiveActionSheet.tsx` — dialogs
- `apps/mobile/components/EntityCompetition.tsx` — forms, loading, errors, access
- `apps/mobile/components/EntitySchedule.tsx` — dialogs, loading, errors, access, gated
- `apps/mobile/components/FeedDirectoryTagPicker.tsx` — forms
- `apps/mobile/components/FeedDraftTagPicker.tsx` — forms
- `apps/mobile/components/FeedMedia.tsx` — dialogs, loading, gated
- `apps/mobile/components/FeedReport.tsx` — forms, errors
- `apps/mobile/components/FeedSharePanel.tsx` — forms, loading, errors
- `apps/mobile/components/GameChat.tsx` — forms, dialogs, loading, empty, errors, access
- `apps/mobile/components/GroupAccessPanel.tsx` — forms, errors
- `apps/mobile/components/GroupComments.tsx` — forms, loading, errors, gated
- `apps/mobile/components/HoopCamBasketballOverlay.tsx` — forms
- `apps/mobile/components/HoopCamFeedPublisher.tsx` — forms, errors, gated
- `apps/mobile/components/HoopCamPhotoStudio.tsx` — forms, errors
- `apps/mobile/components/HoopCamTextEditor.tsx` — forms
- `apps/mobile/components/HoopCheckCamera.native.tsx` — dialogs
- `apps/mobile/components/HoopGroupsChannels.tsx` — forms, dialogs, loading, errors, access, gated
- `apps/mobile/components/HoopHelp.tsx` — forms
- `apps/mobile/components/IdentityTagPanel.tsx` — forms, gated
- `apps/mobile/components/IntelligenceGuide.tsx` — forms
- `apps/mobile/components/LeagueDirectoryScreen.tsx` — forms, dialogs, loading, empty, errors
- `apps/mobile/components/LeagueStandings.tsx` — forms, loading, errors, gated
- `apps/mobile/components/MarketAlertsPanel.tsx` — forms, loading, errors
- `apps/mobile/components/MfaChallenge.tsx` — forms, errors
- `apps/mobile/components/ModerationAppeal.tsx` — forms, errors
- `apps/mobile/components/NativeCaptcha.tsx` — dialogs, gated
- `apps/mobile/components/NativeClubClaim.tsx` — forms, gated
- `apps/mobile/components/OfficialReply.tsx` — forms, gated
- `apps/mobile/components/OwnerOperations.tsx` — forms, dialogs
- `apps/mobile/components/PhotoStories.tsx` — forms, dialogs, gated
- `apps/mobile/components/PlayerMarketPanel.tsx` — forms, loading, errors
- `apps/mobile/components/PlayerPassport.tsx` — dialogs, errors, gated
- `apps/mobile/components/PremiumOfferCompare.tsx` — forms
- `apps/mobile/components/PremiumTalentWorkbench.tsx` — forms, gated
- `apps/mobile/components/PrivateContractCountdown.tsx` — forms
- `apps/mobile/components/PrivateVideoCapture.tsx` — forms, dialogs, loading, errors
- `apps/mobile/components/RecruiterMarketPanel.tsx` — forms, loading, errors
- `apps/mobile/components/ReferenceCourt.tsx` — forms
- `apps/mobile/components/ScopedFanGroupComposer.tsx` — forms, access, gated
- `apps/mobile/components/ScopedFanGroupMembership.tsx` — dialogs, access, gated
- `apps/mobile/components/ScopedFanGroupPhotoComposer.tsx` — forms, access, gated
- `apps/mobile/components/ScopedFanGroupVideoComposer.tsx` — forms, access, gated
- `apps/mobile/components/ShareSheet.tsx` — dialogs, errors
- `apps/mobile/components/Sheet.tsx` — dialogs
- `apps/mobile/components/StaffReelModeration.tsx` — forms, errors, gated
- `apps/mobile/components/TabBar.tsx` — dialogs, loading
- `apps/mobile/components/TeamDirectoryFilters.tsx` — forms, dialogs, loading, errors
- `apps/mobile/components/TeamDirectoryScreen.tsx` — forms, dialogs, loading, empty
- `apps/mobile/components/UsernameField.tsx` — forms
- `apps/mobile/components/VerifiedClubRoster.tsx` — forms, errors
- `apps/mobile/components/WomensClaimHandoff.tsx` — dialogs, loading, gated
- `components/ClubBrandStudio.tsx` — forms, loading, gated
- `components/HoopChatCourtside.tsx` — forms, loading, errors, gated
- `components/HoopFeedIdentityPanel.tsx` — forms
- `components/HoopGroupsManage.tsx` — forms, errors
- `components/HoopHelp.tsx` — forms
- `components/IntelligenceGuide.tsx` — forms
- `components/ManagerGameSubmissions.tsx` — forms, loading
- `components/MfaSession.tsx` — forms, loading, errors
- `components/OwnProfilePostsGrid.tsx` — forms, loading, errors
- `components/PlayerJourney.tsx` — forms, loading, errors, access
- `components/PlayerMarketPanel.tsx` — forms, loading, errors
- `components/PremiumTalentWorkbench.tsx` — forms
- `components/PrivateGroupChatWeb.tsx` — forms, loading, errors, gated
- `components/PublicBusinessInquiry.tsx` — forms, gated
- `components/RecruiterMarketPanel.tsx` — forms, loading, errors
- `components/ScopedFanGroupPhotoComposer.tsx` — forms, access, gated
- `components/SearchBar.tsx` — forms
- `components/TeamFanGroupEntry.tsx` — forms, access, gated

<!-- INVENTORY END -->
