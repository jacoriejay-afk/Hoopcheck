# HoopCheck mobile editorial visual review

Presentation-only follow-up to the typography candidate in PR #1485. The same routes, displayed copy, buttons and handlers, navigation, provider gates, roles, entitlements, billing prices, and data contracts stay in place. Web styling, identity artwork, app and store versions, and startup assets are untouched.

## Shared components restyled

- **Entry theme, BrandHeading, ScreenIntro:** black/near-black, white and orange, with a defined display scale and Barlow for reading and actions. Headings retain language-appropriate fallbacks and text scaling.
- **GlassCard, PressableCard, Button, Input, Chip, SectionHeader:** open sections and flat rows, hairline rules, distinct action and input treatments, and existing minimum control heights. Legacy exports remain intact for callers.
- **GlassSurface, OrangeIdentityHeader, Sheet, Reveal:** dark glass stays in shared navigation (including the appearance control’s example); sheets use an opaque surface and retain their dismissal rules. Restrained transitions respect Reduce Motion.
- **HomeWelcomeBanner and HomeCourtside:** open masthead, larger hierarchy and court detail, no contained content glass.
- **ReferenceCategories, ReferenceSearchField, ExploreLinks, DirectoryCrest, TeamDirectoryScreen and LeagueDirectoryScreen:** open directory rows and larger unboxed monograms when an official crest does not load.
- **EntityHero, TeamReferenceHero, TeamReferenceTabs, NativePlayerSocialStats, PlayerCareer:** profile and competition mastheads, typeset stats and editorial tab rules; existing official artwork and controls.
- **GroupCourtside, HoopGroupsChannels, ClubPlayerReviews and HoopWorld:** open group, review and discovery sections; section rules instead of nested panel frames.

Route-specific layouts were also restyled for HoopFeed, HoopChat, Alerts, account and settings, directory discovery, and authentication.

## Evidence boundary

The private screenshot comparisons use the same isolated, synthetic records and viewport for both candidates, never live account data. Expo Web renders real application code but is not an iOS or Android visual sign-off. Expected feature-gated redirects are retained and must not be counted as independent screen renderings. Non-default roles, deeper modal states, platform-specific keyboard/gesture behavior, and physical-device acceptance remain distinct from this fixture coverage. No release build, deployment, OTA or merge is part of this change.
