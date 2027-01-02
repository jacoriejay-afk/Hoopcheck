# Bounded Reel delivery — review candidate

This package supplies server-only capability and response primitives plus a
rollback-only reservation candidate. It does not install SQL, expose an HTTP
route, change the existing signed-URL path, deploy a worker, issue allowance,
or activate Reel or Story delivery. The SQL fixture uses only isolated CI
PostgreSQL. The Node tests use synthetic bytes and no provider.

## Contract

The catalog must authorize the current viewer and exact approved post before
issuing a short-lived, purpose-bound capability with a server-only key. An
HTTP handler must verify the capability and invoke the service-role reservation
before each read. The database checks current source and output fences, the
existing gates and a separately enabled, expiring cumulative byte budget.
The reservation charges twice the complete object size for every request,
including ranges and failed reads. It never refunds or resets automatically.
The response primitive checks the version, length and SHA-256 before returning
bytes. It supports single byte ranges and does not cache responses.

The injected `readImmutable` adapter must independently enforce the exact
immutable object version and a hard maximum at the storage boundary, with
bounded time and cancellation. A caller-provided version label alone does not
prove this. Do not connect a generic Storage download or forward a signed URL
to the client. The source primitives do not supply that adapter.

## Remaining release work

Review the exact database baseline and privileges and rehearse installation and
restoration in an authorized isolated environment. Establish a trusted,
current organization-wide allowance and writer/drain evidence. The digest in
the configuration is only a reference, not proof of those facts. Confirm the
hosting plan and costs, transport overhead and other provider requests are
covered separately. The byte reservation covers object payloads only.

Implement and independently review the version-bound adapter, capability key
management, authenticated catalog issuance, HTTP route and compatible web and
native clients. Bound request time, concurrent memory use and infrastructure
invocations. Remove all alternate direct signed-URL issuance before cutover.
Review exact cleanup receipts and worker handover, including rollback without
resetting consumed budgets. Story activation needs its own reviewed procedure
and current allowance. Keep all live gates off until those checks pass.
