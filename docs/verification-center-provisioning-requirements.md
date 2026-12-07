# Verification Center - Provisioning Requirements (Worker Host)

Status: requirements only. This document provisions nothing. Provisioning is a
separate, owner-approved step. No host, registry, or credential is created by it.

## 1. What runs here

`scripts/run-verification-video-worker.mjs` (plus `lib/native2/verification-video-worker.mjs`)
is a Node.js worker that claims verification jobs from Supabase, downloads the submitted
video (bounded at 50 MB), runs two containerised checks (a validator image and a safety
image), and records receipts. It is NOT part of the Vercel web deployment. It runs on a
dedicated Docker host.

## 2. Host requirements

- Dedicated Docker host, single-tenant for this workload. No shared build agents and no
other tenants' containers on the same Docker daemon.
- Docker Engine with `docker image inspect` available to the worker process.
- Sizing (starting point, to be confirmed by observed job latency and queue depth): at
least 4 vCPU / 8 GB RAM. The worker drains at most 5 claims per invocation, serially.
- Storage: local Docker image storage for the two pinned images plus ephemeral job
scratch. Video download is bounded at 50 MB per job; control responses are bounded at
1 MB. Allow at least 40 GB free disk for images plus scratch; images are pulled once
and reused.
- Network egress (outbound HTTPS 443 only; no inbound ports, no public ingress): to the
Supabase project URL (`https://<project-ref>.supabase.co`) and to the private container
registry (see section 3). The worker initiates all connections.
- OS: a current Linux distribution with Docker Engine. No Kubernetes is required.

## 3. Private registry requirement

- Both images MUST come from a private container registry under the project's control
(not a public registry and not anonymous Docker Hub pulls).
- The registry must support digest-pinned pulls (`name@sha256:<64 hex>`) and authenticated
pull with a pull-only service credential.
- The worker host holds a pull-only registry credential. Never place a push credential
on the worker host.
- Images are referenced ONLY by digest. A tag reference such as `:latest` is rejected by
the worker's configuration validation.

## 4. Exact environment set

Host environment variables. Values are secrets and are NOT recorded in this document.

- `HOOPCHECK_VERIFICATION_WORKER_ENABLED` - `"true"` to run; any other value disables it.
- `HOOPCHECK_VERIFICATION_WORKER_PROJECT_REF` - the 20-character Supabase project ref
(lowercase alphanumeric and hyphen). Must match the Supabase URL host.
- `NEXT_PUBLIC_SUPABASE_URL` - `https://<project-ref>.supabase.co`.
- `SUPABASE_SERVICE_ROLE_KEY` - the project's service-role JWT (role `service_role`, ref
= project ref; at most 8192 chars). Host secret; never committed.
- `HOOPCHECK_VERIFICATION_VALIDATOR_IMAGE` - validator image, digest-pinned, for example
`registry.example/validator@sha256:<64 hex>`.
- `HOOPCHECK_VERIFICATION_SAFETY_IMAGE` - safety image, digest-pinned. It must be a
DIFFERENT image with a DIFFERENT digest from the validator.
- `HOOPCHECK_VERIFICATION_WORKER_MAX_JOBS` - integer 1-5 (maximum claims drained per
invocation).

Worker constants (in code, not environment): video download bound 50 MB; control and
storage-error response bound 1 MB; `docker image inspect` timeout 10 s.

Validation is fail-closed. The worker refuses to start unless both images are
digest-pinned, the references differ, the digests differ, and each image is present
locally with a matching RepoDigest and a distinct Docker image Id. See
`scripts/run-verification-video-worker.mjs` lines 44-66 and
`scripts/run-verification-video-worker.test.mjs` (7 tests, all passing).

## 5. Approval process for the two images

- The validator and the safety scanner are TWO INDEPENDENTLY APPROVED images. They must
have DIFFERENT SHA-256 digests. One image is never a substitute for the other.
- Build provenance: each image is built from a pinned source commit, a pinned base image,
and a pinned dependency lockfile, in a reproducible build. Record the source repo and
commit SHA, the base image digest, the build log or attestation, and the resulting image
digest.
- Digest recording: after approval, record each image's full reference
(`name@sha256:<64 hex>`) in the deployment record and in the host environment. The
recorded digest IS the approval. A different digest is a different image and requires a
new approval.
- Rotation: to approve a new version of either image, build it, record its new digest,
update the corresponding environment variable on the host, and restart the worker. The
two images are approved and rotated independently; changing one never requires changing
the other.
- Never approve by tag name and never use a mutable tag. If a digest is compromised or
found incorrect, revoke it by removing it from the host environment and removing it from
the registry. The worker fails closed rather than running an unapproved image.

## 6. Operational notes

- The worker drains at most `HOOPCHECK_VERIFICATION_WORKER_MAX_JOBS` claims per invocation,
serially, and stops on ambiguous outcomes. It does not retry an uncertain acknowledgement.
- One host runs one worker. Do not run two workers against the same project queue; they
would contend for claims.
- Logs: keep worker stdout and stderr (claim, image verification, and receipt outcomes).
Do not log the service-role key or the registry credential.
- Secrets: the service-role key and the registry credential are host secrets (environment
or secret manager). Never commit them.
- The worker needs no public IP and no DNS name. It needs only outbound HTTPS.
- Backups: there is no worker-local state to back up. All receipts live in Supabase.
