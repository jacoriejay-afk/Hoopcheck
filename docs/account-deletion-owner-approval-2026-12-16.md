# Account deletion — owner policy approval

Owner decision: 2026-12-16 (Asia/Baku), “Approve and finish”, in response to the proposed retention schedule and outstanding deletion fulfillment work. The owner approves proceeding with the proposed policy and implementation. Reference proposal: [proposed retention schedule](proposed-retention-schedule-owner-legal.md), source commit 7136072f9bc5e910698bf8eb77c4b7caf09b3bf8.

Proposed policy identifier for implementation: `hoopcheck-deletion-v1-owner-approved`. This identifier is not an activated database policy.

- Account/profile, sessions, private content: target completion within 30 days of verified request.
- Approved review trust facts: 12 months only after approved minimization and re-identification review.
- Moderation evidence: 90 days after case closure, subject to holds.
- Security/access logs: 90 days from event.
- Export files: seven days or earlier after delivery.
- Billing/tax/commission/dispute records: proposed seven years after financial period closes, subject to jurisdiction-specific legal review.
- Deletion receipts: proposed 12 months; minimal proof only.
- Backup rotation: proposed 30 days, with tombstone reapplication before restored data becomes available.
- Legal holds supersede ordinary expiry until documented release.

Independent legal review, provider retention capabilities, per-object disposition, full write-freeze and provider cleanup proof, and synthetic acceptance remain outstanding. Do not use this record as independent legal signoff, approval of individual request scope or proof of operational fulfillment. Leave intake, deletion worker, Auth catalog revocation and automatic expiry disabled until those prerequisites are satisfied. Do not cancel subscriptions as a side effect of deletion. The new billing inventory candidate provides a count-only, lease-bound assessment for policy review; it is not the billing retention receipt.
