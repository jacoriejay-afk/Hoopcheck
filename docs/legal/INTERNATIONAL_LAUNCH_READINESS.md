# HoopCheck — International launch readiness (post–Build 24)

Prepared 2026-12-13. Status: planning and read-only source review only. Rebase this workstream onto the verified released production main after Build 24 acceptance. This document is not a release approval or legal advice. No changes to Build 24 candidate, live settings, billing, migrations or deployment authorization.

## Initial findings from candidate cb5eb00fa7df8c0ef20c4303bc86682877807409
- Web privacy and terms pages and the native legalDocuments.ts copy exist. They describe age 18+ and international processing, but payment disclosures primarily name Stripe and Apple; Android Google Play disclosures, cancellation, refunds and data handling must be reconciled with the actual enabled flow. Privacy/terms legal review is outstanding.
- Native languageCopy.ts explicitly describes partial localization; native-language-copy.test.mjs covers 19 onboarding locales, feature labels and regional formatting, but that is not proof of full-screen coverage or actual multilingual runtime acceptance.
- Privacy request center, account deletion endpoints, moderation and appeals code exist. Their presence does not prove production fulfillment, all-platform parity, or provider deletion. Reuse accepted evidence from Build 24 rather than rerunning it unnecessarily.
- Existing docs/legal/LAUNCH_LEGAL_CHECKLIST.md remains authoritative for founder/company/legal sign-off. Store console eligibility and country settings not inspected.

## Release acceptance register
| ID | Work | Closure evidence | Status |
|---|---|---|---|
| INT-01 | Reconcile Build 24 released main and current activation holds | Exact deployed SHA, iOS/Android release identities, gate register | Waiting on Build 24 |
| INT-02 | Country eligibility matrix and staged launch | Apple/Google storefront eligibility, distribution rules, provider coverage, counsel sign-off where applicable | Open |
| INT-03 | Apple EU trader status | Verified App Store Connect status, required public business details | Owner/console evidence |
| INT-04 | Google Play developer verification, age rating, target audience and country requirements | Verified console declarations, age policy, storefront availability | Owner/console evidence |
| INT-05 | Privacy policy and terms web/native parity | Actual data map, legal bases, controller/contact, retention, rights, cross-border safeguards, approved translations and Android billing text | Gap identified |
| INT-06 | GDPR/DSA applicability and other local regimes | Counsel assessment including small-business exemptions, representative needs, transfer safeguards, cookies and applicable consumer rules | Legal review |
| INT-07 | Deletion/export/correction fulfillment | End-to-end evidence, provider erasure or lawful exceptions, subscription independence, accessible web deletion URL | Existing implementation; acceptance evidence required |
| INT-08 | UGC safety | Reporting, blocking, review appeal, illegal-content notices, takedown reasons, documented response workflow, public contact | Existing implementation; gap review |
| INT-09 | Child safety and 18+ account policy | Enforced age gates for all auth paths, social-app child safety standards as applicable, reporting and designated contact | Existing policy; runtime/console evidence required |
| INT-10 | International billing | Actual storefront prices, currency/tax/renewal disclosure, cancel/refund/restore and entitlement tests for Stripe, StoreKit, Play Billing | Open |
| INT-11 | Localization | Inventory all 19 locales, translated core flows and legal/store content, fallback/RTL/accessibility tests, honest partial-language claims | Partial coverage confirmed |
| INT-12 | Directory and recruitment | Canonical club identity, current league affiliation, native/alternate names, search filters, recruitment law and anti-scam review | Existing work; release evidence required |
| INT-13 | Regional infrastructure and privacy | Processor inventory, transfer mechanisms, incident response, latency and media/notification tests from target regions | Open |
| INT-14 | Store submission package | App privacy and Data safety accurately match SDKs/features; demo roles, review notes and rights documentation; content ratings | Open |
| INT-15 | Launch authorization | Per-region approved/held list, owner sign-off, no unauthorized store activation or releases | Held |

## Proposed sequence
1. After Build 24, reconcile actual production release and existing acceptance artifacts.
2. Prioritize verified policy/disclosure fixes, deletion/moderation evidence and truthful localization.
3. Verify country matrix and store-account requirements with owner. Keep unsupported territories held.
4. Test billing and user journeys on website, iOS and Android; maintain current base pricing and entitlement rules.
5. Review legal and operational gaps with qualified counsel; approve the first regional cohort, then expand only with evidence.

## Official references checked 2026-12-13
- Apple App Review Guidelines: https://developer.apple.com/app-store/review/guidelines/
- Apple EU trader requirements: https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/
- Apple privacy details: https://developer.apple.com/app-store/app-privacy-details/
- Google Play distribution: https://support.google.com/googleplay/android-developer/answer/7550024
- Google Play country requirements: https://support.google.com/googleplay/android-developer/answer/6223646
- Google Play account deletion: https://support.google.com/googleplay/android-developer/answer/13327111
- Google Play Data safety: https://support.google.com/googleplay/android-developer/answer/10787469
- Google Play child safety standards: https://support.google.com/googleplay/android-developer/answer/14747720
- EU DSA scope: https://digital-strategy.ec.europa.eu/en/faqs/digital-services-act-questions-and-answers
- European Commission GDPR applicability: https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/application-gdpr_en
