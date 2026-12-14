# HoopCheck brand moments

The renderer is the Expo SDK 54-compatible `lottie-react-native@7.3.1` (see Expo's SDK 54 bundled modules list). Both clips are local, shape-only orange accents under 550 ms. The mark itself comes directly from the existing approved light/dark PNGs. The artwork is decorative and does not introduce new screen reader text, touch targets, or a signal that a request succeeded before confirmation.

Reduced Motion and Expo Web display the same static mark. Native clips play once, do not loop, and never run in the splash. Do not publish an update containing this native dependency to existing binaries that do not contain it.

When a private native candidate is authorized, verify on iOS and Android:
- Alerts: no decoration during loading, error, offline or search/category filtering. A confirmed empty default inbox briefly shows the orange accent, with the same existing copy and CTA.
- Search: show the accent once for a confirmed initial result set with no matches or additional pages.
- HoopGroups: show the accent only for an online, unfiltered, entirely empty discovery page, not inactive features or private histories.
- Arena self check-in: show the accent only after an explicitly submitted, successful server response while the same user still owns the display. History reads, retries after error, and draft creation must not celebrate.
- With OS Reduce Motion enabled, each mark is visible without movement. In light and dark modes, confirm the correct bundled art and compare at enlarged text size.
- HoopFeed: only a verified ordinary-feed empty state, never loading, offline, error, gating, Explore, Saved, or media failure.

Native splash, review/group-creation confirmations and prediction-win animations remain outside this optional pass. The app does not wait for an animation to mount or finish.
