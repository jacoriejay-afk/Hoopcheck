# Approved HoopCheck appearance bundle

Source of truth: the owner's `hoopcheck-theme-bundle-verbatim-2026-12-17.zip`, its working preview, and the exact extracted variables in `src/native/bundleThemeTokens.ts`. The separate token-summary panel rounds some translucent fills; native cards use the exact CSS token where supported.

- **Themes:** Asphalt, Night Court, Playground, Mixtape. Asphalt has four treatments: Standard, Light, Darker and Alternate. Device following remains available for existing installations. Fresh installs default to Standard. Existing stored values keep their meaning.
- **Layout:** existing native Home, Team and Player routes retain existing authorization and data. Home has the Asphalt-only profile panel shown in the attachment. The other looks use the same native canvas and component system, with their supplied textures, fonts and radii.
- **Imagery:** source textures in `assets/appearance/bundle` are the supplied preview layers; the three Asphalt mode files bake the bundle's texture-filter settings. Use the existing official wordmark, approved team badges/photos or fallbacks. The demo characters, scores, counts, claims and placeholder marks do not become app data.
- **Contrast:** keep source tokens exact in the token table. A few small-text foreground pairings use contrast-safe ink, and functional modal/input surfaces are opaque. Native platform insets and text scaling remain responsive.
- **Scope:** the selector is available without a paid tier or other permission changes. The choice persists on-device. No settings database or account entitlement changes, native build, merge or deployment.

Review the same Home, Search, Player, Team and Feed views with real accounts on a signed iPhone and Android build before public release. Test native glass, phone safe areas, keyboard, and font scaling.
