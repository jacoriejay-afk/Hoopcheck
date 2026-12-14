# Final owner RPC compatibility — REVIEW ONLY

Base: 87a1fff8797724a5f98a375e0d00b95c7106ce2a (PR #1289). No hosted execution or approval. The completed 65-stage rehearsal is unchanged. These additional candidates are not part of its accepted SQL.

Order: accepted AUTH prerequisites → final_owner_profile_projection_review_only.sql → step2_owner_review_snapshot_review_only.sql → final_owner_review_reads_review_only.sql → app caller release/archived-client compatibility → review-author ACL/retention. Never use the 101-row snapshot to calculate complete lists/counts or duplicate detection. Keep account-snapshot export, deletion, provider and video switches disabled pending independent approvals.

The profile successor preserves the original explicit projection, adds the three required team selection fields, and uses canonical active-session and MFA checks. Owner-only review functions are private definer implementations behind invoker wrappers, explicit grants, bound expected caller, no service-role fallback. The direct raw author ACL is not restored.

Targeted test: run supabase/tests/final_owner_review_reads_isolated.sql in a fresh local-only database named hoopcheck_owner_review_fixture (PG17). Existing fixture must not be executed against a hosted database. Additional actual-schema signed JWT tests required for both owner RPCs, review list/count and duplicate checks, archived web/mobile clients, membership role matrix, session changes and review submission. No historical migration replay. Do not apply author ACL until installed clients are confirmed compatible or an approved mandatory upgrade exists.

The 221-version ledger and original private evidence must remain unmodified. Source candidate files only; no migration ledger changes or feature activation. The final production migration package must distinguish all V11 rehearsal derivatives and temporary prerequisites and add the new RPC compatibility scope after acceptance.
