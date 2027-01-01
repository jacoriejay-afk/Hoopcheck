# Private-media Test provisioning — operator review candidate

This is a source-only procedure for the existing
`private-media-qualification.yml` and
`qualification-review-only.sql`. It grants no access and performs no installation,
dispatch or deployment. The SQL must remain rollback-only in the repository.
A security reviewer must approve the exact project-bound installation and
fixture procedure before any hosted action. If the protected operator cannot
establish any proof below, stop and retain the hold.

## Scope and admission

- Only the isolated project `oibsppyngtbfaitlxlvl` is in scope. Verify the
  connection's project identity independently in the protected operator
  console. Never use the production project or expose credentials in output.
- Obtain a fresh explicit release from Dot. Verify zero conflicting permits,
  writers and open transactions. Preserve unrelated sessions and work.
- Pin the reviewed main commit and candidate SQL blob, the protected environment
  `hoopcheck-privacy-isolated`, and its required reviewer
  protections. Verify no admin bypass and confirm the approved $0 scope.
- Require an approved protected operator able to install and restore the exact
  reviewed SQL in Test. Do not apply the rollback candidate as a migration or
  replace its transaction terminator in the repository. Review the separate
  installation and rollback plan against the pinned blob before execution.

## Prepare and authorize

1. Use the protected operator's isolated Test connection to install only the
   reviewed control, private journal and guards. Verify trigger definitions,
   function ownership, RLS and revocations. The candidate includes an EXECUTE
   grant to service_role, which must be omitted during installation. Grant
   EXECUTE only in the protected transaction that authorizes the ready permit. Preserve preimages and the reviewed restoration plan.
2. Create a fresh synthetic account matching
   `hc-private-media-<run UUID>@example.test`. Seed only its private DM and
   private-group fixtures, including unreferenced uploads. Verify exact
   ownership, bucket, path, object ID and version using the approved Storage
   interfaces. Never modify Storage catalog rows directly or use real users.
3. Reuse the existing protected environment credential. Supply the non-secret
   fence and run UUID as workflow dispatch inputs. Confirm the workflow is
   pinned to main and the first attempt only. Never print the credential.
4. Bind the permit to the exact reviewed main SHA and the one GitHub run ID.
   Obtain the run ID from the protected pending-review dispatch. Do not approve
   it until the permit is ready. The prepared permit must be committed before
   the independent provider-writer drain is verified. Record the actual drain
   evidence hash and transition to ready in a separate transaction. The permit
   expires within 15 minutes. Do not fabricate evidence or extend an expired
   permit. If the run cannot be bound safely, cancel and reconcile before
   considering any further authorization.
5. Verify the complete synthetic inventory, including orphans, and exclusive
   ownership again. The independent reviewer may approve at most one protected
   run. No retries, historical requests or provider spending.

## Close and release

- Require the workflow's exact-version removal, independent absence receipts,
  final inventory absence and successful grant closure. Verify the temporary
  RPC grant is revoked, workflow disabled, and any temporary setup credentials
  removed. Preserve the existing protected environment credential. Reconcile the synthetic fixtures with the reviewed retirement
  procedure and preserve the journal.
- On any failure or uncertain result, retain the fence and journal, verify
  grant closure independently, and use only the reviewed recovery procedure.
  Do not rerun the workflow or remove the fence while effects are uncertain.
- Verify no conflicting writers or open transactions and explicitly release
  Test to Dot once safe. Keep V5/V9 live. Only a successful qualification and
  the existing authorized $0 web-only release path permit V10 web activation.
  Verify the deployed version. Backend V10, native builds, OTA and app submission
  remain held.

## Review scope

The reviewer must verify the actual installation and fixture steps, protected
environment configuration, secure secret handling, run-ID binding and
cancellation recovery before approving this procedure. The exact installation,
fixture creation and recovery commands still require review. This document
alone does not clear the protected run. This document alone
is not evidence of hosted installation, reviewer approval or qualification.
