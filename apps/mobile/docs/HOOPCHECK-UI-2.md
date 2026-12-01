# HOOPCHECK-UI-2 — Native redesign candidate

The candidate introduces a more editorial, sport-specific visual identity: restrained surfaces, navigation, Home, discovery, feed, market, club and league identity, player portfolio, review form, Trust Index, scoreboard, chat, community, membership and account presentation. Existing orange branding and three themes are retained. No new assets/dependencies, permission changes, routes, payment behavior or data changes are intended.

HoopReels remains behind the existing provider hold. Only its unavailable state has been restyled; activation and immersive playback are not part of this candidate. Individual screens may still require visual refinement; this is not a signed or device-tested release.

## Acceptance — pending
- Exact-head typecheck, lint, unit and native UI tests. Compare changes with QA, verify no functional regression.
- Compare the tested build and candidate on iOS and Android, small and large devices, Light/Dark/Midnight, large text, reduced motion and reduced transparency.
- Verify no clipped names, unreadable labels, overlapping safe areas, hidden tabs or inaccessible controls.
- Exercise each role, tier and existing feature gate; review real and empty/error/loading states. Verify current memberships, moderation, trust score values, consent and privacy boundaries unchanged.
- Settings, live game detail, recruiter workflow, job alerts and Passport preview received follow-up visual refinements. Capture owner-approved before/after screenshots. Do not declare complete without device acceptance.
- Initial Mobile App Checks stopped at npm audit (one moderate vulnerability); vendored provenance passed. Audit failure reporting is improved without changing the audit exit condition or dependency versions. Remediation and full exact-head validation are still required.
- No production migration, paid build, store submission or merge authorization implied.
