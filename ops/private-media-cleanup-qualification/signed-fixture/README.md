# Signed four-object Test fixture

Source-only candidate for the existing #2071 cleanup qualification and #2073
version binding. Merging this source does not install it, create accounts,
dispatch a workflow, qualify storage, or change production. V5/V9 stay live.
Global DM and private-group media remain off throughout.

## Scope and prerequisites

The private permit signs the binding, revision, first-attempt GitHub run,
expiry and exactly four derived paths. Each bucket has one linked attachment
and one orphan. The owner and peer must be fresh synthetic Test accounts with
the exact email and trusted app-metadata markers checked by `prepare`. The
owner must have an independently verified AAL2 session. Profiles must be
explicitly provisioned in Test. Do not assume a signup trigger creates them.
No new provider credential is required. The installation-local HMAC key is
generated in the private database schema and erased on uninstall.

An independent reviewer must approve the exact source, generated SQL hashes,
synthetic account and session provisioning and recovery, pinned revision,
protected run and zero-cost scope. Obtain a fresh explicit Dot release to Data
Export and verify exclusive ownership, zero conflicting writers and open
transactions, and preservation of unrelated sessions. Verify the existing
`hoopcheck-privacy-isolated` environment requires reviewers without bypass.
The existing protected service-role credential is the only service credential.
Do not create a new external secret, print tokens, or access production.

The #2073 version-binding prerequisite must be separately approved and installed
first. The #2071 candidate must be installed with its RPC execution revoked.
Do not enable the global media switches. An independently reviewed synthetic
account and genuine MFA session procedure is required before provisioning.
If any prerequisite is missing, stop for review. Nothing here authorizes it.

## Installation and preparation

These commands are for a future separately approved protected operator session
only. They have not been run against Test. Use the existing verified Test
libpq service and a clean checkout of the exact reviewed main revision. The
binding file is private JSON containing exactly `run`, `fence`, `owner`,
`peer`, `session`, `conversation`, `dmMessage`, `dmLink`, `dmOrphan`,
`group`, `groupMessage`, `groupLink`, `groupOrphan`, `revision`,
`githubRun`, and `scope`. UUIDs must be distinct. The scope is
`private-media-four-v1`. Bind the real synthetic user and session IDs,
fresh fixture IDs, reviewed main SHA and first-attempt run ID. The signed paths
are derived from these identifiers by the SQL. Keep the binding and signature
in the protected operator session, never in Git or workflow logs.

~~~bash
set -euo pipefail
umask 077
: "${HC_MAIN_SHA:?}" "${HC_TEST_PGSERVICE:?}" "${HC_BINDING_FILE:?}"
test "$(git rev-parse HEAD)" = "$HC_MAIN_SHA"
git diff --quiet
git diff --cached --quiet
work=$(mktemp -d)
fixture=ops/private-media-cleanup-qualification/signed-fixture
node "$fixture/materialize.mjs" install > "$work/install.sql"
node "$fixture/materialize.mjs" prepare "$HC_BINDING_FILE" > "$work/prepare.sql"
node "$fixture/materialize.mjs" uninstall "$HC_BINDING_FILE" > "$work/uninstall.sql"
sha256sum "$work"/{install,prepare,uninstall}.sql
printf '%s  %s\n' "${HC_APPROVED_INSTALL_SHA256:?}" "$work/install.sql" | sha256sum --check --status
printf '%s  %s\n' "${HC_APPROVED_PREPARE_SHA256:?}" "$work/prepare.sql" | sha256sum --check --status
printf '%s  %s\n' "${HC_APPROVED_UNINSTALL_SHA256:?}" "$work/uninstall.sql" | sha256sum --check --status
~~~

After approval of the exact artifacts and handoff, install through the
independently verified Test connection. Verify both global media switches
remain off and the installed policy, trigger and function definitions match.
Prepare the signed permit only after the marked accounts and genuine session
have been independently verified. Capture the signature without logging it.

~~~bash
PGSERVICE="$HC_TEST_PGSERVICE" psql -X -v ON_ERROR_STOP=1 --file="$work/install.sql"
signature=$(PGSERVICE="$HC_TEST_PGSERVICE" psql -X -qAt -v ON_ERROR_STOP=1 --file="$work/prepare.sql")
[[ "$signature" =~ ^[a-f0-9]{64}$ ]]
~~~

The protected coordinator supplies the binding, signature, genuine signed
owner access token, existing Test anon JWT and existing protected Test
service-role credential to `createSignedFixture` in `transport.mjs`.
It calls `run` only after a separate approval. The transport verifies the
owner session with Auth, uploads with that session, independently lists and
reads each exact Storage object version, verifies the fixed JPEG digest, and
records the proof. It seals only after all four objects pass. Its required
callback must use the separately reviewed #2071 protected preparation,
post-freeze drain, single qualification and closure. Never bypass the existing
protected environment or dispatch a second attempt. This module has no
default dispatch or credential discovery. The workflow integration and
synthetic session provisioning must be independently cleared before use.

## Rollback and recovery

The transport always attempts rollback in `finally`. It first holds uploads,
requires the #2071 permit to be retired, checks exact object identity and
version, removes only journaled fixture versions, independently checks Storage
and the catalog for absence, then removes only exact synthetic application
rows. It refuses unexpected foreign-key references and retains the audit
journal. Retirement revokes the temporary control grant. Expiry prevents
new uploads. An interrupted process or uncertain provider response may leave
a held journal. Do not retry qualification or force deletion.

With a fresh protected recovery approval, the same binding and the existing
credential already supplied securely to the process, run only the recovery
command. It cannot upload or qualify. If #2071 is held, recover its exact
permit using the separately reviewed #2071 procedure first. If any evidence
differs, preserve the fence and stop for independent review.

~~~bash
node "$fixture/recover.mjs" --approved-test-recovery "$HC_BINDING_FILE"
PGSERVICE="$HC_TEST_PGSERVICE" psql -X -v ON_ERROR_STOP=1 --file="$work/uninstall.sql"
~~~

Uninstall only after independently verifying retirement, four absence receipts
or the journaled partial-run outcome, revoked temporary grants, and zero
conflicting writers and open transactions. The uninstall checks for drift,
restores the original policies, removes the temporary public functions and
triggers, and erases the signing key. It retains the private audit journal.
Preserve evidence and the unrelated sessions. Handle the two synthetic Auth
accounts through the separately approved account-retirement procedure. Do not
delete them or their profiles by cascade. Restore workflow disablement and
temporary permissions, then explicitly release Test to Dot when safe.

No spending, production changes, V10 backend activation, native build, OTA or
App Store submission is authorized by this procedure.
