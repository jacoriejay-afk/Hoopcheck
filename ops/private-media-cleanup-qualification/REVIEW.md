# Protected private-media transport and permit candidate

The transport is a server-only, injected component. It never runs on import.
The SQL is review-only and ends in ROLLBACK. No permit is provisioned.
Neither component is connected to the preflight page.

The permit claim requires an exact preprovisioned operator/session and
an unexpired one-use row. The trusted provisioner must independently prove
that the owner is synthetic, the project and revision are correct, Test is
exclusively released, and the permit is fresh. A successful claim alone
does not authorize deletion.

The Storage transport requires a server-only isolated credential and an
independent, durable fence verifier for each exact object. It uses versionId
on INFO and DELETE and rejects missing or mismatched metadata. Provider
support for these operations on the two actual private buckets is still
unverified. A successful HTTP status is not an absence receipt.

Before any hosted run, implement and review the authoritative inventory
(including orphan uploads), writer-drain proof, independent all-version
absence checks, durable hold/recovery and permission restoration. Bind
them to the claimed run and fence and the existing qualification core.
No path-only fallback, retries after unknown outcomes, or real-user data.

Offline tests use synthetic HTTP and a disposable PostgreSQL fixture.
The PostgreSQL fixture mocks Auth and does not establish hosted behavior.
