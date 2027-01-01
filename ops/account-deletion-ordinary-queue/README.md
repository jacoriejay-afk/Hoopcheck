# Ordinary deletion queue qualification

This protected, manually dispatched workflow checks one genuine signed operator
approval for one newly created synthetic pending request. It keeps intake and
the worker off. The request is seeded directly for the queue check, so this
does not qualify intake, full erasure, delivery, or retirement. Those require
separate evidence. It never invokes the deletion worker or a delivery provider.

The workflow requires an independently released exclusive HoopCheck Test lane,
the protected isolated environment, and a single-run permit bound to the
workflow run ID and main SHA. A GitHub environment or the enable variable alone
does not establish a handoff. Do not enable or dispatch it while another branch
owns Test.

The protected environment supplies the Test database URL, Test service-role
key, a fresh real administrator access token, and the exact permit. The
administrator token must satisfy the installed fresh-session and MFA checks.
The permit JSON contains run_id, sha, fixture_id, owner_id, request_id,
operator_id, and expires_utc in that order. The three fixture IDs are fresh
UUIDv4 values. The operator ID must match the authenticated administrator.
No token or password is printed. The enable variable must be cleared after
the single run. A failed or interrupted run requires exact synthetic cleanup
verification before Test is released.

The disposable PostgreSQL fixture simulates claims only in its local CI
database. The protected run uses GoTrue and PostgREST to verify the genuine
operator token. Cleanup refuses progressed, frozen, financially linked, or
otherwise retained requests and deletes only the tagged synthetic specimen.
