# Android App Links release gate

The website association is disabled until `HOOPCHECK_ANDROID_APP_LINKS_ENABLED=true`
and `HOOPCHECK_ANDROID_PLAY_SIGNING_SHA256` contains the certificate fingerprint
verified under Play Console → App integrity → App signing key certificate for
`online.hoopcheck.app`. Do not use an upload or debug certificate.

**Do not enable this with the currently distributed broad intent filter.** That
filter advertises all paths at `hoopcheck.online`, including browser-only auth,
referral and account recovery. Verify a narrower native intent contract and
evaluate installed versions before associating the domain. After activation,
confirm HTTPS JSON without redirects and test external taps for supported paths
and browser-only exclusions on physical Android.

The next native archive replaces the domain-wide filter with literal paths for
existing directories, search, Feed posts and Reels. Directory detail links and
Market opportunities still use the browser on Android; don't advertise them as
native. The association is not enabled for older broad-filter archives.
