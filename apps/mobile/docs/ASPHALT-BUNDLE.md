# Approved HoopCheck appearance

HoopCheck ships the Asphalt family only: **Standard**, **Light**, **Dark**, and **Alternate**. Dark is the bundle's former Darker mode. The existing persisted Asphalt IDs stay unchanged. Devices with stale System or experimental non-Asphalt selections fall back safely to Standard; this does not affect haptics, lock, membership, or account data.

- The supplied asphalt textures, official wordmark, and Oswald and Archivo fonts stay. In Settings and the signed-out Appearance page, four accessible swatches show the mode before selection. The selector remains usable at large text sizes.
- The rounded iOS-style Home header and navigation dock use the project's existing Liquid Glass implementation where the runtime supports it, with legible fallback materials when it does not. On iOS the bottom dock uses adaptive native material with no heavy court wash. Home, Explore, HoopFeed and Profile scroll behind it with enough clearance for the final row. Other routes keep dedicated dock space so fixed controls are not covered. The browser shows a translucent approximation; Android and reduced-transparency retain legible fallbacks. Navigation routes, permission checks, and actual data do not change.
- No other appearance families, sample leaderboard, or fictitious scores are shipped. No native dependencies, account-sync migrations, build, OTA, or deployment.

Physical-device acceptance is still required for iPhone and Android safe areas, text sizing, destination touch targets, real native glass, and launch readiness.
