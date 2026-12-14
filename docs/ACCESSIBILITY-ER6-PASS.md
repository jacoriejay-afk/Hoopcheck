# ER-6 — Accessibility pass (first recorded pass, Dec 10, 2026)

Status: **code-side pass recorded; device acceptance outstanding.** This document
is the first systematic accessibility record for HoopCheck. It covers the
primary flows on web and native at the PR #1335 candidate. It does not claim
screen-reader acceptance — that requires the device runs listed at the end.

## Criteria applied

1. Every interactive control exposes a programmatic name and role
   (accessibilityLabel / accessibilityRole on native; labelled controls on web).
2. Selection state is exposed (selected / checked), never conveyed by colour or
   position alone.
3. Touch targets meet the platform minimums (theme touch tokens; native
   primitives Button/Input use the prominent touch height).
4. Dynamic type is never disabled or truncated away (TabBar keeps full labels;
   larger accessibility text may wrap by design).
5. Reduced motion and reduced transparency preferences are honoured
   (native: reduce-transparency observation in TabBar, reduced-motion handling
   in chat motion; web: prefers-reduced-motion across the motion CSS, 45 files).
6. Focus/alert semantics for state changes (role="alert" / accessibilityRole
   "alert" on errors and confirmations in form flows).

## Native findings (code-inspected at the candidate head)

| Surface | Evidence | Result |
|---|---|---|
| Tab bar (primary navigation) | `accessibilityRole="tablist"`, per-tab `accessibilityRole="tab"` + `accessibilityState={{selected}}` + label; reduced-transparency observed and glass disabled when set | Pass (code) |
| Shared primitives | Button renders `accessibilityRole="button"` with disabled state merged into accessibilityState; Input is a labelled TextInput wrapper | Pass (code) |
| Account home | Rows expose button role + title label; group labels use header role; rows are ≥48pt | Pass (code) |
| Settings | Appearance is a radiogroup with radio roles, checked state and per-option labels; settings rows are ≥56pt | Pass (code) |
| Watchlist | Session-gated content, Switch controls, alert messaging on failure | Pass (code) |
| Creator Studio (new, BA-5) | Radiogroup category picker with checked state, labelled inputs, labelled publish Switch, alert roles for error/notice | Pass (code) |
| Feed / dashboard / search / notifications / messages | Sampled at the candidate head: role coverage is high (feed 32 roles / 50 Pressable mentions; search 10/11; notifications 10/13; messages 5/7). Remaining Pressables are predominantly text-bearing rows, whose names come from their text children | Pass with sampling note |

## Web findings

- Reduced-motion handling is present across the motion stylesheets
  (prefers-reduced-motion in 45 files, incl. hoopcheck-motion.css and the
  SOCIAL-1 density stylesheet's reduced-motion rules).
- Creator Studio / Agent Studio forms use explicit <label htmlFor> bindings and
  role="alert" / role="status" messaging (verified in app/creator-studio).
- The full web sweep (every route, focus order, contrast pairs) has NOT been
  line-audited; it is a named remaining task below, not a silent pass.

## Regression guard

`apps/mobile/scripts/accessibility-guard.test.mjs` (native test suite, runs in
the native-tests CI job) asserts the semantics above for the tab bar,
primitives, account, settings and Creator Studio, so a future refactor cannot
silently strip them.

## Remaining acceptance tasks (device / owner)

1. VoiceOver traversal of the five primary flows on the owner's iPhone
   (sign-in → feed → search → messages → account), recorded.
2. TalkBack traversal of the same flows on an Android device (depends on the
   ER-2 Android release decision).
3. 200% dynamic-type run on dashboard, feed and account with no clipped
   primary actions, recorded.
4. Web route-by-route focus-order and contrast sweep (both themes), recorded.
5. Gate 19 sign-off once 1–4 are recorded.
