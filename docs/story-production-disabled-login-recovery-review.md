# Exact failed-run Story Production disabled login recovery — REVIEW ONLY

Base: fc9f5f57a18976ab42c3064354bf9d09924ac006 (diagnostic #1865 merged).
Failed credential-only run: 51931946330 on b435b6f4aa8aa0403a208b20ae9caa930773e8b7. Its generic failure classification did not prove actual TLS failure. The new diagnostic source does not itself enable recovery. No credential was transferred; the exact new role was disabled before the transfer attempt. Temporary operator and source secrets removed/revoked; target DB_URL absent. Natural drain completed. Source-only work does not alter the failed receipt.

## Independently verified Dec 26 read-only production pins

- Dedicated login `hoopcheck_story_clear_scan_login`, OID 31053, NOLOGIN, no dangerous role flags, no config/valid-until, connection limit -1, exact original marker `hoopcheck-story-production-credential-bootstrap:51931946330:b435b6f4aa8aa0403a208b20ae9caa930773e8b7`; zero sessions/open transactions, role settings and shared dependencies.
- Executor `hoopcheck_story_clear_scan_executor`, OID 30998, same disabled attributes; existing seven-function and other original boundary assertions still required.
- Reviewed operator principal names/OIDs: postgres 16388, supabase_admin 10. Three exact memberships (OID, role OID, member OID, grantor OID, ADMIN, SET, INHERIT):
  - 31054, 31053, 16388, 10, true, false, false — automatic creator-admin grant of the disabled login to postgres.
  - 31055, 30998, 31053, 16388, false, true, false — only SET-only executor membership of login.
  - 30999, 30998, 16388, 10, true, false, false — executor creator-admin grant, must remain unchanged.
- Neither role may have additional membership involving its role/member/grantor IDs. No password/hash read or existing password reset.

[PostgreSQL 17 DROP ROLE](https://www.postgresql.org/docs/17/sql-droprole.html) requires CREATEROLE and ADMIN OPTION to remove a non-superuser role. It automatically removes memberships involving the dropped role, but refuses other object dependencies. Hence the creator-admin grant is the authority for the exact candidate removal and must **not** be revoked first; the executor's creator-admin grant must remain. No CASCADE-like cleanup, DROP OWNED, REASSIGN OWNED, broad revocation or arbitrary object deletion.

## Source-only review candidate

The pure SQL generator `scripts/story-production-disabled-login-recovery-review.py` has no API/token/CLI/connection or execute entry point. It imports the merged one-shot source's exact existing boundary guards, changes only the candidate login proof from LOGIN to NOLOGIN, and adds explicit immutable OID/marker/role-state/membership/dependency/session assertions. It retains original grant/shape/cross-schema/global ACL and function fingerprint checks and all original processing/budget/permit holds. The postcondition requires absence of both exact login-membership OIDs, absence of the login name/OID/session/settings/shared dependencies, preservation of the executor identity and creator grant, and exact original DARK_QUERY (which requires no existing login). Ordinary one-shot creation still refuses a surviving role.

The non-executing transaction template is terminal ROLLBACK only. It checks current database, PG17, exact current/session roles and CREATEROLE, locks only the same ten held gate tables, and rechecks exact pre/post bounds. Do not run this template on any live DB: even rollback could take locks. The normal setup workflow/source is unchanged and no new dispatch exists. No recovery is authorized by this candidate.

## Required future gates

1. Reconcile exact latest merged source, new recovery-only protected workflow/runner and owner-approved sole operation not a setup retry. The owner would separately authorize removal of this disabled role, no replacement or credential creation, after exact fresh evidence. Existing discarded password is unavailable; a password reset/rotation is neither required nor authorized. Ordinary setup stays held until later separately authorized fresh provisioning.
2. Before an actual recovery, fresh independently read-only metadata must reconfirm every pin, zero sessions (natural drain; do not terminate), target DB_URL absent and intact existing target encrypted names, exact source/target protected main-only settings, source temporary credentials revoked, and unchanged global/catalog boundary. New ephemeral operator identity/OID/expiry must be pinned after acknowledgment. Never reuse old tokens. On any drift, stop.
3. Require exclusive owner-approved no-concurrent-role-management/CLI-access window, exact one-time run/SHA/environment/expiry and protected owner approval. The source template's serializable transaction and application-table locks are not a general catalog write mutex; do not assume they exclude outside administrators. No simultaneous role or membership mutation, no new worker.
4. Only a future separately reviewed and authorized protected runner may commit a transaction with these exact guards and new operator identity/expiry checks. It must perform independent readback of the role and two membership absences, executor creator grant and unchanged held state. Unknown/ambiguous results: read-only reconciliation only, no replay; exact own operator/source secret cleanup, revoke newly issued tokens. Preserve prior receipt. No new role, secret, worker, provider upload, paid work, deployment or build in the recovery-only operation.

## Disconnected evidence

The companion detached PostgreSQL 17 fixture used a real non-superuser CREATEROLE creator and actual automatic creator-admin grants, exact dynamic synthetic OIDs, and the production-generated catalog predicate with fixture-only principal-name substitutions. Wrong OIDs, marker, enabled login, role limits/config, extra memberships, shared object dependency and synthetic active session all rejected. A real non-superuser DROP ROLE removed only the disabled test login and both expected memberships, preserved the executor creator grant, and rollback restored all exact synthetic metadata. PGlite cannot read the shared pg_shdescription catalog from this synthetic operator; its exact catalog predicate was observed by the bootstrap fixture observer inside the same transaction. The actual drop ran as the non-superuser creator. This is explicitly not a production mutation, actual production operator proof, full production fingerprint fixture or credential connection test.

No recovery runner, new token, live DDL, credential change, provider operation or deployment has been performed.

## Dec 26 14:28 UTC superseding pin review

The preceding failed-run identity is historical. The current source pins exact terminal attempt 51959342940 at 3a39ef297f604fd0b42891aa254ad59500f680f3, disabled login OID 31064, creator/executor memberships 31065 and 31066. Executor OID 30998 and creator membership 30999 remain unchanged. Read-only exact full recovery guard returned true; zero sessions, settings and dependencies, no transferred DB_URL; temporary tokens revoked. The recovery remains disarmed until separately authorized and pinned to a fresh protected exact run. No production change made. Detached PostgreSQL 17 fixture and 15 offline recovery tests passed.
