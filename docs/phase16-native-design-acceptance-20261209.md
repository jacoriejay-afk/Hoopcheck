# Phase 16 isolated native design candidate

Baseline: a69df3e9a23c525ee3209281e834b1bc1d35b01a. Presentation-only patch: shared input/chip typography and accessible card state, navigation font token, 10 route/component style harmonizations, and removal of hard text truncation on tab labels and player profile names. The prior authentication, media, billing and feature-release controls are unchanged. Preview deployment is disabled for this branch. This candidate is not a merge or release authorization.

Acceptance: full Mobile App Checks on the exact draft head; review existing native-web fixture captures at normal and compact widths; obtain matched renders for every screen from the full 59-screen route inventory, including protected states, overlays, light/dark/midnight, large text and physical iOS/Android acceptance. A held feature must not be enabled merely to capture it. Reconcile overlapping functional candidates before final integration. No EAS build, production migration or release. Build 24 HOLD.

## Exact-head visual follow-up

Commit 9fdfeee9fc07fadd6562020b872a8c9d7c1398a3 passed all four PR workflows (Mobile App Checks run 48334810495, native-browser-regressions artifact 16300995781, default-contract-browser-evidence artifact 16301160568). All 71 captures reviewed as synthetic browser evidence, not native-device proof. Player name wraps fully in the fixture; selected HoopFeed label splits at 320px in group captures. Follow-up: shared compact label sizing and explicit browser assertion for the selected tab. New head requires fresh CI and capture review. Full route, role, theme, scroll-state and physical-device acceptance remain pending. No production activation.
