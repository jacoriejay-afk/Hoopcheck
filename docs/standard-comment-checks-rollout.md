# Standard Comment Checks and exact sharing

The migration `20261217090030_standard_comment_checks_and_exact_links.sql`
installs four separately authorized sets of RPCs for HoopFeed, HoopGroups
replies, standard Club Fan Group comments and FanFeed comments. It does not
install or authorize directory-scoped private Fan Group history. The existing
web and mobile standard switches do not enable the separately held
`*_FAN_GROUP_SCOPED_COMMENT_ACTIONS_ACCEPTED` switches.

The runtime role can neither log in nor bypass caller RLS. The exact read
checks the same parent and current caller permission, and HoopFeed reuses its
existing paid/staff feed rule. Private Check rows have no ordinary client
grants. Comment and actor erasure cascades; a rollback revokes RPC access
without removing any records, disabling owner export or exposing history.
A Check's owner can remove their own Check during an export hold where the
underlying comment is still visible.

## Release order

1. Test the migration on an isolated production-shape restore. Rehearse both
   permitted and denied viewer/session states. Deploy the standard SQL before
   the v5 owner-export upgrade; any new Check is denied in the database while
   the export worker or the enabled v5 policy is missing.
2. Confirm the deployed web/native consumers accept v5. Rehearse the exact
   v4 worker fingerprint, projection dependencies, and current locks in an
   isolated production-shape environment. The upgrade can change the active
   scope without disabling account export, but refuses to proceed while any
   queued or ready export exists. Do not cancel, truncate, or prematurely
   expire anyone's export to force the deployment. An already disabled
   policy remains disabled. Do not install fake scoped history.
3. On the verified release, validate one owner-only export and account
   deletion path; confirm an eligible member can Check, remove the Check,
   and open an exact shared link after sign-in. A mismatched or blocked
   recipient must see no comment.
4. Enable `NEXT_PUBLIC_HOOPCHECK_COMMENT_ACTIONS` and
   `EXPO_PUBLIC_HOOPCHECK_COMMENT_ACTIONS` only for builds/deployments already
   authorized separately. Do not enable the directory-scoped switches.

For emergency rollback, switch off the standard client flags and use
`supabase/candidates/standard_comment_checks_access_rollback_review_only.sql`
to revoke standard authenticated RPC access. Keep export v5 available for any
collected rows; do not drop the private tables or roll the export back to a
scope that omits those rows. Re-enable access only after the exact failure is
resolved and current actor/recipient behavior is rechecked.
