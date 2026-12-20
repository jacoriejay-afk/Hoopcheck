# First-open and permission choreography source audit

Baseline reviewed: `fedae7e83cdc751b636eca04cf8beed9a9b72b51`.

- **Implemented in this patch:** context-only HoopCam camera and mic access, one OS camera request in flight, no repeat alert after denial, Settings recovery, permission readback on foreground. Capture, silent video and device permission policy remain intact; photo-only capture still does not request the mic.
- **Already in source:** Welcome and native account creation/sign-in have no media permission asks. The photo-only library picker requests no broad permission; video access, when required, is requested from the gallery flow. The native current-team profile step can be skipped and is not official roster or review verification.
- **Not implemented:** an authenticated once-only leagues/countries/teams interest picker and persistent interest-to-Home bridge were not found. No privacy-safe deferred-install link provider or payload bridge was verified. Scope needs those real inputs; do not invent follows or store trust tokens in install links. The app rating success hook and advisory-only update/compatibility pathway were not located in first-open source. Silent recovery after reinstall depends on OS keychain and needs device evidence.
- **Held:** push is not changed. When approved separately, notification permission can be offered once after a genuine first-value action, with a Settings-only path after rejection. No game-chat change.

Activation: off / unchanged. Device acceptance: not measured. On a clean device, check no OS asks across all signup views, then deny camera/mic at first contextual use, confirm no new OS sheets on re-entry, grant in Settings and return without losing the view. Test both platforms and both Asphalt Standard and Light.
