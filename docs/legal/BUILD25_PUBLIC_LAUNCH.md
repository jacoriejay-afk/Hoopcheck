# Build 25 — final public-launch candidate
Owner direction 2026-12-13: begin public-launch workstream now, separate from Build 24. Build 25 is the intended first public release; not authorization to submit, merge, deploy, change live billing or enable countries.

Baseline: provisional Build 24 consolidation cb5eb00fa7df8c0ef20c4303bc86682877807409. Build 24 not yet merged as of preparation. Reconcile onto accepted production main before final acceptance. Preserve existing functionality, prices, membership tiers, activation holds and migration history. Do not restart completed audits.

## Closure register
| Gate | Evidence required | State |
|---|---|---|
| PL-01 | Accepted Build 24 lineage and SB-1/security evidence | Pending |
| PL-02 | Website/iOS/Android end-to-end core feature parity; disable unaccepted features | Pending |
| PL-03 | Signed-device purchases, restore, renewal, cancellation, refunds, regional prices and entitlement checks | Pending |
| PL-04 | Web/native policy parity and legal review | First draft implemented; pending review |
| PL-05 | Privacy data map, provider inventory, consent/rights, transfer and retention review | Pending |
| PL-06 | Actual account deletion and export, Apple revocation, Google web deletion entry | Public entry implemented; fulfillment held |
| PL-07 | Reports, block, moderation, appeals, 18+ enforcement, child safety | Published standards candidate and report entry implemented; operations unverified |
| PL-08 | 19-language coverage, regional formats, RTL, accessibility, honest listing | Pending |
| PL-09 | International club directory, search and recruitment safeguards | Pending |
| PL-10 | Store developer verification, trader status, privacy/data safety, ratings, approved territories | Owner/console evidence |
| PL-11 | Store listing screenshots, descriptions, reviewer accounts, support links | Pending |
| PL-12 | Regional performance, crash monitoring, support and incident response, backup recovery | Pending |
| PL-13 | Exact-head mandatory CI, unsigned native builds, signed candidate device acceptance | Pending |
| PL-14 | Owner/legal approval, eligible market list, App Review/Play approval, controlled public release | Held |

Reference: docs/legal/INTERNATIONAL_LAUNCH_READINESS.md. Reuse closed evidence where the exact code and operational state remain valid. Do not mark gates passed based on file existence.

## First implementation
Draft Google Play billing privacy, cancellation/refund and deletion disclosures in canonical website policy and synchronized native snapshot. Clarify USD reference prices versus actual checkout price. No pricing or feature flag changes. Legal review required before publication; retain existing published effective date until approved revision is scheduled. Actual provider data map and regional requirements remain open.

## Public privacy and safety entry points (candidate only)
- Proposed public URLs /delete-account and /child-safety, linked from public policies and sitemap. Existing verified-account request flow reused; no deletion flags or legacy destructive endpoint changes.
- Child safety report prefill routes into existing high-priority security support queue. Existing copyright contact address reused as proposed fallback, but owner must confirm monitoring, designated safety contact, trained escalation and reporting process before submission. Public availability and reporting end-to-end remain unverified.
- Blocking evidence: legacy deletion API returns 409 and newer request endpoint/worker remain gated. The landing page is not evidence of actual erasure. Before launch, test owner isolation, reauthentication, cancellation independence, provider revocation, deletion/export fulfillment, receipts, retention exceptions and external access.
- Policy references: https://support.google.com/googleplay/android-developer/answer/13327111 ; https://developer.apple.com/go/?id=ar-ad-support ; https://support.google.com/googleplay/android-developer/answer/14747720 .

## Phase 2 — Apple provider revocation hardening
The reviewed Apple revocation adapter already exists; its production composition and scheduler remain unavailable. Hardened the adapter to validate the SHA-256 digest of every encrypted credential before dispatching any provider call, snapshot credentials, recheck worker lease after provider response and around final reconciliation, and require the exact documented HTTP 200 response before acknowledging revocation. Added regression tests for malformed digests, stale leases and non-final HTTP status. No provider secrets or real accounts touched. PL-06 remains open: full worker composition, production-compatible disposable schema rehearsal, provider and storage coverage, relay-only completion-contact reconciliation and actual fulfillment evidence are required. No activation authorized.

## Phase 3 — Integrated deletion composition (review only)
Added a scheduler-callable composition for the existing Apple revocation, session blocking, storage removal, export scrub/review retention, approved private rows, Arena, Auth deletion and completion delivery adapters, with explicit Mux prepare/scrub and external absence checks. A second disabled-by-default server switch guards claims and effects. All unresolved data categories must have reviewed residual effects and durable independent proof; composition does not provide those production adapters or declare their scope complete. No scheduler, secrets, migrations, real provider calls or flag activation. PL-06 remains open pending residual effect implementations, full freeze proof, retention/legal approval, relay contact handling, disposable current-schema rehearsal and CI. Added offline registration and disabled-state tests.

## Phase 4 — Export request and activation-boundary hardening
Bounded UTF-8 JSON body reads to 1024 bytes under a request deadline; reject invalid content types, malformed bodies and oversized streaming bodies before RPC dispatch. Recheck fulfillment/media/range switches before owner proofs, storage access and response delivery. Export worker rechecks global enablement before secondary media inventory. Added three synthetic input regression tests; full runtime and current-schema acceptance not yet established. Existing export scope intentionally incomplete; no legal retention period or new scope invented. PL-06 remains open.

## Phase 5 — Independent known-record verification and isolated acceptance
Added service-only, step-10 fenced SQL proof of absence across 18 known owner-linked categories, requiring matching freeze and policy-bound export/review/Reel receipts. Worker invokes this proof before independent residual/provider verification. This is read-only with respect to user data and explicitly partial; missing schemas, unexpected drift or unresolved owner rows stop completion. Added a disposable synthetic PG17 fixture plus offline privacy test workflow. Existing retention proposal is not an approved policy: no durations or purge activation changed. Actual production-current schema rehearsal, full owner-linked inventory, external provider absence and operational/legal sign-off remain necessary. PL-06 held.

## Phase 6 — Main reconciliation and isolated acceptance
- Previous exact candidate 186d7f86981355fdcd6fe2bf4d223fecc9442211 passed both offline and synthetic PG17 jobs in Actions run 49129316799. This does not establish production-current schema or complete fulfillment.
- Production main observed at 54b34ec1e9203a43286d1730330c252624a5fe25; transplant the 27 privacy package files only, preserving main's existing code and deployment config. Separate icon candidate cb5eb00fa7df8c0ef20c4303bc86682877807409 failed its own acceptance (49124032330); not imported or discarded. It requires independent correction/reconciliation.
- Existing six-table private preference cleanup RPC now required in step 8 before remaining-row effect. Existing step-10 proof verifies corresponding rows. No approval seeded or activation performed.
- Isolated exact-head CI required again for this reconciled candidate. Retention approval, full residual/provider adapters, current-schema acceptance, verified completion contact and actual fulfillment still outstanding. PL-06 remains open.

## Phase 7 — Regional billing presentation
Reconciled privacy run 49129907040 passed both jobs at 73170dfd. Added 19-language reference-price and provider-price disclosures, explicit USD currency codes and selected-language formatting on web, with provider display prices unchanged on native. No checkout currency conversion, price changes, trial or entitlement changes. Android Play billing remains held/sandbox. Copy requires linguistic/legal review; full localization, regional provider acceptance and privacy fulfillment remain open. Added offline currency/copy test, updated affected comparison/native test harnesses. Re-run exact-head acceptance; full React/browser and device tests remain required.

## Phase 8 — Account and purchase localization
Prior exact-head isolated CI run 49130464074 passed for c7981e2b. Added 19-language shared privacy request labels (web/native), password recovery button states (web), and provider-price purchase confirmation templates (iOS), with localized web privacy request dates. Native request selection remains available via accessibilityState.checked. Canonical request values and provider prices unchanged. Translation linguistic review, remaining auth errors/social/notification/privacy copy, full RTL/device and runtime acceptance remain open. No changes to purchase availability or deletion flags.

## Phase 9 — Notification and social inbox localization
Exact-head Phase 8 isolated acceptance run 49131752247 succeeded. Added 19 localized alert keys across 19 languages (361 entries), shared between web and native. Localized notification filters, inbox tab labels, empty states, loading/retry controls, dates, and selected accessibility labels. Added scoped RTL direction on both notification surfaces; original notice titles/bodies and canonical filter IDs unchanged. Existing alert authorization, paging, routing, push flags and message content preserved. Full HoopFeed, HoopGroups, HoopChat, HoopReels localization, remaining errors and device RTL acceptance still open. No activation or deployment.

## Phase 10 — Confidential social reporting localization
Exact-head Phase 9 isolated acceptance run 49135404939 passed. Added shared report controls, category display labels, submission confirmations and retry warnings in all 19 languages (266 entries). Existing canonical English category prefixes, user-entered evidence, authenticated report boundaries, target checks and security ticket insertion unchanged. Existing shared safety warning reused on both platforms. Full social composer, group management, chat and camera localization plus linguistic/physical-device acceptance remain open. No production changes.

## Phase 11 — Composer and sharing localization
Exact-head Phase 10 isolated run 49136090966 passed. Added 361 localized entries (19 controls in 19 languages), wired to website/native composer actions, source disclosure labels, and native share/repost panel controls. Improved minimum native composer touch heights. Canonical disclosure tags, original content, posting and tagging permissions, safety screening, authenticated sharing and repost behavior unchanged. Full instructional/error copy, web sharing parity, group/chat/HoopCam/Reels coverage, language and device review remain open. Existing English-centric screening is not validated for all supported languages. No activation or deployment.

### Phase 11 reconciliation — Reel audio controls
Concurrent Phase 11 composer/share work advanced the acceptance branch to 47469f8a102a129e337cfe9eb82273e50b8ef0ab. Preserved that work in full rather than introducing a duplicate translation catalog; merged four additional Reel audio keys in 19 locales (76 entries), using localized percentage formatting and existing silent-export/restore callbacks. New combined catalog contains 23 keys per language (437 entries). Re-run isolated CI. No production changes.

## Phase 12 — Community access and moderation localization
Phase 11 reconciled exact-head run 49141281378 passed. Added 23 group-access labels in 19 languages (437 entries), wired to website/native invitation, private community/channel creation, membership, roster, role management, ban and moderation controls. Invitation dates localized; original group names, message evidence, server actions, role gates and confirmation behavior unchanged. Remaining instructions, destructive confirmation prose, chat customization, HoopChat and HoopCam localization and full device/linguistic review remain open. No activation or deployment.

### Phase 11 continuation — Group entry and Reel audio safety copy
Prior exact-head isolated CI run 49141281378 succeeded for 6a234b296877369fd0e8b9807e66e9bcbe81fd79. Added five display-only keys across 19 languages (95 entries); shared group tagline on web/native, native group discovery and invalid-link labels, and both native Reel audio preview and rights disclosures. Existing gates, callbacks, routing and canonical values unchanged. Source regression assertions added; exact-head CI, full runtime, linguistic review and rendered-screen acceptance pending. Group management, chat, camera and remaining composer/Reels localization remain open. No production changes.

## Phase 12 — Private conversation safety localization
Prior exact-head isolated CI 49143099346 passed at 75b3a5ec. Added 9 shared conversation safety keys across 19 locales (171 entries) to web and native report/block controls, confirmations, retry notices and accessible labels; reused existing translated report reason and submit controls. Canonical staff ticket subject, evidence, user IDs, authorization, block confirmation and report length checks remain unchanged. Added source regression test to isolated workflow. Exact-head CI, runtime/RTL, linguistic and rendered-screen acceptance pending. Remaining messaging/attachments, group management, camera and Reels work open. No production changes.

## Phase 13 — Native camera editor localization (partial)
Prior exact-head isolated CI 49149647881 passed at f30d1489. Added nine camera editor keys in 19 locales (171 entries), applied text editor labels, drawing open/close and clear actions, and preview error copy; drawing buttons wrap. Explicit localized warning describes existing ASCII-only overlay restriction before text entry. Existing native input validation, renderer, edit receipts and publication logic unchanged. Added source localization checks and existing HoopCam edit/text regression tests to isolated acceptance. Full Unicode overlay support requires coordinated JS/iOS/Android validation and on-device font/render verification; remaining camera controls, recording, publishing and Reels work open. No production changes.

## Phase 13 — Chat appearance and message actions
Both the Phase 12 group-access candidate (49143055919) and newer concurrent safety candidate f30d1489 (49149647881) passed isolated CI. Continued from the newer branch head, preserving all prior work. Added 17 controls across 19 languages (323 entries) for web group chat appearance, web HoopChat and native message actions. Stored preference values, delivery and attachment callbacks, acceptance and rejection actions unchanged. Some appearance labels, conversation instructions, error states, HoopCam and remaining RTL/runtime/linguistic review still open. No production activation.

### Phase 13 reconciliation
Preserved concurrent HoopCam editor package at 637f0b04f555b2acc4e424700ce084496b9f0e55; imported five non-overlapping chat implementation/test files and combined the workflow and register. Exact-head combined acceptance required. No force push or production change.

## Phase 14 — Camera capture controls (partial)
Prior reconciled exact-head CI 49150093602 passed at f7736615, preserving both camera editor and concurrent chat localization. Added 16 camera capture keys in all 19 locales (304 entries), covering permission intro and action, device settings, flip/zoom, photo/video selection, shutter labels, recording gesture guidance and audio toggle. Capture mode buttons wrap. Existing permission requests, capture limits, microphone gating, gestures, release and cleanup logic remain unchanged. Extended isolated source regression test. Remaining camera errors, flash/timer labels, editing controls, Unicode renderer support and device/RTL/linguistic acceptance remain open; no production changes.

## Phase 15 — Native Reel cover and tag review localization
Prior exact-head isolated CI 49150517407 passed at 8531d7de. Added 19 Reel editor keys in 19 languages (361 entries) for cover selection, preview states, local-only draft/provider thumbnail disclosure, tag review, consent and retry messages. Displayed cover times use locale unit formatting; controls wrap. Canonical milliseconds, provider ownership of published thumbnails, identity tag requests and acceptance gates unchanged. Source regression added to isolated CI. Exact-head CI, native Intl/runtime compatibility, linguistic and rendered-screen acceptance remain pending. Camera filters, trim, Unicode renderer and remaining publication flow copy remain open. No production changes.

## Phase 16 — Studio and scoreboard control localization (partial)
Prior exact-head isolated CI 49150789408 passed at f829f313. Added 20 camera studio keys across 19 locales (380 entries) for sticker section and placement, color/title sections, trim labels/reset, highlight caption, scoreboard and stat editor actions. Playback speed display uses locale numbers. Existing renderer IDs, English baked-in sticker/title art, input and score validation, render receipts and publication gates unchanged. Existing ASCII warning now also appears for the title caption. Added source regression checks. Exact-head CI and native rendering, full option/instruction/error copy, Unicode overlay support and linguistic/visual acceptance remain open. No production changes.

## Camera completion continuation — Capture recovery and accessibility
Prior exact-head isolated acceptance run 49151526658 passed at b12bbd5d. Added 17 camera labels and status/recovery messages across all 19 locales (323 entries), including flash, timer, permission failures, recording/photo failures and localized countdowns. Raw native error strings no longer appear in capture UI; existing capture limits, permission requests, cleanup and native camera actions unchanged. Added regression checks to existing isolated test. Exact-head CI, linguistic/RTL and device acceptance required. Unicode overlay rendering, remaining Reel publication and cross-platform parity remain open. No production changes.

## Phase 17 — Branded export and media draft controls (partial)
Prior reconciled exact-head CI 49151806415 passed at 3140d907. Added 17 keys across 19 locales (323 entries) for branded export consent/actions, draft save/confirmation/failure, previous publication check, cancellation, upload progress and safety check status. Progress display uses locale percent formatting. Preserved original media privacy, receipt verification, uncertain-publication lock, authorization, draft persistence and server gates. Added regression checks. Remaining publication disclosure/error copy, recovery-state text, native device acceptance, Unicode rendering and website parity remain open. No production changes.

## Camera completion continuation — International overlay rendering candidate
Prior exact-head isolated acceptance runs 49151806415 and 49153249840 passed. Preserved all concurrent branded export and Reel draft recovery localization. Added bounded single-line Unicode validation in JS, Swift and Kotlin; explicit native capability detection protects older installed binaries, with legacy ASCII restriction retained when absent. iOS Unicode text uses UIKit attributed rasterization and Android uses StaticLayout bidi shaping with platform font fallback. Existing ASCII rendering, 24/40 UTF-16 limits, receipt text equality, consent, account gates and private branding preserved. Added Unicode notice in 19 locales and automated policy/source checks for Azerbaijani, Greek, Cyrillic, Arabic/Hebrew mixed text, CJK, combining marks and emoji sequences; invalid controls and legacy behavior tested. No proof of pixel parity or native compilation yet; require unsigned native compile and physical-device render comparison before acceptance. Check mixed-direction captions, emoji color, glyph fallback, preview fit, retry and old runtime behavior; remaining rotation, full media parity and runtime acceptance open. No production changes or release builds.

## Phase 18 — HoopCam publisher consent and recovery copy
Prior exact-head isolated CI 49153249840 passed at 24254bcd. Added 18 publication keys across 19 locales (342 entries) to HoopCamFeedPublisher, including separate public source versus private draft disclosure, explicit consent, media-rights notice, caption, publish and recovery outcomes. User-visible raw exception text replaced with localized conservative recovery guidance. Existing receipt/owner verification, journal, uncertainty lock, server gates, consent and publication callbacks unchanged; no production action. Source regression added. Exact-head CI, other media screens, native Unicode renderer and integrated device/visual/linguistic acceptance remain open.

### Phase 18 reconciliation
Preserved concurrent international overlay capability package at 496a410e and combined publisher catalog, tests and register. Exact-head combined CI and native device acceptance required.

## Phase 19 — International trim input and text positioning acceptance
Prior consolidated isolated CI 49154119397 passed at 4dcbc5e4. Added 12 editor controls/status messages in 19 languages (228 entries), including positioning, size, movement and invalid trim guidance. Trim input now accepts comma decimals, Arabic decimal separator, Arabic-Indic, Persian and full-width digits; canonical milliseconds, strict range checks, and render receipt validation remain unchanged. Added localized input regression and existing trim receipt test to isolated acceptance. Text rotation, native compile and physical render comparison, remaining controls, website parity and linguistic/visual review remain open. No production changes or release builds.

## Phase 20 — Capability-gated text rotation candidate
Prior isolated CI 49154859219 passed at 69f6635b. Added bounded 45-degree rotation steps and reset for movable text, preview transform, iOS and Android native transforms, and explicit native capability detection. Unrotated overlays retain the original five-field receipt; nonzero angles add a sixth field and remain bound to exact native receipt equality. Older native binaries do not expose rotation or accept rotated requests. Three control labels localized in 19 languages (57 entries). Added policy/source regression. Existing iOS unsigned compile workflow extended to this QA branch; no signed build, deployment or OTA. Native compile, actual rotation direction/position/Unicode pixel comparison and physical device acceptance pending.
