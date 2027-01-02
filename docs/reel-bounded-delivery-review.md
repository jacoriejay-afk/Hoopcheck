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
bytes. A per-process guard limits concurrent reads to one and bounds work to
15 seconds. An aborted operation retains its slot until the underlying work
settles. The database reservation remains necessary across instances. The response supports
single byte ranges and does not cache responses.

The default-off storage reader candidate requires a private, version-enabled
bucket and checks current and exact-version metadata before and after the
version-specific download. It rejects redirects, encoding changes and length
mismatches. The response primitive verifies the full digest before returning
bytes. The server-only fetch closure must pin the origin, attach credentials
internally and honor cancellation. These checks have synthetic tests only.
The hosted API's version semantics, metadata shape, fetch behavior and provider
cost still require independent verification. Do not connect a generic Storage
download or forward a signed URL to the client.

Production's shared bucket currently has versioning disabled. Enabling it
cannot be reversed to DISABLED and may retain old versions. No bucket setting
is changed here. A separately reviewed storage design and rollback plan are
required before any production use.

## Remaining release work

Review the exact database baseline and privileges and rehearse installation and
restoration in an authorized isolated environment. Establish a trusted,
current organization-wide allowance and writer/drain evidence. The digest in
the configuration is only a reference, not proof of those facts. Confirm the
hosting plan and costs, transport overhead and other provider requests are
covered separately. The byte reservation covers object payloads only.

The dormant HTTP route verifies the bearer, viewer, current post visibility and
manifest before and after the bounded read. It requires separate disabled-by-default
route and adapter-verification interlocks. No catalog issues capabilities and no
client uses the route. Its hosted behavior has not been qualified.

Independently review the adapter and route, then implement capability key
management, authenticated catalog issuance and compatible web and native clients.
The direct Storage issuer holds when the bounded flag is enabled. Drain existing
signed URLs before cutover. Bound infrastructure invocations and outgoing
responses separately from the per-process read guard.
Review exact cleanup receipts and worker handover, including rollback without
resetting consumed budgets. Story activation needs its own reviewed procedure
and current allowance. Keep all live gates off until those checks pass.
