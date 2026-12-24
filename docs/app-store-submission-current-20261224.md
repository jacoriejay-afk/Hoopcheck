# HoopCheck App Store submission readiness
24 December 2026 • iOS 0.2.0, Build 32 • Apple app ID 6835366982

**Decision: HOLD public submission.** Build 32 is valid in private TestFlight and the compatible iOS polish OTA is live. Submission of the first six in-app subscriptions is not yet testable on that distribution binary against the current live backend. Account deletion activation is also not confirmed. The App Store Connect sign-in session expired; do not treat unverified listing fields as missing. The November 26 Build 16 preparation guide is historical, not current approval or price evidence.

## Previously verified versus current gates
| Area | Status and next step |
|---|---|
| Apple app registration, bundle online.hoopcheck.app, Paid Apps Agreement, W-9 and banking | Previously verified active; retain without changes. |
| iOS build 0.2.0 (32) | Private internal TestFlight, Apple VALID, not public review/release. Build ID `666287bd-7a8e-4198-a1fe-0798daa0a780`, embedded `a6006450a93cc65ebf5678de277908ef474f555c`. Production iOS OTA group `0ac3e62d-2785-48e0-ad3f-fb428f4f6fcc`, source `f696fcfe0adab09932c0f5341c0bae23ef537f17`, runtime `02a293700f27f9b363e539de75d6fdefbf50e385`, published and read back 24 Dec. Physical delivery check pending; do not assume review downloads OTA on first launch. |
| Native Apple Sign-In | Production configuration verified; existing security and relay settings preserved. |
| Subscription catalog | Six existing Apple products, same group, last observed Prepare for Submission. Preserve actual StoreKit storefront prices, IDs and durations. No trial, no price edits. |
| Apple sandbox | Previously verified genuine isolated Sandbox Pro purchase, same-owner Restore 1 / foreign 0 / failed 0; second account Restore 0 / foreign 1 / failed 0 and no membership; renewal observed. No real charge. Do not repeat. Normal expiry monitoring continues. This is not proof that the distributed app can be reviewed for purchases. |
| Store listing | Existing historical draft in repository. Verify actual selected version name/description/keywords/category/support URL/copyright, country availability, rights, age rating, App Store screenshots and any optional promotional content in live dashboard. |
| App Privacy | Corrections previously approved/saved as draft; confirm collection/third-party disclosures; owner must attest accuracy and authorize publication. |
| App Review access | Verify durable demo accounts, reviewer contact and precise notes; test current sign-in and relevant roles. Never provide owner admin or customer data. |
| Review screenshots | Verify the current App Store Connect assets rather than assume missing. Repo has old Build 9 captures; Library contains marketing images and isolated QA screenshots, not established current clean Build 32 submission assets. Use genuine running-app captures. |
| iPad | Build 32 supports iPad. If not already present, supply true 13-inch iPad screenshots (2064×2752 or 2048×2732 portrait, or landscape equivalents), as well as the required large iPhone screenshots. Do not upscale a phone capture to impersonate iPad. |
| App deletion and UGC | Confirm functional account deletion request and fulfillment, Sign in with Apple token revocation, media erasure, and reporting/blocking/moderation before public review. |
| Encryption/export, content rights, DSA | App config declares non-exempt encryption false; verify Apple dashboard determination and owner attestations. EU trader DSA previously In Review. Preserve licensing hold on external game-schedule ingestion. |

## Last verified Apple US storefront catalog (not the nominal web prices)

| Product ID | Price (USD) | Duration | Introductory offer |
| --- | ---: | --- | --- |
| hoopcheck.pro.monthly | 4.99 | 1 month | None |
| hoopcheck.pro.6month | 26.99 | 6 months | None |
| hoopcheck.pro.annual | 50.90 | 1 year | None |
| hoopcheck.premium.monthly | 9.99 | 1 month | None |
| hoopcheck.premium.6month | 53.99 | 6 months | None |
| hoopcheck.premium.annual | 101.99 | 1 year | None |

All six were previously observed Prepare for Submission in group 22646690. The live ASC session is expired; verify without editing prices or trials. Use actual localized StoreKit metadata at runtime. Draft privacy corrections were previously approved/saved (21 types including Contacts; no tracking), not published; accuracy attestation and authorization remain required. Paid Apps Agreement, banking and W-9 were previously verified active. This document neither publishes disclosures nor authorizes production Apple IAP activation.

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

No App Store Connect records changed. No new build or deployment, no charge, and no repeated sandbox purchase.
