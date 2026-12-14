# Local verification validator packaging (held)

Use only a dedicated authorized Docker host with a **locally present, independently reviewed digest-pinned Linux base** containing patched Node 22+ and FFmpeg/FFprobe (H.264 encoder/decoder, AAC and HEVC decoding). Review base provenance, vulnerability scan and supported CPU architecture first. No public registry pull or dependency installation is performed by this script.

```sh
HOOPCHECK_VALIDATOR_LOCAL_BUILD=true \
HOOPCHECK_VALIDATOR_APPROVED_BASE='<reviewed local image reference>@sha256:<verified digest>' \
node scripts/build-verification-validator-image.mjs
```

The script constructs a minimal temporary context, builds offline, verifies the two exact validator modules inside the resulting image, then runs synthetic valid and rejected video cases with the same isolation limits as the worker. It never contacts Supabase, creates jobs, reads uploaded media, configures a provider, pushes to a registry or enables a flag. It returns a unique local tag only after the smoke test passes. Do not treat this tag as the approved worker image digest.

To proceed, review the resulting image independently, record source SHA and SBOM/vulnerability evidence, approve and publish to the authorized private registry, pin the resulting immutable digest and verify it locally. Independently provision and accept the separate **real content and malware safety scanner**; the validator image must not be used as a scanner. Execute actual-schema/private-storage and signed-device acceptance before activating any worker or review flag. Inspect and remove failed/orphan build images and containers on the authorized host.

The local packaging contract does not imply that the base image, registry, scanner, actual storage, or worker host is already available. 

## Bounded worker execution after acceptance

The default invocation remains one job. On the already approved dedicated worker host, `HOOPCHECK_VERIFICATION_WORKER_MAX_JOBS=1..5` selects a sequential finite queue drain using the existing worker command. Each iteration verifies the pinned images and claims a new job, halting on idle or uncertain processing/finalization. Exit 2 means reconcile the job before rescheduling. Never deploy this on web startup or run overlapping schedules. The separate private-chat runner accepts `HOOPCHECK_PRIVATE_CHAT_PUSH_MAX_JOBS=1..20` for explicit `send` or `receipt` batches. Sends stop on ambiguous delivery or provider backoff; receipt batches stop on pending results and never resend. The existing database, provider and host approvals remain prerequisites. No schedule is provisioned by these commands.
