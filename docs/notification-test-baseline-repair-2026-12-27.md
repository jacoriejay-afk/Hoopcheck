# Notification Test baseline repair — review only

This is a source-only continuation of #1898, not a replacement notification
system or a promotion migration. The owner-approved historical Step 6 records
remain parked. The Apple reviewer/billing workstream retains the isolated lane
until it explicitly releases it. Production is excluded.

## Exact first repair

The actual isolated catalog on Dec 27 matched all five deletion/export entry
hooks required by #1898, but not the notification producer origin:

* Seven existing DM/post16/legacy Feed definitions differed by formatting from
  exact reviewed origin. The candidate uses the exact body bytes and pins the
  old and resulting definitions, owners, ACLs, search paths and security mode.
* The legacy push eligibility definition `e06a6a42…` really lacked the muted
  recipient check. Replace it with the already reviewed `fb50c861…` definition
  including the existing legacy-pair mute join, not a new rule.
* The community-aware Feed post helper was absent. Use the existing approved
  legacy author/post definitions and the community-aware ancestry and approved
  post RLS from 20261114130000. Retire only the two known old permissive
  player-feed policies previously retired in 20261111233000, and add the
  reviewed restrictive comment block guard. Preserve existing Story and
  deletion-freeze protections. The Follow privacy wrapper remains uninstalled;
  never mix its origin with the legacy origin.
* The old notification CHECK allowlists are still seven types and four targets,
  even though the legacy chat producer, exact pair check and visibility policy
  are installed. Restore **only** its existing chat type and conversation target.
  The private-group in-app and OS switches must both remain false. Do not
  expand other categories merely to satisfy the production composer.

The candidate `supabase/candidates/notification_test_baseline_repair_review_only.sql`
ends in ROLLBACK. The accompanying Node test checks exact body hashes, scope,
mute protection, existing privacy guards and rollback structurally. It is not
a PostgreSQL execution test or a live migration.

## Remaining protected qualification, not covered by this first repair

The actual isolated ledger is empty and has an intentional restrictive
`isolated_conversation_only` policy. Keep that policy intact here.
Group-invitation, group-discussion and follower pair checks already exist,
but the corresponding group-access invitation/alert and follower origin
objects are absent. This is partial presence: do not replay their entire
candidates or add missing categories by hand. The trust-score pair already
exists and the isolated trust-snapshot table is present, so do not replay
the absent-baseline trust reconciliation either.

After the Apple lane release and specific protected review:

1. Independently review this exact rollback candidate against the live Test
   catalog, including all pre/post policy and function proofs; run it in a
   disposable or explicitly exclusive rollback rehearsal. If a guard fails,
   stop and reconcile; do not relax it.
2. Reconcile the existing partial follower artifacts from the approved follower
   alert candidate. Keep unrelated group/trust producers outside the
   notification test, group hold intact. Prepare a separate exact isolated
   composition from #1898 for only the approved target categories, preserving
   its canonical production composer and all retirement/export hooks.
3. Any change to the isolated conversation-only policy for the later signed
   qualification requires a separate exact synthetic-owner scope and protected
   approval, not a general recipient bypass. Restore it once qualification
   ends. Do not use actual users or consume a provider/build budget.
4. Re-read all flags and protected state before any separately authorized
   default-dark install, qualify, then propose the release decision. This PR
   does not authorize installing these bytes, live activation, a protected
   run, EAS build, deployment, or spending.
