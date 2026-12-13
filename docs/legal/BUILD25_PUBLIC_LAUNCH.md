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
| PL-06 | Actual account deletion and export, Apple revocation, Google web deletion entry | Pending |
| PL-07 | Reports, block, moderation, appeals, 18+ enforcement, child safety | Pending |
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
