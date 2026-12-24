# HoopCheck App Store submission readiness
24 December 2026 • iOS 0.2.0, Build 32 • Apple app ID 6835366982

**Decision: HOLD public submission.** Build 32 is valid in private TestFlight and the compatible iOS polish OTA is live. Submission of the first six in-app subscriptions is not yet testable on that distribution binary against the current live backend. Account deletion activation is also not confirmed. A read-only official EAS Metadata managed-credential fetch on 24 Dec verified the fields listed below. The browser session expired; fields outside the readback remain unverified, not necessarily missing. The November 26 Build 16 preparation guide is historical, not current approval or price evidence.

## Previously verified versus current gates
| Area | Status and next step |
|---|---|
| Apple app registration, bundle online.hoopcheck.app, Paid Apps Agreement, W-9 and banking | Previously verified active; retain without changes. |
| iOS build 0.2.0 (32) | Private internal TestFlight, Apple VALID, not public review/release. Build ID `666287bd-7a8e-4198-a1fe-0798daa0a780`, embedded `a6006450a93cc65ebf5678de277908ef474f555c`. Production iOS OTA group `0ac3e62d-2785-48e0-ad3f-fb428f4f6fcc`, source `f696fcfe0adab09932c0f5341c0bae23ef537f17`, runtime `02a293700f27f9b363e539de75d6fdefbf50e385`, published and read back 24 Dec. Physical delivery check pending; do not assume review downloads OTA on first launch. |
| Native Apple Sign-In | Production configuration verified; existing security and relay settings preserved. |
| Subscription catalog | Six existing Apple products, same group, last observed Prepare for Submission. Preserve actual StoreKit storefront prices, IDs and durations. No trial, no price edits. |
| Apple sandbox | Previously verified genuine isolated Sandbox Pro purchase, same-owner Restore 1 / foreign 0 / failed 0; second account Restore 0 / foreign 1 / failed 0 and no membership; renewal observed. No real charge. Do not repeat. Normal expiry monitoring continues. This is not proof that the distributed app can be reviewed for purchases. |
| Store listing | Current en-US title, subtitle, description, keywords, promotional text, URLs and categories verified read-only (below). Confirm exact version/build selection, copyright, availability, rights and actual screenshots separately; review feature claims against launch status. |
| App Privacy | Corrections previously approved/saved as draft; confirm collection/third-party disclosures; owner must attest accuracy and authorize publication. |
| App Review access | Readback confirms reviewer contact, demo username/password and notes fields are present. Their contents were not copied; actual sign-in, account scope and access remain to be proven. Never provide owner admin or customer data. |
| Review screenshots | Verify the current App Store Connect assets rather than assume missing. Repo has old Build 9 captures; Library contains marketing images and isolated QA screenshots, not established current clean Build 32 submission assets. Use genuine running-app captures. |
| iPad | Build 32 supports iPad. If not already present, supply true 13-inch iPad screenshots (2064×2752 or 2048×2732 portrait, or landscape equivalents), as well as the required large iPhone screenshots. Do not upscale a phone capture to impersonate iPad. |
| App deletion and UGC | Confirm functional account deletion request and fulfillment, Sign in with Apple token revocation, media erasure, and reporting/blocking/moderation before public review. |
| Encryption/export, content rights, DSA | App config declares non-exempt encryption false; verify Apple dashboard determination and owner attestations. EU trader DSA previously In Review. Preserve licensing hold on external game-schedule ingestion. |

## Current App Store Connect draft (read-only managed metadata readback, 24 Dec)

| Field | Observed draft |
|---|---|
| en-US title | HoopCheck: Basketball Network |
| en-US subtitle | Discover. Connect. Compete. |
| Description, keywords, promotional text | Present; description mentions Player Market and schedule. Review these claims before submission; do not advertise disabled, unlicensed, or unavailable launch functionality. |
| URLs | Privacy, support and marketing URLs populated. |
| Categories | Sports (primary), Social Networking (secondary). |
| Release mode | Manual; preserve. |
| Reviewer access | Contact, demo username/password and notes fields present. This is not successful login evidence. Do not disclose account credentials in source or correspondence. |
| Age rating override | `EIGHTEEN_PLUS`; legacy `SEVENTEEN_PLUS`. Preserve the owner-facing adult audience policy; review underlying answers for accuracy. |
| Screenshots and first-IAP review assets | Not readable from this EAS Metadata check. Verify their actual status in App Store Connect. No new assets assumed necessary if compliant ones are present. |

### Proposed age declaration correction (draft, not applied)

All proposed declaration and listing changes require the owner’s explicit accuracy confirmation and authorization before any App Store Connect edit.

Use Apple's [current age rating definitions](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions) and actual submission source/feature settings. The higher age override does not replace truthful questionnaire answers. Do not reduce it.

| Questionnaire item | Readback | Proposed next action |
|---|---|---|
| Messaging and Chat | `false` | Change to true after owner approval: existing direct and group messaging clearly meet Apple's definition. A disabled OS-push category or held in-app alert is irrelevant. |
| Parental Controls | `true` | Proposed false, pending owner confirmation: exact source audit did not identify actual parent/guardian controls. Personal blocking/reporting, 18+ registration and iOS Screen Time are not the app's parent/guardian controls. |
| Advertising | `true` | Proposed false only if owner confirms no paid promotional placements, sponsored inventory, or direct/native ads at launch; source audit found no paid ad inventory/SDK. Partner inquiries alone are not advertisements. |
| Age Assurance | `true` | Retain pending confirmation that signup's 18+ DOB check satisfies Apple's stated age-assurance definition. No claim of identity verification or Declared Age Range API integration. |
| Shared Location | Not exposed by EAS Metadata schema | Inspect in ASC directly. Feed permits users to share a manually entered real-world location; assess against Apple's current definition and affirm if applicable. Do not infer false from absence. |
| Social Media | Not exposed by EAS Metadata schema | Inspect in ASC directly: HoopFeed user-content distribution, likes/Checks, comments and shares match Apple's definition. Proposed true if still available at launch. Separately verify any under-13/social-media restriction field against Apple's requirements; an 18+ self-declared age floor does not prove Declared Age Range API support. |

The existing listing text must be aligned to actual launch behavior. Proposed safe wording, not published: “Explore basketball teams, leagues and player experiences. Create your basketball profile, discover community posts and connect with other members through HoopCheck. Membership access varies by role and plan.” Mention Player Market or schedule only to the extent genuinely available and licensed on the submitted configuration. Preserve already verified listing metadata unless owner approves a correction. No unsupported live scores, comprehensive schedules, guaranteed hiring, or unavailable features.

## Last verified Apple US storefront catalog (not the nominal web prices)

| Product ID | Price (USD) | Duration | Introductory offer |
| --- | ---: | --- | --- |
| hoopcheck.pro.monthly | 4.99 | 1 month | None |
| hoopcheck.pro.6month | 26.99 | 6 months | None |
| hoopcheck.pro.annual | 50.90 | 1 year | None |
| hoopcheck.premium.monthly | 9.99 | 1 month | None |
| hoopcheck.premium.6month | 53.99 | 6 months | None |
| hoopcheck.premium.annual | 101.99 | 1 year | None |

All six were previously observed Prepare for Submission in group 22646690. The managed metadata readback did not independently inspect these subscription records; verify them without editing prices or trials. Use actual localized StoreKit metadata at runtime. Draft privacy corrections were previously approved/saved (21 types including Contacts; no tracking), not published; accuracy attestation and authorization remain required. Paid Apps Agreement, banking and W-9 were previously verified active. This document neither publishes disclosures nor authorizes production Apple IAP activation.

## Why billing is a genuine App Review blocker

The exact billing client and server files are unchanged from the Build 32 embedded commit a6006450 to OTA source f696fcfe. The app's StoreKit provider calls a single production API origin. The config endpoint returns no products while the singleton Apple billing gate is off. The server's appleConfiguration() strictly refuses Sandbox combined with production database or production deployment; production is currently held. The successful isolated Sandbox QA is separate.

Apple reviews actual in-app purchases using its sandbox; the first subscription review must include the new app version, subscription group, and every subscription to review together. A demo grant or changing Production to Sandbox would not demonstrate genuine IAP and could undermine security. Do not do that.

Shortest safe route: secure review/test context that routes actual Apple-signed Sandbox receipts and owner-bound purchases to isolated test data without granting production entitlements, preserving the ordinary reviewer-facing experience and explaining its use in App Review notes. Complete matching API deployment and verify the submission candidate can purchase/restore through it. The current source fixes the Auth issuer and API at compile time; Apple UI reads the production bootstrap tier and multiple independently protected feature paths query the same production entitlements. Routing only StoreKit endpoints cannot meet the review contract. A reviewed end-to-end account context or equivalent isolation design is required before proceeding; if client changes are necessary, they must be present in the exact submitted binary; do not presume App Review downloads OTA before its first launch. No new build, deployment, actual charge, or public submission is authorized by this checklist.

For the exact environment, receipt and entitlement isolation contract, see [Apple review isolation contract](app-store-review-isolation-contract.md).

## After gates pass
1. Open App Store Connect → HoopCheck → Distribution → iOS version; check completed fields and select the exact validated build.
2. Verify App Information, App Privacy, Pricing and Availability, and official IAP Subscription group. Add only missing genuine screenshots and review notes. Preserve existing prices and verified assets.
3. Provide a working appropriately scoped review account securely in Review Information, with clear membership, restore, sign-in, data deletion and user-content moderation instructions and verified contact information. Test actual reviewer flow first.
4. Review owner declarations (privacy accuracy, rights, age rating, export, trader details if needed) and select manual release so approval does not automatically publish.
5. Add app version, group and the six subscriptions to the same draft submission after their statuses permit review. Ask owner for explicit submission approval before clicking Submit for Review.

## Official Apple references
- https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-app
- https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-in-app-purchase
- https://developer.apple.com/help/app-review/before-submitting-for-review/configure-in-app-purchases
- https://developer.apple.com/help/app-review/before-submitting-for-review/complete-review/
- https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications
- https://developer.apple.com/help/app-store-connect/manage-in-app-purchases/view-and-edit-in-app-purchase-information
- https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/
- https://developer.apple.com/help/app-store-connect/reference/app-information/required-localizable-and-editable-properties/
- https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/
- https://developer.apple.com/app-store/review/guidelines/

The official managed readback was read-only. No App Store Connect records changed. No new build or deployment, no charge, and no repeated sandbox purchase.
