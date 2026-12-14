# Alive & Fast · B: Motion

**Review only. Android acceptance is open.** Stacked on Workstream A, draft #1382 at `f805a138f224111152e193139841ab16e728cd7a`. This is not authorization to build, merge, publish or deploy.

- Press, selection, drag and feedback use the existing Reanimated, Gesture Handler, Expo Haptics and native stack. Release and tap target behavior is unchanged. Native card visuals press to 0.98 without changing their hit area. The active dock icon crossfades in place; peer screens do not slide. Details use the native stack and supported back gestures; Reduce Motion skips transitions.
- A Check tap can give one light, preference-gated haptic. A real server acknowledgment is required for the Check celebration and visible count-motion; no optimistic Check behavior was added. Up to three initial visible Feed cells can settle once without opacity or layout movement; recycled, measured or already-scrolled cells do not replay. Protected Reels retain their existing authorization and accessible play controls; a ready visible player also accepts a single tap. There is no existing in-player Check to reuse, so double-tap Check was not added.
- Shared sheets use the existing gesture/spring with a dedicated handle, explicit close, and busy-state dismissal guards. Native pull gestures on Home, the ordinary Feed and the Game Hub can show the existing HoopCheck mark; the native refresh operation is unchanged. Route-specific skeletons stop motion on blur; profile numbers fade in as their real values, and Stories signal selection without inventing a duration or automatically advancing.
- **LIVE-2 note:** new and existing Scoreboard decorative motion now additionally requires a real provider receipt strictly under five minutes old, active view, verified LIVE status, and motion enabled. The inherited primary-provider label can still accept an older receipt under its existing policy. This workstream does not change the label, scoring, standings, or provider rules; flag that separate product discrepancy before release.

## Animation inventory

No React Native core `Animated`, `LayoutAnimation` or `PanResponder` imports were found in first-party mobile app/component/source files. Navigators and OS controls use platform animation; the checked first-party motion uses Reanimated CSS transitions, shared values or the existing Gorhom spring. Existing timers for delayed loading indicators, polling, deadlines, and media authorization are JS coordination, not frame loops. Ordinary Pressable callbacks and actual network operations still use JS; local tests do not prove first-frame input latency on a busy device. Third-party internals are not part of this source inventory.

## Acceptance gate

1. Use a separately authorized compatible Android test build and physical mid-range device. With HoopFeed loading more data, tap Check. Record whether the press responds, haptic fires once, and only a real confirmation changes the count. Repeat with motion reduced, vibration off, and a failed check. No faux optimism or live score generation.
2. Record Home → Profile → Team → Game Hub → back on a test account. Review frame-by-frame for blank flashes; peers stay still and back gestures retain normal behavior. Check light/dark and the device's Reduce Motion setting on the same candidate.
3. Drag and release the shared handle slowly and with a short fast flick; confirm keyboard/forms and scrolling do not grab the handle and a busy operation cannot be dismissed with backdrop, drag, or Back. Try the accessible Close action and a single tap on authorized active Reel playback.
4. Keep Workstream A's separate FPS/scroll acceptance open and stop before D. Automated or browser evidence is not the physical-motion gate.

B changes JavaScript only and does not change native dependencies or configuration. The **stacked candidate** is still **BUILD** for testers running an older binary that lacks A's Expo Image dependency. No OTA was prepared or published.
